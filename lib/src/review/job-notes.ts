/** Server side: attaches the author's comments to the job being started, for every model call it makes. */
import { authorNotes } from '@/lib/nodes/job-context';
import { commentsBlock, parseComments } from './notes';

export function attachComments(raw: unknown, tool: string): void {
  // always set, even empty: a job never inherits another's comments
  authorNotes.enterWith(commentsBlock(raw));
  const n = parseComments(raw).length;
  if (n) console.log(`[${tool}] ${n} author comments attached to the job`);
}
