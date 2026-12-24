---
name: dither-composition
description: "Compose ordered-dither pixel art for any subject—icons, logos, typography, products, characters, geometric or organic objects, patterns, or scenes—on Canvas 2D using Bayer thresholds, palette ramps, scalar lighting, and layered masks. Use for dither composition, Bayer shading, procedural pixel art, or turning vector shapes into crisp dither."
metadata:
  summary: General-purpose ordered-dither composition on pure Canvas 2D with Bayer thresholds, palette ramps, 1-bit contours, and layered masks
---

# Dither Composition

A general-purpose method for **composing ordered-dither artwork for any subject the user asks for**. An icon, logo, letterform, product object, plant, character, crystal, data pattern, vehicle, building, or landscape all follow the same pipeline: a low-resolution logical pixel grid, deterministic Bayer thresholds, discrete palette ramps, scalar lighting, and binary masks composited through layers.

Everything here is subject-agnostic. All reference code runs on **pure Canvas 2D** — no WebGL, no Three.js, no dithering library, and no npm package to install.

## Reference files

Read or copy only the files the current task needs:

| File | When to read / use it | Contents |
| --- | --- | --- |
| [`references/ditherCore.ts`](references/ditherCore.ts) | Always copy when using this engine (pure TS, zero React dependency) | `BM4` & `makeBayer`, `bayerVisible`, `sampleRamp`, `lerpPalette`, `hexToRgb`, `hash1`/`hash2`, SDF primitives + `sdfLight`, dissolve fields, `DitherLayer`, `rasterizeAlphaMask`, `stampMistGlaze`, `paintReflection`. |
| [`references/DitherSurface.tsx`](references/DitherSurface.tsx) | React projects that want automatic canvas lifecycle | `<DitherSurface>` with ResizeObserver, layer pool `getLayer`, fps cap, `dt` clamp `0.1`, `simTime` frozen on pause, off-screen rAF stop, live `prefers-reduced-motion` without rAF, and accessibility roles. |
| [`references/dither-surface.css`](references/dither-surface.css) | Every project using `DitherSurface` | `pixelated`/`crisp-edges` scaling, square/banner aspect modifiers, `.is-fixed` + `.dither-content`, focus ring, reduced-motion rules. |
| [`references/recipes.ts`](references/recipes.ts) | Four tested recipe families showing how to structure a `draw` function | `createArtifactRecipe`, `createBotanicalRecipe`, `createVectorMarkRecipe`, `createSkylineStripRecipe`. Adapt geometry to the user's subject; reuse the pipeline. |
| [`references/usage-and-recipes.md`](references/usage-and-recipes.md) | Detailed integration, vanilla TS/JS without React, recipe options, parameter tuning, or specialized shape geometry | Host layout patterns, vanilla loop, options for all 4 recipes, text/SVG `paint` examples, parameter table, crystal/silhouette/reflection cookbook. |

## 1. Core principles (apply to every subject)

1. **Logical pixels first, never a high-res image downscaled.**
   Compose on a logical grid `W × H` (roughly `cssWidth / pixelSize`). Every logical pixel is an explicit decision of color and existence (`mask`). Back the canvas at `W × H` and scale it with CSS `width:100%; height:100%` plus `image-rendering: pixelated; image-rendering: crisp-edges`. Never draw an anti-aliased high-resolution illustration and rely on CSS scale or blur to make it "look pixel".

2. **Bayer 4×4 is deterministic spatial structure, not random noise.**
   `B4 = [[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]]`, `BM4 = (v + 0.5) / 16`. One convention everywhere: **a pixel is visible iff `coverage > threshold`**. At coverage `0`, `0%` of pixels show; at coverage `1`, `100%` show (highest threshold is `15.5/16`).
   - `BM4` is the default: fine enough for tonal transitions, crisp enough to read as pixel art.
   - `makeBayer(2)` is coarser/blockier; `makeBayer(8)` is finer/denser. All dither functions accept an optional `matrix` argument.
   - Never call `Math.random()` per pixel per frame for texture: the pattern boils. Use fixed Bayer thresholds and deterministic `hash1`/`hash2` for static variation.

3. **Crisp outer contour, dithered interior.**
   For small or recognizable subjects (icons, logos, products, characters), draw the outer silhouette as hard 1-bit (`sdf <= 0` or `alpha >= 0.5`). Use dither **inside** the silhouette to pick colors from a ramp (`sampleRamp(ramp, L, x, y)`), and on glows, mists, shadows, and intentional dissolves. Dithering the outer contour of a small shape shatters its silhouette. (`ditherContour: true` in the vector recipe exists for large shapes that intentionally want stippled edges.)

