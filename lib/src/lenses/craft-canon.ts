/**
 * craft-canon.ts — the storytelling-craft framework every analysis is measured against.
 *
 * Distilled from the Filmlink writer's guide (premise & theme, McKee's genres,
 * Snyder's ten genres and beat sheet, Campbell's monomyth, three-act proportions,
 * the classic ending failures, character-flaw craft, Poe's unity of effect and
 * the prose rules of Orwell/King). It is a REFERENCE for the model, not text to
 * copy into the report: findings must always be grounded in the manuscript.
 *
 * Shared by the narrative and cinema lenses via craftCanonBlock().
 */

/** Snyder's fifteen beats, as a share of the work's length (110-page screenplay baseline). */
export const SNYDER_BEATS: { id: string; en: string; es: string; at: number }[] = [
  { id: 'opening_image',    en: 'Opening Image',           es: 'Imagen de apertura',          at: 0.00 },
  { id: 'theme_stated',     en: 'Theme Stated',            es: 'Declaración del tema',        at: 0.05 },
  { id: 'setup',            en: 'Set-Up',                  es: 'Planteamiento',               at: 0.09 },
  { id: 'catalyst',         en: 'Catalyst',                es: 'Catalizador',                 at: 0.11 },
  { id: 'debate',           en: 'Debate',                  es: 'Debate',                      at: 0.16 },
  { id: 'break_into_two',   en: 'Break into Two',          es: 'Transición al segundo acto',  at: 0.23 },
  { id: 'b_story',          en: 'B Story',                 es: 'Trama B',                     at: 0.27 },
  { id: 'fun_and_games',    en: 'Fun and Games',           es: 'Juegos y risas',              at: 0.35 },
  { id: 'midpoint',         en: 'Midpoint',                es: 'Punto intermedio',            at: 0.50 },
  { id: 'bad_guys_close',   en: 'Bad Guys Close In',       es: 'Los malos estrechan el cerco', at: 0.60 },
  { id: 'all_is_lost',      en: 'All Is Lost',             es: 'Todo está perdido',           at: 0.68 },
  { id: 'dark_night',       en: 'Dark Night of the Soul',  es: 'La noche oscura del alma',    at: 0.73 },
  { id: 'break_into_three', en: 'Break into Three',        es: 'Transición al tercer acto',   at: 0.77 },
  { id: 'finale',           en: 'Finale',                  es: 'Final',                       at: 0.85 },
  { id: 'final_image',      en: 'Final Image',             es: 'Imagen final',                at: 1.00 },
];

export const SNYDER_GENRES: { id: string; en: string; es: string; needs: [string, string, string] }[] = [
  { id: 'monster_in_the_house', en: 'Monster in the House',  es: 'Un monstruo en casa',  needs: ['a monster', 'a confined house', 'a sin that invites the monster'] },
  { id: 'golden_fleece',        en: 'Golden Fleece',         es: 'El vellocino de oro',  needs: ['a road', 'a team', 'a prize'] },
  { id: 'out_of_the_bottle',    en: 'Out of the Bottle',     es: 'La lámpara maravillosa', needs: ['a wish', 'a spell with rules', 'a lesson'] },
  { id: 'dude_with_a_problem',  en: 'Dude with a Problem',   es: 'Un tío con un problema', needs: ['an innocent hero', 'a sudden event', 'a life-or-death battle'] },
  { id: 'rites_of_passage',     en: 'Rites of Passage',      es: 'Ritos de iniciación',  needs: ['a life problem', 'a wrong way to solve it', 'a solution that is acceptance'] },
  { id: 'buddy_love',           en: 'Buddy Love',            es: 'Amor de colegas',      needs: ['an incomplete hero', 'a counterpart who completes', 'a complication'] },
  { id: 'whydunit',             en: 'Whydunit',              es: '¿Por qué lo hizo?',    needs: ['a detective', 'a secret', 'a dark turn'] },
  { id: 'fool_triumphant',      en: 'Fool Triumphant',       es: 'El triunfo del tonto', needs: ['a fool', 'an establishment', 'a transmutation'] },
  { id: 'institutionalized',    en: 'Institutionalized',     es: 'Soy un interno',       needs: ['a group', 'a choice', 'a sacrifice'] },
  { id: 'superhero',            en: 'Superhero',             es: 'Superhéroes',          needs: ['a special power', 'a nemesis', 'a curse'] },
];

