/** Filmlink · novel — generated barrel, do not edit by hand. */
export { AUTHOR_STYLES, getAuthorStyle, getAuthorsForGenre, listAuthorNames } from '../novel/author-styles';
export type { AuthorNarrativeStyle } from '../novel/author-styles';
export { BEATS, beatWordBudget, actIdeaForBeat, blendBeatIntensity, getBeat, beatsByAct } from '../novel/beat-structure';
export type { BeatDefinition } from '../novel/beat-structure';
export { generateNovelBlueprint } from '../novel/novel-blueprint';
export type { ChapterPlan, KeyMoment, BlueprintCharacter, BlueprintLocation, BlueprintSubplot, PlotWeight, NovelBlueprint, BlueprintBrief } from '../novel/novel-blueprint';
export { buildCompletionGuide } from '../novel/novel-completion-guide';
export type { CompletionBlock, NovelCompletionGuide } from '../novel/novel-completion-guide';
export { generateNovel, generateNovelContinuation } from '../novel/novel-generator';
export type { NovelConfig, ContinuationConfig, NovelChapter, NovelOutline, GeneratedNovel } from '../novel/novel-generator';
export { detectNovelStyle, firstRemainingBeatIndex, progressLabel } from '../novel/style-detector';
export type { DetectedNovelStyle } from '../novel/style-detector';
