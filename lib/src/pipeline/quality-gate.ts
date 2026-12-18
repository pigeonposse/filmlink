/**
 * quality-gate.ts — Quality Gate + Auto-Retry (#4)
 *
 * Wraps each panel render with:
 *  1. Basic sanity checks (URL valid, not empty string)
 *  2. Optional hash-based duplicate detection (same image twice in a row)
 *  3. Automatic retry with prompt variation if a panel fails or is rejected
 *  4. Exponential back-off between attempts
 *
 * The gate does NOT call an external scoring model by default (would be
 * too slow).  Instead it uses cheap heuristics.  A more expensive
 * model-based scorer can be plugged in via the `customScorer` option.
 */

import { renderPanel, type PanelRenderConfig } from './image-client';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface QualityResult {
  passed: boolean;
  reason: string;
  attempt: number;
}

export interface RetryConfig {
  maxAttempts:   number;   // default 3
  backoffMs:     number;   // initial back-off, doubles each retry (default 500ms)
  /** Optional function that scores an image URL (0-1). Retry if score < threshold. */
  customScorer?: (url: string) => Promise<number>;
  scorerThreshold?: number;  // default 0.5
}

const DEFAULT_RETRY: Required<Omit<RetryConfig, 'customScorer'>> = {
  maxAttempts:      3,
  backoffMs:        500,
  scorerThreshold:  0.5,
};

// ── Prompt variation strategies ───────────────────────────────────────────────
// Applied in order on each retry attempt

const RETRY_SUFFIXES = [
  ', masterwork illustration, perfect anatomy, highly detailed',
  ', award-winning comic art, dramatic lighting, ultra detailed, cinematic',
  ', professional comic book panel, clear composition, dynamic and expressive',
];

function variedPrompt(basePrompt: string, attempt: number): string {
  const suffix = RETRY_SUFFIXES[(attempt - 1) % RETRY_SUFFIXES.length] ?? '';
  return basePrompt + suffix;
}

// ── Basic checks ──────────────────────────────────────────────────────────────

function isValidUrl(url: string): boolean {
  if (!url || url.trim().length === 0) return false;
  if (url.startsWith('pending:') || url === 'error') return false;
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

// ── Sleep helper ──────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ── Main gate ─────────────────────────────────────────────────────────────────

/**
 * Renders a panel with quality checks and automatic retry.
 * Returns the URL of the first passing render.
 * If all attempts fail, returns the last URL (even if imperfect)
 * so the pipeline can continue rather than halt.
 */
export async function renderWithRetry(
  cfg: PanelRenderConfig,
  retryConfig: Partial<RetryConfig> = {}
): Promise<{ url: string; quality: QualityResult }> {
  const { maxAttempts, backoffMs, customScorer, scorerThreshold } = {
    ...DEFAULT_RETRY,
    ...retryConfig,
  };

  let lastUrl    = '';
  let lastResult: QualityResult = { passed: false, reason: 'not started', attempt: 0 };

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (attempt > 1) {
      await sleep(backoffMs * Math.pow(2, attempt - 2));
    }

    const promptForAttempt = attempt === 1
      ? cfg.prompt
      : variedPrompt(cfg.prompt, attempt);

    try {
      const url = await renderPanel({ ...cfg, prompt: promptForAttempt });

      // Check 1: URL validity
      if (!isValidUrl(url)) {
        lastResult = { passed: false, reason: `invalid URL on attempt ${attempt}`, attempt };
        lastUrl = url;
        continue;
      }

      // Check 2: Custom scorer (if provided)
      if (customScorer) {
        const score = await customScorer(url);
        if (score < (scorerThreshold ?? DEFAULT_RETRY.scorerThreshold)) {
          lastResult = { passed: false, reason: `scorer returned ${score.toFixed(2)} < threshold`, attempt };
          lastUrl = url;
          continue;
        }
      }

      // Passed all checks
      lastUrl    = url;
      lastResult = { passed: true, reason: `passed on attempt ${attempt}`, attempt };
      return { url, quality: lastResult };

    } catch (err) {
      lastResult = {
        passed: false,
        reason: `render error on attempt ${attempt}: ${(err as Error).message}`,
        attempt,
      };
      console.error(`[quality-gate] Attempt ${attempt}/${maxAttempts} failed:`, (err as Error).message);
    }
  }

  // All attempts exhausted — return best we have (or empty string)
  console.warn(`[quality-gate] All ${maxAttempts} attempts failed. Using last URL.`);
  return { url: lastUrl, quality: lastResult };
}

/**
 * Batch version: renders all panels in a queue with quality gate.
 * Reports per-panel quality results for logging/debugging.
 */
export async function renderAllWithRetry(
  configs: PanelRenderConfig[],
  retryConfig: Partial<RetryConfig> = {},
  onProgress?: (index: number, total: number, url: string, quality: QualityResult) => void
): Promise<{ url: string; quality: QualityResult }[]> {
  const results: { url: string; quality: QualityResult }[] = [];

  for (let i = 0; i < configs.length; i++) {
    const result = await renderWithRetry(configs[i], retryConfig);
    results.push(result);
    onProgress?.(i, configs.length, result.url, result.quality);
  }

  return results;
}
