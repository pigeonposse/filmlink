/**
 * rate-limit-manager.ts — Gestor de Rate Limit para the provider
 *
 * Reemplaza el sistema de 5 workers paralelos con una cola controlada:
 *
 *  - Máximo N renders simultáneos (default: 2 para evitar 429s)
 *  - Intervalo mínimo de 500ms entre peticiones
 *  - Backoff exponencial en errores 429 (2s → 4s → 8s)
 *  - Cola FIFO con prioridad por tier (climax > action > transition)
 *  - Métricas en tiempo real (throughput, errores, tiempo medio)
 *
 * Uso:
 *   const manager = new RateLimitManager({ maxConcurrent: 2 });
 *   const url = await manager.enqueue(renderFn, priority);
 */

// ── Types ─────────────────────────────────────────────────────────────────────

export type RenderPriority = 'critical' | 'high' | 'normal' | 'low';

interface QueueTask<T> {
  fn:       () => Promise<T>;
  priority: number;           // lower = runs first
  resolve:  (value: T) => void;
  reject:   (err: unknown)  => void;
  enqueued: number;           // Date.now() when task was added
  id:       string;
}

export interface RateLimitConfig {
  /** Maximum concurrent active renders. Default: 2 */
  maxConcurrent:   number;
  /** Minimum ms between any two render starts. Default: 500 */
  minIntervalMs:   number;
  /** Initial backoff on 429 (doubles each retry). Default: 2000 */
  initialBackoffMs: number;
  /** Maximum retry attempts per task. Default: 4 */
  maxRetries:      number;
}

export interface RateLimitMetrics {
  queued:        number;
  active:        number;
  completed:     number;
  failed:        number;
  avgDurationMs: number;
  throttledCount: number;
}

// ── Priority mapping ──────────────────────────────────────────────────────────

const PRIORITY_WEIGHT: Record<RenderPriority, number> = {
  critical: 0,
  high:     1,
  normal:   2,
  low:      3,
};

// ── Sleep helper ──────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ── Is rate-limit error ───────────────────────────────────────────────────────

function isRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as Record<string, unknown>;
  if (typeof e.status === 'number' && e.status === 429) return true;
  if (typeof e.message === 'string' && /rate.?limit|too.?many|429/i.test(e.message)) return true;
  return false;
}

// ── Manager class ─────────────────────────────────────────────────────────────

export class RateLimitManager {
  private readonly cfg: Required<RateLimitConfig>;
  private queue:          QueueTask<unknown>[] = [];
  private activeWorkers   = 0;
  private lastStartTime   = 0;
  private taskCounter     = 0;

  // Metrics
  private _completed      = 0;
  private _failed         = 0;
  private _throttled      = 0;
  private totalDurationMs = 0;

  constructor(cfg: Partial<RateLimitConfig> = {}) {
    this.cfg = {
      maxConcurrent:    cfg.maxConcurrent    ?? 2,
      minIntervalMs:    cfg.minIntervalMs    ?? 500,
      initialBackoffMs: cfg.initialBackoffMs ?? 2000,
      maxRetries:       cfg.maxRetries       ?? 4,
    };
  }

  // ── Public: enqueue a task ────────────────────────────────────────────────

  /**
   * Enqueues a render function and returns a Promise for the result.
   * The function is called when the manager decides it's safe to run it.
   *
   * @param fn        Async function that calls the provider and returns a value
   * @param priority  Scheduling priority (critical runs before normal)
   */
  enqueue<T>(fn: () => Promise<T>, priority: RenderPriority = 'normal'): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const task: QueueTask<T> = {
        fn,
        priority:  PRIORITY_WEIGHT[priority],
        resolve:   resolve as (value: unknown) => void,
        reject,
        enqueued:  Date.now(),
        id:        `task-${++this.taskCounter}`,
      };

      // Insert sorted by priority (stable sort — same priority → FIFO)
      let insertAt = this.queue.length;
      for (let i = 0; i < this.queue.length; i++) {
        if (this.queue[i].priority > task.priority) { insertAt = i; break; }
      }
      this.queue.splice(insertAt, 0, task as QueueTask<unknown>);

