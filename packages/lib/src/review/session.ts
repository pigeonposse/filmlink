'use client';

/**
 * session.ts — the review survives leaving the page. The file, the edited text and the form's choices are kept
 * in the browser (IndexedDB), and the tool page's address says it is in review (?review=1), so coming back from
 * the payment — with the Back button, with Cancel or from Stripe — returns to the document as it was.
 */
export interface SavedComment { id: number; quote: string; text: string }
export interface ReviewSession { file: File; edited?: File; /** the lines that are titles, which plain text does not say */ titles?: string[]; /** the comments, each with the passage it is about */ comments?: SavedComment[]; fields?: Record<string, unknown>; at: number }

const DB = 'filmlink-review', STORE = 'sessions';
const MAX_AGE = 24 * 60 * 60_000;

function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return new Promise((resolve) => {
    try {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onerror = () => resolve(undefined);
      open.onsuccess = () => {
        const tx = open.result.transaction(STORE, mode), request = work(tx.objectStore(STORE));
        tx.oncomplete = () => { resolve(request.result); open.result.close(); };
        tx.onerror = tx.onabort = () => { resolve(undefined); open.result.close(); };
      };
    } catch { resolve(undefined); }       // private mode: the review simply is not kept
  });
}

export const loadReview = async (tool: string): Promise<ReviewSession | undefined> => {
  const s = await run<ReviewSession>('readonly', (store) => store.get(tool) as IDBRequest<ReviewSession>);
  return s && Date.now() - s.at < MAX_AGE ? s : undefined;
};
export const saveReview = (tool: string, session: Omit<ReviewSession, 'at'>) => run('readwrite', (s) => s.put({ ...session, at: Date.now() }, tool));
export const clearReview = (tool: string) => run('readwrite', (s) => s.delete(tool));

export function markReview(on: boolean) {
  const url = new URL(window.location.href);
  if (on) url.searchParams.set('review', '1'); else { url.searchParams.delete('review'); url.searchParams.delete('cancelled'); }
  window.history.replaceState(window.history.state, '', url);
}
/** Puts saved comments back on their passages: by the quoted words, the closest one if they appear more than once. */
export function anchor(saved: SavedComment[], blocks: { id: number; text: string }[]): Record<number, string> {
  const out: Record<number, string> = {};
  for (const c of saved) {
    const same = blocks.filter((b) => b.text === c.quote);
    const found = (same.length ? same : blocks.filter((b) => b.text.startsWith(c.quote.slice(0, 40))))
      .sort((a, b) => Math.abs(a.id - c.id) - Math.abs(b.id - c.id))[0] ?? blocks[Math.min(c.id, blocks.length - 1)];
    if (found) out[found.id] = out[found.id] ? `${out[found.id]} · ${c.text}` : c.text;
  }
  return out;
}

export function wantsReview() {
  const q = new URLSearchParams(window.location.search);
  return q.has('review') || q.has('cancelled');
}
