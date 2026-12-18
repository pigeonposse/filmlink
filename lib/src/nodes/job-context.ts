/** job-context.ts — the engine's reading of the work a job is about, carried with the job's async context so every model call of that job can see it. */
import { AsyncLocalStorage } from 'async_hooks';
export const briefStore = new AsyncLocalStorage<string>();
/** the author's comments on passages of the work (lib/review/notes.ts): added to every model call, no call opts out */
export const authorNotes = new AsyncLocalStorage<string>();
