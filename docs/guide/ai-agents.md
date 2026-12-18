# AI agents & skill

Filmlink is built to be driven by AI agents as well as by people. The repository ships a **skill** — a compact, self-contained instruction file — that teaches Claude and other models how to use the library correctly: which function fits which request, how to configure a provider, how to stay offline and within budget, and what never to do.

## Claude Code

Copy the skill into your project (or your user skills folder):

```bash
mkdir -p .claude/skills/filmlink
curl -o .claude/skills/filmlink/SKILL.md \
  https://raw.githubusercontent.com/pigeonposse/filmlink/main/skills/filmlink/SKILL.md
```

Claude loads it whenever a task involves manuscripts, screenplays, storyboards or any other Filmlink job.

## Claude apps & the API

Upload the `skills/filmlink` folder as a custom skill, or paste `SKILL.md` into a project's instructions.

## Other models & agents

The same knowledge is available as plain text for any agent framework:

| File | Use |
| --- | --- |
| [`skills/filmlink/SKILL.md`](https://github.com/pigeonposse/filmlink/blob/main/skills/filmlink/SKILL.md) | Skill format (frontmatter + instructions) |
| [`llms.txt`](https://github.com/pigeonposse/filmlink/blob/main/llms.txt) | The [llms.txt](https://llmstxt.org) index of this documentation |
| [`AGENTS.md`](https://github.com/pigeonposse/filmlink/blob/main/AGENTS.md) | Instructions for coding agents working *on* Filmlink |

Point a system prompt, a Cursor rule, a Copilot instruction file or a custom GPT at `SKILL.md`.

## What the skill teaches

1. **Read before you generate** — run the zero-model engine first; it is free and it is what reports are built on.
2. **Pick the right function** — a request → function map covering every headline tool.
3. **Configure once** — `configure({ runner })` or `FILMLINK_GATEWAY_URL`; never hard-code keys.
4. **Prove it offline** — run with `MOCK_AI=1` before spending money; ask before real paid calls.
5. **Deliver documents** — pair each builder with its `pdf.*` generator.