4. **Separate geometry, existence mask, and color via layers (`DitherLayer`).**
   Each `DitherLayer` holds `rgb` (read only where `mask[i] === 1`) and a binary `mask` (`0/1`).
   - `clear()` a layer at the start of a frame (clears `mask` only — fast for sparse layers).
   - Draw back-to-front with `target.drawLayer(layer)`. Pixels absent (`mask = 0`) on an upper layer never overwrite layers below. Occlusion falls out of draw order automatically (a foreground layer covers background particles without manual per-pixel checks).
   - Dissolve an object locally on its **own layer** with `layer.applyKeepField(...)` **before** `target.drawLayer(layer)` — never on the layer holding the background, or you punch holes through to the page behind it.

5. **Shade with a scalar light field `L ∈ [0,1]` on a discrete color ramp.**
   - Give each material role a dark→light ramp: e.g. `body = [shadow, mid, light, highlight]`. `sampleRamp` mixes two adjacent ramp stops via the Bayer threshold of `L`'s fractional part, so output pixels always land on exact ramp colors — never muddy RGB in-betweens.
   - Keep one consistent light direction across the scene. With SDFs use `sdfLight(sdf, px, py, lightX, lightY, ambient)` where `(lightX, lightY)` points **toward the light** (top-left light: `-0.7, -0.7`).
   - Hero subjects get a wide contrast range (`L` around `0.05..1`); background/support planes get a compressed band (`0.2..0.6` on a ramp closer to the background color) for atmospheric depth.
   - Draw specular glints, lit accents, or emissive spots as crisp solid accent colors above ramp shading.

6. **Soft masks are scalar fields + Bayer, never opacity blur.**
   - `linearField(value, start, end)` maps distance/position linearly to `0..1` (works ascending or descending).
   - `radialField(dist, inner, outer)` maps radial distance to a fade (`1 - radialField(...)` for center-out reveal).
   - `topDissolveField(y, H, fraction)` gives a straight horizontal top dissolve.
   - `computeSideFade(cssWidthPx, colHalfPx, pix)` + `columnKeepField(x, W, colHalfW, fadeW)` give a symmetric vertical dissolve protecting a center zone.
   - To *add* a thin mist or color glaze over existing art, use `stampMistGlaze` or `setDither` on a separate effect layer, then `target.drawLayer(...)`.

7. **Choose 1-bit transparency vs opaque background deliberately.**
   On `DitherLayer`/`DitherSurface`:
   - `background = null` (default): `mask = 0` → `alpha = 0`, `mask = 1` → `alpha = 255`. No partial alpha, so dither edges stay sharp over photos, gradients, or UI. Use for standalone objects, icons, stickers, and transparent dissolves.
   - `background = hexToRgb('#1a1a1a')` (or any RGB): `mask = 0` fills with that solid RGB. Use for full-bleed backgrounds so dissolves blend seamlessly into `html/body`. **It must match the page background (`--bg`) exactly** — at alpha `255` even a 1-step difference shows as a box. Derive both from the same hex via `hexToRgb`.

8. **Motion must not make Bayer stipple swim.**
   - Static fields and page dissolves index Bayer by screen coordinates `(x, y)`.
   - Moving sprite/object layers must carry their texture with them: `drawLayer` samples by source coordinates `(sx, sy)` by default so stipple moves with the layer. In manual moving pixel loops use `bayerVisible(cov, x - originX, y - originY)` with integer object origin `originX`/`originY`.
   - Keep simulation positions normalized (`x/W`, `y/H`) or recompute from `W`/`H` each frame so resize is safe. Clamp `dt = min(0.1, dt)` and use `frame.time` from `DitherSurface` (accumulates `dt`, so it freezes with pause/reduced motion). Keep ambient motion slow, small, and bounded.

---

## 2. Seven-step pipeline for any subject

Detailed geometry recipes, all recipe options, host patterns, vanilla JS loop, and parameter tables are in [`references/usage-and-recipes.md`](references/usage-and-recipes.md).

1. **Define subject, gestalt, and host context.**
   - Inline object/sticker/emblem → transparent `background={null}`, clear negative space, no automatic card wrapper.
   - Logo/icon/letterform → simple silhouette, `alpha >= 0.5` contour, thin bevel.
   - Wide banner/strip → one dominant horizontal structure (horizon, ridge line, shelf line) + depth planes + grounding.
   - Full-bleed backdrop behind text/UI → `.is-fixed` + center protection (`computeSideFade`/`columnKeepField` or a custom keep field), richest detail in outer margins.