      this.tick();
    });
  }

  // ── Public: metrics ───────────────────────────────────────────────────────

  get metrics(): RateLimitMetrics {
    return {
      queued:         this.queue.length,
      active:         this.activeWorkers,
      completed:      this._completed,
      failed:         this._failed,
      avgDurationMs:  this._completed > 0 ? Math.round(this.totalDurationMs / this._completed) : 0,
      throttledCount: this._throttled,
    };
  }

  // ── Internal: tick (schedules next task if slots available) ──────────────

  private tick(): void {
    if (this.activeWorkers >= this.cfg.maxConcurrent) return;
    if (this.queue.length === 0) return;

    // Rate-interval guard: wait minIntervalMs between starts
    const now       = Date.now();
    const sinceL    = now - this.lastStartTime;
    const waitMs    = sinceL < this.cfg.minIntervalMs
      ? this.cfg.minIntervalMs - sinceL
      : 0;

    if (waitMs > 0) {
      setTimeout(() => this.tick(), waitMs);
      return;
    }

    const task = this.queue.shift();
    if (!task) return;

    this.activeWorkers++;
    this.lastStartTime = Date.now();

    this.runWithRetry(task, 1)
      .finally(() => {
        this.activeWorkers--;
        this.tick();   // schedule next
      });

    // Kick off additional workers if slots still available
    if (this.activeWorkers < this.cfg.maxConcurrent && this.queue.length > 0) {
      setTimeout(() => this.tick(), this.cfg.minIntervalMs);
    }
  }

  // ── Internal: run with exponential backoff on 429 ─────────────────────────

  private async runWithRetry(task: QueueTask<unknown>, attempt: number): Promise<void> {
    const t0 = Date.now();
    try {
      const result = await task.fn();
      const dur = Date.now() - t0;
      this._completed++;
      this.totalDurationMs += dur;
      task.resolve(result);
      console.log(`[rate-limit] ${task.id} done in ${dur}ms (attempt ${attempt})`);
    } catch (err) {
      if (isRateLimitError(err) && attempt <= this.cfg.maxRetries) {
        const backoff = this.cfg.initialBackoffMs * Math.pow(2, attempt - 1);
        this._throttled++;
        console.warn(`[rate-limit] ${task.id} throttled (429). Backing off ${backoff}ms (attempt ${attempt}/${this.cfg.maxRetries})`);
        await sleep(backoff);
        return this.runWithRetry(task, attempt + 1);
      }
      this._failed++;
      console.error(`[rate-limit] ${task.id} failed after ${attempt} attempt(s):`, (err as Error).message);
      task.reject(err);
    }
  }

  // ── Convenience: drain (wait until queue is empty) ────────────────────────

  drain(): Promise<void> {
    if (this.queue.length === 0 && this.activeWorkers === 0) {
      return Promise.resolve();
    }
    return new Promise(resolve => {
      const check = () => {
        if (this.queue.length === 0 && this.activeWorkers === 0) resolve();
        else setTimeout(check, 100);
      };
      setTimeout(check, 100);
    });
  }
}

// ── Singleton per process (reused across pipeline calls) ─────────────────────

let _globalManager: RateLimitManager | null = null;

export function getGlobalRateLimitManager(cfg?: Partial<RateLimitConfig>): RateLimitManager {
  if (!_globalManager) {
    _globalManager = new RateLimitManager(cfg ?? { maxConcurrent: 2, minIntervalMs: 500 });
  }
  return _globalManager;
}

/** Reset the global manager (call between jobs to clear queue state). */
export function resetGlobalManager(): void {
  _globalManager = null;
}

// ── Priority helpers ──────────────────────────────────────────────────────────

/**
 * Maps narrative tier strings to render priorities.
 * Used by the render queue to assign scheduling weight.
 */
export function tierToPriority(tier: string): RenderPriority {
  switch (tier) {
    case 'climax':  return 'critical';
    case 'rising':
    case 'payoff':  return 'high';
    case 'setup':
    case 'resolution': return 'normal';
    default:        return 'normal';
  }
}
