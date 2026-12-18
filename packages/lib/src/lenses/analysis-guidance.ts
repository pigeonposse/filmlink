/**
 * analysis-guidance.ts — the user's steering for an analysis tool.
 *
 * `notes`  — free-text instruction to the AI ("focus on the antagonist's arc",
 *            "the client is a YA publisher", "be harsh about pacing").
 * `focus`  — the dossier sections the reader wants the AI to go DEEPER on
 *            (from the "HACER MAYOR ENFOQUE EN" checklist).
 *
 * Both are HIGH PRIORITY: the block below is appended to every synthesis prompt
 * so the model treats them as the reader's explicit orders.
 */
export interface AnalysisGuidance {
  notes?: string;
  focus?: string[];
}

export function hasGuidance(g?: AnalysisGuidance): boolean {
  return !!(g && ((g.notes && g.notes.trim()) || (g.focus && g.focus.length)));
}

/** A prompt fragment (empty string when there is no guidance). Safe to append. */
export function guidanceBlock(g?: AnalysisGuidance): string {
  if (!hasGuidance(g)) return '';
  const parts: string[] = [];
  const notes = g!.notes?.trim();
  if (notes) {
    parts.push(
      `READER'S NOTES (HIGH PRIORITY — follow literally, they override your default emphasis):\n"""${notes.slice(0, 2000)}"""`,
    );
  }
  if (g!.focus && g!.focus.length) {
    parts.push(
      `DEEPEN THESE SECTIONS: the reader explicitly asked for extra depth in — ${g!.focus.slice(0, 20).join(', ')}. ` +
      `Where your output covers any of these, expand it substantially: more detail, concrete examples, and actionable specifics. ` +
      `Do not shortchange the other sections, but make these noticeably richer.`,
    );
  }
  return `\n\n${parts.join('\n\n')}\n`;
}
