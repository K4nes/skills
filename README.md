<h1 align="center">skills</h1>

<p align="center">
  <strong>Personal agent skills for coding agents — write a pro README, and explain UI changes with before/after evidence.</strong>
</p>

<p align="center">
  <a href="https://skills.sh/K4nes/skills"><img src="https://skills.sh/b/K4nes/skills" alt="skills.sh installs" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-111216?style=flat" alt="MIT License" /></a>
</p>

<p align="center">
  <a href="#skills">Skills</a> ·
  <a href="#install">Install</a> ·
  <a href="#usage">Usage</a> ·
  <a href="#project-structure">Project Structure</a> ·
  <a href="#license">License</a>
</p>

## Overview

Agent skills are reusable instruction packs that teach a coding agent how to do one job well. This repo is my personal collection, published to [skills.sh](https://skills.sh/K4nes/skills) and installable with one command into Claude Code, Codex, Cursor, omp, and 40+ other agents.

Each skill is a single `SKILL.md` with concrete rules and a checklist — not a vague prompt.

**Why this over alternatives:** Most README skills on skills.sh are either a thin one-paragraph prompt or a heavy audit framework. `readme-init` sits between them: it scans the repo, asks the user for what only they know (audience, alternatives, status), then writes from a section-by-section recipe and verifies every claim.

**Status:** actively maintained.

## Skills

| Skill | What it does | Install |
| --- | --- | --- |
| [`readme-init`](readme-init/SKILL.md) | Writes or rewrites a README that stays scannable for general users. Asks for audience, alternatives, and status; includes section recipes, project-type rules, and a pre-publish checklist. | `npx skills@latest add K4nes/skills --skill readme-init` |
| [`ui-previews`](ui-previews/SKILL.md) | Explains what changed visually in a branch, PR, or commit. Produces an annotated before/after HTML report from captured evidence. | `npx skills@latest add K4nes/skills --skill ui-previews` |

### `readme-init`

- **Reader-first section sequence** — answers what, why, features, architecture, setup, verification, docs, license, in that order.
- **Asks before drafting** — calls the agent's user-question tool for audience and project type, why over alternatives, and project status; skips anything discoverable from the repo.
- **Repo-verified claims** — env names, versions, links, and commands checked against the manifest and `.env.example`.
- **General-reader rules** — sentences ≤ 20 words, numbers over adjectives, tables for comparisons, no bare-label feature bullets.
- **Registry-safe** — absolute image URLs and Markdown fallback when the README is also published to npm or PyPI.

### `ui-previews`

- **Before/after evidence** — one numbered card per observable delta, with cropped screenshot pairs and orange callout boxes.
- **Operator-readable report** — self-contained `report.html`, inline CSS, no JavaScript or dependencies.
- **Honest scope** — separate sections for unchanged, non-UI, and not-observed items.

## Install

### Prerequisites

- Node.js 22.20+ for the `npx skills` installer.
- Node.js 18+ for the `ui-previews` report builder.
- Any agent that reads `SKILL.md` skills (Claude Code, Codex, Cursor, omp, and others).

### Install everything

```bash
npx skills@latest add K4nes/skills
```

The CLI asks which skill, agent, and scope (project or global) to install to.

### Install one skill

```bash
npx skills@latest add K4nes/skills --skill readme-init
npx skills@latest add K4nes/skills --skill ui-previews
```

Non-interactive install: add `-a universal -y`, and `-g` for a global install.

```bash
npx skills@latest add K4nes/skills --skill readme-init -a universal -y
```

### Update

```bash
npx skills@latest update
```

## Usage

- **READMEs** — ask your agent: *"write a README for this repo"* or *"review my README"*. `readme-init` scans the repo, asks for any missing context, then writes or rewrites the file.
- **UI changes** — ask: *"explain the UI changes on this branch"*. `ui-previews` captures before/after evidence and builds the report:

```bash
node ~/.agents/skills/ui-previews/scripts/build-report.mjs <evidence-dir>/deltas.json
```

## Project Structure

```text
skills/
├── readme-init/
│   └── SKILL.md            # README writing skill: recipes, ask-user step, checklist
├── ui-previews/
│   ├── SKILL.md            # UI change explanation skill: evidence + report contract
│   └── scripts/
│       └── build-report.mjs # Builds the self-contained report.html
├── LICENSE                 # MIT
└── README.md
```

## Verification

There is no test suite. Before pushing a skill change, check its YAML frontmatter (`name`, `description`, `metadata.summary`) and syntax-check the report builder:

```bash
node --check ui-previews/scripts/build-report.mjs
```

## Documentation

| Document | What it covers |
| --- | --- |
| [readme-init/SKILL.md](readme-init/SKILL.md) | Full README recipe: scan step, user questions, section templates, writing rules, checklist. |
| [ui-previews/SKILL.md](ui-previews/SKILL.md) | Full UI preview workflow: delta definition, report anatomy, visual contract. |
| [skills.sh/K4nes/skills](https://skills.sh/K4nes/skills) | Registry listing, install counts, and security audit status. |
| [LICENSE](LICENSE) | MIT license terms. |

## Contributing

Issues and PRs welcome. Run `node --check ui-previews/scripts/build-report.mjs` before opening one.

## License

Licensed under the [MIT License](LICENSE).
