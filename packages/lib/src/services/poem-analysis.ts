/**
 * poem-analysis.ts — thin re-export of the POETRY domain lens.
 *
 * The implementation moved to src/lib/lenses/poetry. This shim preserves the
 * import paths that existing callers use (analyze-poems route, PDF generator,
 * pricing-scope, dev render route).
 */

export * from '@/lib/lenses/poetry';
export type * from '@/lib/lenses/poetry';
