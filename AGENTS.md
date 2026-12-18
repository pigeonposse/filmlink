# Working on Filmlink

Filmlink is a **library only** — no app, no UI. Monorepo (pnpm):

- `packages/lib/` — the `filmlink` package. Source in `packages/lib/src`, internal imports use the `@/lib/*` alias (→ `packages/lib/src/*`).
- `packages/docs/` — VitePress site (`pnpm docs`).
- `skills/filmlink/SKILL.md` — the skill for AI agents using the library.

Rules:

- Every model call goes through `packages/lib/src/providers/runtime.ts` (`createRuntime().run(model, { input })`). Never import a vendor SDK or read a vendor token.
- Prefer deterministic engine code over model calls; models write, the engine measures.
- Test offline: `pnpm check` (typecheck + smoke tests) and `pnpm audit:engine` (MOCK_AI). Do not run paid models without the maintainer's OK.
- After adding or renaming exports in a domain folder, regenerate `packages/lib/src/modules/*.ts` barrels and keep `packages/lib/src/index.ts` headline exports in sync.
- Never commit `.env*` files or secrets.
