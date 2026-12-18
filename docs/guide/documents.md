# Documents

Every Filmlink result can ship as a document. Filmlink ships **34 PDF and DOCX generators** — 31 in the `pdf` namespace plus the storyboard, coloured-script and palette-book printers — sharing one typographic system: Filmlink branding, running headers, page numbers and print-safe margins.

```ts
import { pdf } from 'filmlink'

const path = await pdf.generateAnalysisPdf( report, 'the-lighthouse', './out', 'en' )
```

| Family | Generators |
| --- | --- |
| Narrative | `generateAnalysisPdf` · `generatePoemAnalysisPdf` · `generateProofreadPdf` · `generateProofreadDocx` · `generateCompletionPdf` · `generateCompletionDocx` · `generateBlueprintPdf` · `generateDevelopmentPdf` · `generateNovelPdf` · `generateSequelReportPdf` · `generateWorldEncyclopediaPdf` · `generateBookLaunchPdf` · `generateCollagePdf` · `generateCreativeBiblePdf` · `generateMoodboardStoryPdf` · `generateCompletionGuidePdf` |
| Screen | `generateScreenplayAnalysisPdf` · `generateScreenplayDeepPdf` · `generateScreenplayCompletionPdf` · `generateAdaptationPdf` · `generateAdaptationDocx` · `generateFilmDossierPdf` · `generateDossierProPdf` · `generateTvSeriesPdf` · `generateDocumentaryPdf` · `generatePodcastPdf` |
| Production | `generateProductionPlanPdf` · `generateCameraLightingPdf` |
| Visual | `generateArticleIllustrationsPdf` · `storyboard.generateStoryboardPdf` · `storyboard.generateColoredScriptPdf` · `palette.generatePalettePdf` |
| Engine reports | `generateNodeReportPdf` · `generateNodeReportDocx` · `deliverReport` (picks PDF or DOCX) |

Comics, covers and illustrated books have their own assemblers in the `comic`, `cover` and `illustration` namespaces.

## Offline rendering

Under `MOCK_AI=1`, the full builder → PDF chain runs with fixtures. The repository's own audit uses it to render 15 complete documents in seconds:

```bash
pnpm audit:engine
```
