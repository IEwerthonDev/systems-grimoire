# AGENTS.md

Guidance for AI agents working in this repository.

## What this project is

**System Design Quest** — a browser-based educational game for learning system design. Players read real-world problems, gather functional/non-functional requirements, draw 3D architecture diagrams with animated data-flow connections, and receive detailed AI judgment with improvement suggestions.

Inspired by [System Design Playground](https://system-design-playground.replit.app/) and the 3D patterns from nj-mmo.

## How we work

Features are built with **TLC Spec-Driven Development**. The skill is in
`~/.agents/skills/tlc-spec-driven/SKILL.md`; Claude Code does not load that folder on its
own, so read the file before starting a feature.

1. **Specify** → `.specs/features/[feature]/spec.md`
2. **Design** → `.specs/features/[feature]/design.md` (Large/Complex only)
3. **Tasks** → `.specs/features/[feature]/tasks.md`
4. **Execute** → implement + test + atomic commit per task
5. **Verify** → independent Verifier sub-agent (author ≠ verifier)

Read `.specs/STATE.md` before any architectural decision. Active `AD-NNN` entries are constraints.

## Branch strategy

- `main` = production
- `feature/<story-slug>` = development branch per story/phase
- Merge to `main` only after Verify PASS

## Git remote (SSH only)

- Remote URL uses SSH: `git@github.com:IEwerthonDev/system-design-quest.git`
- Keep `origin` on SSH; push and fetch are set up for it
- Repo: https://github.com/IEwerthonDev/system-design-quest (browse only)

## Testing principles

1. **Tests derive from spec acceptance criteria** — never mirror implementation
2. **WebGL is not testable in Vitest** — assert via `window.__GAME_STATE__` and serialized `ArchitectureGraph`
3. **One atomic commit per task** — never batch
4. **Gate must pass** before a task is done: `npm run lint`, `npm run test`, `npm run build`. Run `npm run test:e2e` once at the end of the feature
5. **Deterministic tests** — no wall-clock sleeps; inject time for animations
6. **Fast tests** — >10s per test file is a defect

## Key patterns (from nj-mmo)

- `createCanvasRenderer()` + `startRenderLoop()` for Three.js
- Manifest-driven component assets (`component-manifest.ts`)
- `window.__GAME_STATE__` test hook
- Raycast for component selection/drag
- `component-lab.html` for asset iteration

## Current phase

See the Handoff section of `.specs/STATE.md`.