/**
 * The craft reference block appended to analysis prompts. Compact on purpose:
 * it is shared by several parallel synthesis calls.
 */
export function craftCanonBlock(): string {
  return `
CRAFT REFERENCE (professional yardstick — judge the manuscript against it, never recite it; every finding must cite concrete evidence from THIS work):
• IDEA → THEME → PREMISE → LOGLINE → STORYLINE. Idea = what happens (dramatic) + what it means (thematic). Theme = the universal concept (jealousy). Premise = the author's stance on it, one sentence ("jealousy destroys both the jealous and the loved"). A logline answers "what is it about?" in one line; a storyline (≤5 lines) shows protagonist, action/conflict and theme in setup–core–resolution. A work without a defined premise delivers its message badly.
• THREE-ACT PROPORTION: Act I ≈ 25% (world, protagonist, disruption), Act II ≈ 50% (conflict to climax), Act III ≈ 25% (resolution and aftermath). Flag acts that are badly proportioned.
• SNYDER BEATS (share of the work): opening image 0%, theme stated 5%, set-up 1–10%, catalyst 11%, debate 11–23%, break into two 23%, B-story 27%, fun & games 27–50%, midpoint 50% (false victory or false defeat; stakes rise), bad guys close in 50–68%, all is lost 68%, dark night of the soul 68–77%, break into three 77%, finale 77–100%, final image mirrors the opening image to prove change.
• CAMPBELL MONOMYTH: ordinary world → call to adventure → refusal → meeting the mentor → crossing the first threshold → tests, allies, enemies → approach → supreme ordeal → reward → road back → resurrection → return with the elixir. The hero must be changed.
• GENRE: identify the primary genre and subgenre honestly. Snyder's ten story-genres each need three ingredients (Monster in the House: monster/house/sin; Golden Fleece: road/team/prize; Out of the Bottle: wish/spell/lesson; Dude with a Problem: innocent hero/sudden event/life-or-death battle; Rites of Passage: life problem/wrong way/acceptance; Buddy Love: incomplete hero/counterpart/complication; Whydunit: detective/secret/dark turn; Fool Triumphant: fool/establishment/transmutation; Institutionalized: group/choice/sacrifice; Superhero: power/nemesis/curse). McKee's content genres (love story, horror, war, maturation, redemption, punitive, testing, education, disillusionment, comedy, crime, social drama, action/adventure, historical, biography, docudrama, mockumentary, musical, sci-fi, sports, fantasy, animation, art film) describe the value at stake. Check that the genre's obligatory conventions are delivered or knowingly subverted.
• CHARACTER: a protagonist the audience admires for the attempts more than the wins; wants vs needs; stakes ("what happens if they lose?"); an opinion and agency (passive characters fail the reader); flaws that make them blunder at a key moment, self-sabotage (fear of leaving the comfort zone, fear of success) and at least one morally dubious act. A protagonist who can solve everything shows no evolution. Obstacles come in three kinds: external, internal, and another character.
• ENDINGS fail in four classic ways: rushed (months summarised in two paragraphs), disconnected from the central conflict, abrupt/arbitrary, or deus ex machina. A strong ending is prepared, surprising, tied to the main conflict and is the culmination of the theme. Coincidence may get the hero INTO trouble, never out of it.
• UNITY OF EFFECT (Poe): the intended effect, tone, length and ending are decided first; every incident serves the intended effect.
• PROSE (Orwell/King/García Márquez): fresh imagery over stock figures, short words over long, cut what can be cut, active over passive voice, restrained adverbs (especially after "said"), plain words over jargon. The first paragraph carries the essence of the work. Research must never eclipse the story. Form matters as much as the idea.
`;
}
