<h1 align="center">skills</h1>

<p align="center">
  <strong>Reusable skills for coding agents — installable in one command.</strong>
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

Each skill is a self-contained folder with a concrete `SKILL.md` — plus reference code or scripts where useful, never a vague prompt.

**Why this over alternatives:** Most README skills on skills.sh are either a thin one-paragraph prompt or a heavy audit framework. `readme-init` sits between them: it scans the repo, asks the user for what only they know (audience, alternatives, status), then writes from a section-by-section recipe and verifies every claim.

**Status:** actively maintained.

## Skills

| Skill | What it does | Install |
| --- | --- | --- |
| [`readme-init`](readme-init/SKILL.md) | Writes or rewrites a README that stays scannable for general users. Asks for audience, alternatives, and status; includes section recipes, project-type rules, and a pre-publish checklist. | `npx skills@latest add K4nes/skills --skill readme-init` |
| [`ui-previews`](ui-previews/SKILL.md) | Explains what changed visually in a branch, PR, or commit. Produces an annotated before/after HTML report from captured evidence. | `npx skills@latest add K4nes/skills --skill ui-previews` |
| [`dither-composition`](dither-composition/SKILL.md) | General-purpose ordered-dither pixel art on pure Canvas 2D for icons, logos, typography, products, characters, objects, or scenes. Ships a zero-dependency TS engine, optional React canvas host, and 4 recipe patterns. | `npx skills@latest add K4nes/skills --skill dither-composition` |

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

### `dither-composition`

- **Logical pixel grid first** — Bayer 4×4 thresholds and discrete color ramps on a low-resolution `DitherLayer` grid scaled with `image-rendering: pixelated`, never downscaled anti-aliased art.
- **Crisp 1-bit silhouettes, dithered interiors** — analytic SDFs, heightfields, or cached SVG/typography alpha masks with scalar lighting `L` (`sdfLight`) and one consistent light direction.
- **Layered occlusion without background holes** — scratch-layer pooling (`getLayer`), `drawLayer` compositing, Bayer dissolve fields (`applyKeepField`), and optional 1-bit transparency or exact `--bg` opaque blending.
- **Copy-and-go TypeScript references** — `ditherCore.ts` (pure TS, zero dependencies), optional React `<DitherSurface>` with 30fps cap, off-screen rAF pause, and live `prefers-reduced-motion`, plus 4 recipe factories.
- **Subject-agnostic rules** — one core pipeline and anti-pattern set for any shape; shape-specific geometry and recipe options live in `usage-and-recipes.md` so the main guide stays general.

## Install

### Prerequisites

- Node.js 22.20+ for the `npx skills` installer.
- Node.js 18+ for the `ui-previews` report builder.
- Any agent that reads `SKILL.md` skills (Claude Code, Codex, Cursor, omp, and others).
- `dither-composition` needs no packages of its own; its React `<DitherSurface>` wrapper is optional (vanilla TS Canvas 2D works without React).

### Install everything

```bash
npx skills@latest add K4nes/skills
```

The CLI asks which skill, agent, and scope (project or global) to install to.

### Install one skill

```bash
npx skills@latest add K4nes/skills --skill readme-init
npx skills@latest add K4nes/skills --skill ui-previews
npx skills@latest add K4nes/skills --skill dither-composition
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

- **Dither pixel art** — ask your agent: *"compose a Bayer-dithered icon for this logo"* or *"turn this product sketch into ordered-dither pixel art"*. The skill points your agent to `dither-composition/references/ditherCore.ts` (pure TS) and `DitherSurface.tsx` (React host) to copy into your project — they are reference files, not a runtime package.

## Project Structure

```text
skills/
├── readme-init/
│   └── SKILL.md            # README writing skill: recipes, ask-user step, checklist
├── ui-previews/
│   ├── SKILL.md            # UI change explanation skill: evidence + report contract
│   └── scripts/
│       └── build-report.mjs # Builds the self-contained report.html
├── dither-composition/
│   ├── SKILL.md            # Ordered-dither composition rules, 7-step pipeline, anti-patterns, checklist
│   └── references/
│       ├── ditherCore.ts        # Pure TS Bayer, ramp, SDF, layer, dissolve, and reflection primitives
│       ├── DitherSurface.tsx    # Optional React canvas host (30fps cap, off-screen pause, reduced motion)
│       ├── dither-surface.css   # Pixelated scaling, square/banner modifiers, fixed background classes
│       ├── recipes.ts           # 4 tested recipe factories (artifact, botanical, vector mark, landscape strip)
│       └── usage-and-recipes.md # Integration patterns, recipe APIs, parameter table, shape cookbook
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
| [dither-composition/SKILL.md](dither-composition/SKILL.md) | Full ordered-dither rules, layer/dissolve model, 7-step pipeline, anti-patterns, and verification checklist. |
| [dither-composition/references/usage-and-recipes.md](dither-composition/references/usage-and-recipes.md) | Host mounting patterns, vanilla TS loop, recipe options, engine parameters, and shape cookbook. |
| [skills.sh/K4nes/skills](https://skills.sh/K4nes/skills) | Registry listing, install counts, and security audit status. |
| [LICENSE](LICENSE) | MIT license terms. |

## Contributing

Issues and PRs welcome. Run `node --check ui-previews/scripts/build-report.mjs` before opening one.

## License

Licensed under the [MIT License](LICENSE).
