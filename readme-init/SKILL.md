---
name: readme-init
description: Write or rewrite a project README to a professional, scannable standard that stays readable for general users. Use when creating a README from scratch, upgrading an existing one, or reviewing a README for quality — covers header blocks, value propositions, feature bullets, quick starts, env tables, project trees, and license sections.
metadata:
  summary: Writes pro READMEs with a scannable, general-reader-friendly structure
---

# Write a Pro README

A README answers a newcomer's questions in the order they ask them. Write it as that sequence, then stop. Every section below maps to one question; skip any section the project can't answer.

## The Question Sequence

1. What is this and why should I care? → Header + Overview
2. What can it do? → Features
3. How does it work? → Architecture / How It Works
4. What is it built with? → Tech Stack
5. Where is everything? → Project Structure
6. How do I run it? → Quick Start
7. How do I know it works? → Verification
8. Where do I read more? → Documentation
9. What am I allowed to do? → License

Never reorder these. A README that opens with installation before saying what the product is loses the reader.

## Section Recipes

### 1. Header Block

Centered logo + name + one-sentence value proposition + proof line + badges + nav links + screenshot.

```markdown
<p align="center">
  <img src="assets/icon.svg" alt="ProjectName" width="64" />
  <h1>ProjectName</h1>
  <strong>One sentence: what it does, for whom, with the key constraint.</strong><br />
  Zero X. Zero Y. Zero Z. — the three things competitors do that you don't
</p>
<p align="center">
  [badges: core tech, differentiator, license]
  [nav: Features · Architecture · Quick Start]
</p>
<p align="center">
  <img src="assets/preview.png" alt="Product screenshot" width="100%" />
</p>
```

Rules:
- Value proposition ≤ 25 words, plain verbs, names the user and the outcome.
- The "Zero X. Zero Y." line states the differentiators as short negations — only if they are real selling points.
- Badges: 2–4 maximum. One for the core tech, one for the differentiator, one for license. More is noise.
- Nav links are anchor links to the 3–5 sections a returning reader jumps to.
- Screenshot is the retina product shot, not a logo wall. `width="100%"`.

### 2. Overview / What Is This

One short paragraph: the problem people have, the old way it's handled, and what this project does instead. End with a concrete "weeks later you can find it by X" style use case — one sentence the reader recognizes from their own life.

No feature names, no architecture terms. If a general user can't paraphrase it back, rewrite it.

### 3. Features

Every bullet is: **Bold name** — concrete behavior with numbers.

```markdown
- **Sub-20 ms local cross-filtering** — clicking any bar re-runs parameterized
  queries in the worker with zero server round-trips.
```

Rules:
- Lead with the benefit, not the mechanism. Mechanism earns the second half of the sentence.
- Numbers wherever they exist: file-size limits, latency, click counts, version caps.
- 5–8 bullets. More than 8: group under sub-headers or cut the weak ones.
- No bullet may be a bare label ("Fast", "Modern UI"). If you can't extend it with an em-dash and a concrete behavior, it isn't a feature.

### 4. Architecture / How It Works

Optional — include only when the mechanism is a selling point (privacy, performance, offline).

- One mermaid `flowchart` of the main data path, ≤ 6 nodes, labels say what crosses each edge.
- Follow with one paragraph on the invariant the diagram implies ("the renderer never receives table data — only SQL strings and params").
- If the selling point is a boundary (what leaves the machine), make it a table: Field | Sent | Notes, with a **Never** row for the sensitive thing. This is the strongest trust device a README can have.

### 5. Tech Stack

Table, one row per layer, exact pinned versions.

```markdown
| Layer | Technology |
|---|---|
| Web | Next.js `16.5.2`, React `19.3.1`, TypeScript `^5` |
```

Keep to the layers a contributor would touch (runtime, styling, data, auth, build). Include monorepo tooling and test tooling rows if present.

### 6. Project Structure

Annotated tree, `text` fence, one inline `#` comment per meaningful directory. Depth 3, only directories a reader must navigate. Prune generated folders and config noise. The comment answers "what lives here", never restates the folder name.

### 7. Quick Start

Prerequisites as a short bullet list (versions exact: "Node.js 20.9+"). Then numbered `###` steps, each step: a `bash` fence + one sentence stating the observable outcome ("The app runs at http://localhost:3000").

Env vars as a table — Variable | Required | Default | Description — plus one sentence on what happens if required keys are omitted (fallback mode, error, nothing works). Optional services get their own numbered step marked "Optional:".

### 8. Verification

Table of commands — Command | Description — covering typecheck, lint, build, tests. If the project has no tests, say so plainly and name what it verifies with instead.

### 9. Documentation

Table — Document | What it covers — linking DESIGN.md, ARCHITECTURE.md, briefs, sub-READMEs. One row each, "what it covers" phrased as the question it answers.

### 10. License

One sentence, linked to the file. If proprietary: name who must grant permission and for what, in plain words ("Copying, modifying, or commercial use requires prior written permission from the copyright holder"). Never leave it implied.

## Writing Rules

- Sentences ≤ 20 words. One idea each.
- Numbers over adjectives: "up to 100 MB", not "handles large files"; "sub-20 ms", not "blazing fast".
- Tables for anything compared on the same axes (commands, variables, docs, stack layers). Prose for everything else.
- Every link's text names its destination. Never "click here", never a bare relative path as prose.
- Lead paragraphs carry the meaning; a skimmer reading only headers, bold lead-ins, and table rows must still understand the product.
- Em-dash feature bullets, `###` numbered steps, `text` trees, mermaid only for the one main flow — one form per idea, never repeat the same content in two shapes.

## Scaling

- **Minimal (script, small lib):** Header (no nav), Overview, Features (3–5), Quick Start, License. One screen.
- **Standard (app, library):** full sequence minus Architecture and Documentation table if they'd be one row each.
- **Full (platform, monorepo, privacy- or perf-critical):** everything, plus the boundary table and a `docs/` map.

Adding a section that answers no reader question is bloat; cut it.

## Pre-Publish Checklist

- [ ] Value proposition readable in ≤ 5 seconds; screenshot visible without scrolling on a laptop.
- [ ] A general user can paraphrase the Overview without knowing the stack.
- [ ] Every feature bullet has a number or a concrete behavior.
- [ ] Quick Start runs end-to-end from a clean clone with only what the README says.
- [ ] Env table lists defaults and the no-key behavior.
- [ ] Tree depth ≤ 3, every shown dir annotated, no generated output.
- [ ] License section states the actual terms in one sentence.
- [ ] Badges ≤ 4; nav links all resolve to real anchors.
- [ ] Skim test: headers + bold lead-ins alone still tell the story.
