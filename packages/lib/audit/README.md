# Filmlink audit

A fast, **zero-cost** self-test of the whole engine — no model calls, no network,
runs in seconds. Two harnesses:

```bash
npm run audit:mechanisms   # unit-asserts the CENTRAL mechanisms (24 checks)
npm run audit              # runs every TOOL's real build→PDF pipeline under mock
npm run audit:all          # both, mechanisms first
```

Each writes a checked-in markdown report so results are visible in the repo:
`audit/mechanisms-report.md` and `audit/report.md`. Both exit non-zero on failure,
so they gate CI.

### 1. Mechanisms (`audit/mechanisms.ts`)

Deterministic assertions over the shared machinery every tool depends on — the
pieces whose bugs caused crashes, empty documents, or lost jobs:
`safeShape` / `materialize` (crash-proofing), `parseJSONComplete` (truncation
detection → token-bump retry), `guidanceBlock` (reader notes / deepen-sections),
the Opening Generator's weighted scoring, the mock synthesizer, the internal
payment→generation token, and tool metadata.

### 2. Tools (`audit/full-audit.ts`)

Runs each tool's REAL `build → PDF` pipeline with model calls answered locally by
schema-shaped mocks (`src/lib/services/ai-mock.ts`, activated by `MOCK_AI=true`).

For each tool it checks:

- **Chain completes** — the builder + PDF generator run without throwing.
- **Output is populated** — key sections come back non-empty.
- **PDF is real** — a non-trivial file is produced.
- **Route wiring** (static) — the route imports a builder, writes an output, and
  exposes a download + `done` status.

Writes `audit/report.md` and prints a table. Exit code is non-zero if any tool
fails, so it can gate CI.

## Layers (cheapest → most expensive)

1. **Static wiring** — free, instant (route ↔ builder ↔ PDF ↔ download).
2. **Functional (mock)** — free, seconds — this file. Runs the real pipeline.
3. **Real model quality** — **costs money**; intentionally NOT run here. Do it
   deliberately, per-tool, when you want to judge output *quality* (not wiring).

## Notes

- A few optional cross-lenses (elevation, professional-assessment) and any prompt
  whose JSON schema the synthesizer can't recover fall back to a generic mock;
  that's a mock-coverage gap, not a production defect. Extend `ai-mock.ts`
  (`detectPromptType` + a fixture, or improve `synthFromSchema`) to close it.
- Image/vision tools (moodboard, illustrations, storyboard frames, film-dossier-pro)
  and audio (audiobook) are out of scope here — they need image/audio fixtures
  and a mocked vision/TTS seam.