2. **Pick `pixelSize` (`PIX`) and test gestalt at the smallest logical grid.**
   - `2–3` fine detail; `4` balanced default; `6–8` chunky/poster. A `240px` CSS box at `pixelSize=4` has only a `60×60` logical pixel grid.
   - Important features must be at least `2×2` logical pixels; if one doesn't fit, enlarge or drop it. Use `maxWidth` (not fixed `width` px alone) so mobile never overflows.

3. **Choose geometry / silhouette representation:**
   - Analytic SDFs (`sdCircle`, `sdBox`, `sdRoundBox`, `sdCapsule`, `sdEllipse`, `sdPolygon` — negative inside) for geometric objects and silhouettes + `sdfLight`.
   - Heightfield `topY[x]` for profiles, skylines, ridges, waves, charts (cache profile per `W`/shape, don't recompute per pixel).
   - `rasterizeAlphaMask(W, H, paint)` (`Path2D`, SVG path, stroke, `fillText`) for vector or typographic shapes → contour `alpha >= 0.5`. **Cache alpha buffers** keyed by `${W}x${H}:${cacheKey}`; never `getImageData` per frame. Clip interior details (veins, seams, highlights) to the parent mask.

4. **Build role-based palettes and state transitions.**
   - Material ramps dark→light (`hexToRgb`): full `L` range on focal shapes, compressed `L` on far planes.
   - Interpolate between moods/variants with `lerpPalette(cur, target, sp)` (`sp ≈ 0.08` for smooth animated blend).
   - **Snap to final state in `frame.staticMode`** (`sp = 1`, reveal `1`) so reduced-motion users get the finished artwork, never a half-transitioned state.

5. **Compose layers back → front with deliberate occlusion:**
   - Typical order: ambient/far field → glow/halo → background particles → low-contrast mid silhouette → back occluder → hero subject (full contrast) → front occluder/accents → grounding (contact shadow, reflection, mist).
   - For shapes wrapping around a subject (rings, frames, ribbons), split into `back` and `front` layers sandwiching the hero instead of needing a Z-buffer.
   - Put stippled glow/shadow/mist on their own effect layers (`setDither`) then `target.drawLayer(...)`.
   - Balance visual mass without forcing mirror symmetry (heavy form on one side balanced by smaller clusters or bright accents on the other).

6. **Add restrained motion and accessible interaction:**
   - Ambient motion should be small and slow: `1–2` logical px oscillation on `frame.time`, or target velocity changes via `lerp` (`blend = min(1, dt*0.85)`) every few seconds with safe bounds and opposite-side respawn. Avoid constant one-way conveyor particles.
   - Persistent variant/mood switching → explicit activation (`onActivate`: `pointerdown` + `Enter`/`Space`), not hover-only switching, which triggers accidentally as the cursor passes. Use hover only for non-essential previews that have a keyboard/focus equivalent.
   - Let `DitherSurface` assign roles: `onActivate` → `role="button"` + `tabIndex` + `Enter`/`Space`; `ariaLabel` alone → `role="img"`; neither → `aria-hidden`. Make `ariaLabel` describe the current state and never nest buttons/links inside the host.

7. **Finish with ramp discipline and grounding contrast:**
   - Use Bayer stipple for simulated transparency, not many alpha-blended shades. `lerpPalette` blends only during transitions and lands on discrete stops at rest.
   - Ground floating subjects with a contact shadow, reflection, or rim glow, and check it against the actual page background (dark contact shadows disappear on dark pages — prefer a subtle grounding glow or rim light there).

## 3. Quick start in React

Copy `ditherCore.ts`, `DitherSurface.tsx`, and (if used) `recipes.ts` into one folder in your project (e.g. `src/dither/`) and import `dither-surface.css` once in global CSS (`import './dither/dither-surface.css'`). For Next.js App Router add `'use client'` to the importing component. No npm dependencies to add.

State pattern that never resets caches or lerp state: **factory in `useMemo` once per instance**, **latest state read through a `useRef` getter**, and **`redrawKey`** passed so static/reduced-motion canvases redraw immediately when state changes:

```tsx
import { useMemo, useRef, useState } from 'react';
import { DitherSurface } from './dither/DitherSurface';
import { hexToRgb } from './dither/ditherCore';
import { createArtifactRecipe, type ArtifactMood } from './dither/recipes';

export function Showcase() {
  const [mood, setMood] = useState<ArtifactMood>('ember');
  const moodRef = useRef(mood);
  moodRef.current = mood;

  const drawArtifact = useMemo(() => createArtifactRecipe(() => moodRef.current), []);

  return (
    <DitherSurface
      className="dither-surface-square"
      style={{ maxWidth: 320 }} // CSS already sets width:100% — never fixed width:320px on mobile
      pixelSize={4}
      draw={drawArtifact}
      onActivate={() => setMood((m) => (m === 'ember' ? 'jade' : m === 'jade' ? 'violet' : 'ember'))}
      ariaLabel={`Pixel artifact (${mood}) — activate to change mood`}
      redrawKey={mood}
      // background={hexToRgb('#1a1a1a')} // only when opaque background must match body exactly
    />
  );
}
```

- **Transparent inline object:** default `background={null}` (1-bit `0`/`255` alpha). Use `.dither-surface-square` or `.dither-surface-banner` with `maxWidth` — those classes set `aspect-ratio` + `height:auto`, so they need no parent height. Custom hosts need a defined height or aspect-ratio.
- **Opaque strip blending into the page:** pass `background={hexToRgb(pageBgHex)}` matching `--bg` exactly. Default `pauseOffscreen` (`true`) stops drawing off-screen.
- **Fixed full-viewport backdrop:** `<DitherSurface className="is-fixed" pauseOffscreen={false} ... />` plus `<div className="dither-content">` around page content (`position:relative; z-index:1` in the reference CSS). Pointer events reach uncovered margins; keyboard users use `Tab` then `Enter`/`Space`.

The four reference recipe factories (patterns to adapt to whatever subject the user asks for):
- `createArtifactRecipe(getMood)` — SDF geometric/sculptural object with back/front ring occlusion (`'ember' | 'jade' | 'violet'`).
- `createBotanicalRecipe(getMood)` — organic/plant form with clipped leaf veins and pot layering (`'terracotta' | 'celadon' | 'nocturne'`).
- `createVectorMarkRecipe({ pathData?, paint?, cacheKey?, ramp?, ... })` — any SVG `Path2D` or `fillText` typography with bevel + Bayer reveal (reads source alpha, so `fillStyle` just needs to be opaque).
- `createSkylineStripRecipe(getPhase, { protectCenterColHalfPx?, topDissolveFraction? })` — layered heightfield strip with water reflection and top dissolve (`'day' | 'dusk' | 'night'`).

Full recipe options, verified SVG/typography `paint` examples, vanilla TS loop without React, parameter tables (`fps`, `animate`, `background`, `getLayer`, Bayer `matrix`), and faceted crystal / character silhouette / mountain / reflection recipes: see [`references/usage-and-recipes.md`](references/usage-and-recipes.md).

## 4. Anti-patterns (apply to any subject)

| Do not do | Consequence | Correct principle |
| --- | --- | --- |
| `Math.random()` per pixel inside the frame loop | Texture "boils" / flickers randomly every frame; shape loses solidity. | Fixed Bayer threshold + `hash1`/`hash2` or a seed stored once in a closure. |
| Dithering the outer contour of a small icon/logo | Silhouette shatters into disconnected dots; unreadable at small sizes. | Crisp `sdf <= 0` or `alpha >= 0.5` contour; dither the interior. |
| Low `ctx.globalAlpha` / CSS `opacity` / `filter: blur` for pixel fades | Mushy semi-transparent off-palette colors; blur destroys the pixel grid. | Convert scalar coverage into a 1-bit decision with `bayerVisible` (`setDither`, `drawLayer({alpha})`, `applyKeepField`). |
| Calling `applyKeepField` on a layer that already holds background art | Erases background behind the object too, punching holes to page color. | Draw object on its own layer (`getLayer('obj')`), call `obj.applyKeepField(...)`, then `target.drawLayer(obj)`. |
| Double stipple: `layer.setDither(..., cov)` then `target.drawLayer(layer, { alpha: cov2 })` on the same mask | Density multiplies (`cov * cov2`) — output looks far thinner/paler than intended. | Dither once on the source layer then `drawLayer(source)` with no `alpha < 1`; or let `drawLayer` alone dither. |
| Forgetting to snap state in `frame.staticMode` | Reduced motion / `animate=false` freezes mid-lerp or mid-reveal. | `sp = frame.staticMode ? 1 : 0.08` and `reveal = frame.staticMode ? 1 : ...`. |
| Calling a stateful factory in JSX (`draw={createArtifactRecipe()}`) or `new DitherLayer` per frame | Factory recreation resets lerp colors and mask caches; per-frame typed-array/ImageData allocation causes GC jank. | Factory in `useMemo`; scratch layers from pooled `frame.getLayer(key)` (resized only on dimension change). `DitherSurface` holds latest `draw` in a ref so loop effects don't restart. |
| Running `rasterizeAlphaMask` / `getImageData` every frame for unchanged shapes | Synchronous GPU→CPU readback blocks the main thread each frame. | Cache `Uint8ClampedArray` alpha in closure keyed by `${W}x${H}:${cacheKey}`; recompute only when size or shape changes. |
| Drawing anti-aliased RGB vector art directly onto the pixel grid | Hundreds of gray/mixed fringe colors outside your palette. | Treat raster alpha as coverage/contour, then color pixels via `sampleRamp` and your own lighting. |
| Fixed `style={{ width: 360, height: 360 }}` without responsive bounds | Horizontal overflow on `390px` mobile screens. | `style={{ maxWidth: 360 }}` with `.dither-surface-square` (built-in `width:100%`), or responsive CSS. |
| Eyeballing `--bg` CSS separately from `background` prop hex | Visible color seam on opaque `mask=0` areas (alpha is 255). | Derive both from one hex via `hexToRgb`, or use transparent `background={null}`. |
| Putting `<button>`/`<a>` inside a `<DitherSurface onActivate={...}>` | Nested interactive controls: broken focus order, and button clicks also fire host `pointerdown` state change. | Interactive host stands alone; render other controls as siblings outside it. |

---

## 5. Verification checklist before finishing

Run what applies to the shape and target project. If a check cannot be run (e.g. no browser available), report **Not verified** — never claim it passed.

- [ ] **Build & types:** `tsc --noEmit && vite build` (or the project's `npm run build`) passes with no errors.
- [ ] **Silhouette legibility (any subject):**
  - [ ] At the smallest target host size (e.g. a `200–240px` box at `pixelSize=4`, i.e. `50–60` logical px wide), the subject is recognizable from its outer contour alone.
  - [ ] Outer contour is crisp pixel-stepped — not blurry, not gray anti-aliased — and interior dither is regular Bayer texture.
  - [ ] No important feature is unintentionally smaller than `2×2` logical pixels; interior detail lines stay clipped inside their parent mask.
  - [ ] Light direction is consistent across every layer (lit sides of all forms and bevels agree).
- [ ] **Layering, dissolve, and transparency:**
  - [ ] Occlusion order is correct (front layers cover hero, hero covers back layers).
  - [ ] Edge/top/side dissolves form clean Bayer patterns and **never erase the background behind an object**.
  - [ ] Straight dissolves have flat horizontal/vertical boundaries when straightness is specified.
  - [ ] With `background={null}`: test over two different page background colors — no old-background box halo. With opaque `background={hexToRgb(...)}`: zero color seam against `body`.
  - [ ] Reflections (if used) mirror silhouettes and accents cleanly with smooth, non-random motion.
- [ ] **Responsive & resize:**
  - [ ] Check desktop (`1440×900`), tablet (`~768px` wide), and mobile (`390×844`).
  - [ ] Zero horizontal overflow; inline hosts use `maxWidth` or responsive constraints.
  - [ ] Resizing across breakpoints updates `W×H` via `ResizeObserver`, keeps normalized positions inside frame bounds, and keeps pixels crisp.
- [ ] **Interaction & accessibility:**
  - [ ] If interactive: pointerdown, `Enter`, and `Space` each trigger **exactly one** state change (no double-cycle from `onClick` plus `onPointerDown`).
  - [ ] `aria-label` names current state; `Tab` shows an unclipped focus ring.
  - [ ] Persistent variants do **not** switch on hover alone.
  - [ ] Non-interactive art has `role="img"` + meaningful `aria-label` or `aria-hidden` (decorative) — never a fake `role="button"`.
- [ ] **Performance, off-screen, and reduced motion (in a real browser when available):**
  - [ ] Frame cap ~30fps on a 60Hz display (`~30` frames/sec, not 60 and not ~25).
  - [ ] Scrolling off-screen stops frame count growth over ≥`300ms` when `pauseOffscreen={true}`; scrolling back resumes smoothly without position jumps.
  - [ ] `prefers-reduced-motion: reduce` before load: no repeating animation loop over ≥`300ms`, artwork renders complete (final palette and full reveal). Click / `Enter` / `Space` still updates state with one static redraw.
  - [ ] Live-toggling reduced motion (`page.emulateMedia`) stops and resumes the loop cleanly.
- [ ] **Console & network:** `0` `pageerror`, `0` `console.error`, and zero 404 asset/font/script requests from the component (use `<link rel="icon" href="data:,">` in bare test pages so favicon 404s don't skew results).
