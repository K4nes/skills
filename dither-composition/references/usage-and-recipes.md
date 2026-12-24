# Integration Guide, Ready-Made Recipes, and Customization

Read this file when you need detailed mounting patterns, non-React (vanilla TS/JS) usage, the full API of the four ready-made recipes, engine parameter tuning, or specialized geometry recipes.

## Quick setup in a React project

Prerequisites: React + TypeScript. **No new packages to `npm install`.**

1. Copy `ditherCore.ts`, `DitherSurface.tsx`, and (if used) `recipes.ts` into a project folder, e.g. `src/dither/`. Watch relative imports: `DitherSurface.tsx` and `recipes.ts` import `./ditherCore`, so keep all three in the same folder (or adjust import paths). In Next.js App Router, add `'use client';` to the calling component file.
2. Import the CSS once in the global entry: `import './dither/dither-surface.css';`.
3. To use the built-in recipes, copy this pattern (**use `useMemo` for the factory and a `useRef` getter for state** so lerp state and mask caches are not recreated on every render):

```tsx
import { useMemo, useRef, useState } from 'react';
import { DitherSurface } from './dither/DitherSurface';
import { hexToRgb } from './dither/ditherCore';
import {
  createArtifactRecipe,
  createSkylineStripRecipe,
  createVectorMarkRecipe,
  type ArtifactMood,
  type SkylinePhase,
} from './dither/recipes';

export function DitherShowcase() {
  const [mood, setMood] = useState<ArtifactMood>('ember');
  const [phase, setPhase] = useState<SkylinePhase>('dusk');
  const moodRef = useRef(mood);
  const phaseRef = useRef(phase);
  moodRef.current = mood;
  phaseRef.current = phase;

  // Factory is called ONCE per component instance; getters read latest state during draw.
  const drawArtifact = useMemo(() => createArtifactRecipe(() => moodRef.current), []);
  const drawMark = useMemo(() => createVectorMarkRecipe(), []);
  const drawSky = useMemo(() => createSkylineStripRecipe(() => phaseRef.current), []);

  const cycleMood = () =>
    setMood((m) => (m === 'ember' ? 'jade' : m === 'jade' ? 'violet' : 'ember'));

  return (
    <>
      {/* Standalone inline object: transparent, square shape, responsive width */}
      <DitherSurface
        className="dither-surface-square"
        style={{ maxWidth: 320 }} // DO NOT use style={{ width: 320 }} alone — can overflow narrow screens
        draw={drawArtifact}
        onActivate={cycleMood}
        ariaLabel={`Pixel artifact (${mood}) — activate to change material mood`}
        redrawKey={mood} // forces an immediate single redraw when static / reduced motion
        pixelSize={4}
      />

      {/* Any vector logo / icon */}
      <DitherSurface
        className="dither-surface-square"
        style={{ maxWidth: 220 }}
        draw={drawMark}
        ariaLabel="Dithered geometric emblem"
      />

      {/* City strip over solid #1a1a1a background that blends into the page background */}
      <DitherSurface
        className="dither-surface-banner"
        style={{ maxWidth: 960 }}
        draw={drawSky}
        background={hexToRgb('#1a1a1a')}
        onActivate={() => setPhase((p) => (p === 'day' ? 'dusk' : p === 'dusk' ? 'night' : 'day'))}
        ariaLabel={`Skyline (${phase}) — activate to change phase`}
        redrawKey={phase}
        pixelSize={4}
      />
    </>
  );
}
```

**Why `redrawKey` matters in `staticMode` / reduced motion:** the `requestAnimationFrame` loop is off. When the user clicks and React changes `mood`, `DitherSurface` stores the latest `draw` in a ref and the `[redrawKey, bgKey]` effect triggers one immediate static redraw. Without `redrawKey` (or calling `ref.current?.redraw()` via `DitherSurfaceHandle`), a static canvas has no way to know its state closure changed.

### Three layout host patterns

1. **Transparent inline object:**
   - Use `background={null}` (default) and `.dither-surface-square` with `style={{ maxWidth: N }}` (or a fixed-size wrapper). This CSS modifier sets `aspect-ratio: 1 / 1; height: auto`, so it does not need a pre-set parent height.
   - For other ratios, write your own CSS: e.g. `.hero-art { aspect-ratio: 4 / 3; height: auto; max-width: 480px; }`. Remember an inline host **must have a defined height**, because `.dither-surface` defaults to `height: 100%`.

2. **Inline banner / footer dissolving into the page color:**
   - Use `.dither-surface-banner` (`aspect-ratio: 16/7`) or a fixed-height CSS class (e.g. `height: 360px` and `280px` at `<=560px` for a footer).
   - Pass `background={hexToRgb(pageBgColor)}` if you want areas outside the mask filled solid with no gaps; leave it `null` if there is a gradient/image behind it that should show through the Bayer gaps.
   - Use default `IntersectionObserver` behavior (`pauseOffscreen={true}`) so below-the-fold strips stop drawing completely when off-screen.

3. **Full-viewport background behind reading content:**
   ```tsx
   <div className="app-shell">
     <DitherSurface
       className="is-fixed"
       draw={drawWideComposition}
       background={hexToRgb('#1a1a1a')}
       pixelSize={4}
       pauseOffscreen={false} // fixed background is always in the viewport
     />
     <div className="dither-content">
       <main className="reading-col">{/* reading content */}</main>
     </div>
   </div>
   ```
   - `.is-fixed` CSS already sets `position: fixed; inset: 0; z-index: 0; height: auto` and `.dither-content` sets `position: relative; z-index: 1`.
   - If you want a clear center area behind text/UI with dithered art only in the outer margins, call `target.applyKeepField(...)` inside `draw` or draw only in the margins. For a symmetric vertical dissolve around a center content zone use:
     ```ts
     import { columnKeepField, computeSideFade } from './dither/ditherCore';
     // Inside draw(frame):
     const { colHalfW, fadeW } = computeSideFade(frame.cssWidth, COL_HALF_PX, frame.pixelSize);
     target.applyKeepField((x) => columnKeepField(x, frame.width, colHalfW, fadeW));
     ```
   - Do not put `pointer-events: none` on an interactive host if you want the background to be clickable in the margins. The area over `.dither-content` (`.reading-col`) receives content pointer events; the margin area outside the column receives canvas pointer events. Keyboard users can still `Tab` to the background host and press `Enter`/`Space`.

### Using `DitherLayer` without React (vanilla TS/JS)

The core engine does not depend on React. Create a sized `<div class="dither-surface">` containing a `<canvas>`, then run a small loop of your own using the same principles:

```ts
import { DitherLayer } from './ditherCore';

const host = document.querySelector<HTMLElement>('#dither-host')!;
const canvas = host.querySelector('canvas')!;
const ctx = canvas.getContext('2d')!;
const pix = 4;
const target = new DitherLayer(1, 1);
let img = ctx.createImageData(1, 1);

function size() {
  const r = host.getBoundingClientRect();
  const W = Math.max(1, Math.ceil(r.width / pix));
  const H = Math.max(1, Math.ceil(r.height / pix));
  canvas.width = W; canvas.height = H;
  target.resize(W, H);
  img = ctx.createImageData(W, H);
}

function drawFrame() {
  target.clear();
  // ... draw your shape into target (SDF / heightfield / rasterizeAlphaMask) ...
  target.toImageData(img, null); // null = 1-bit transparency
  ctx.putImageData(img, 0, 0);
}

size();
drawFrame();
window.addEventListener('resize', () => { size(); drawFrame(); });
// For non-reduced animation: cap at ~30fps (interval >= 33ms), clamp dt <= 0.1s,
// stop rAF on prefers-reduced-motion and while off-screen (IntersectionObserver).
```

---

## Ready-made recipes and customization points

All recipes return a `draw: (frame: DitherFrameContext) => void` function directly compatible with `<DitherSurface draw={...}>`.

### A. `createArtifactRecipe(getMood?)` — geometric / sculptural object
- File: `recipes.ts`, moods `'ember' | 'jade' | 'violet'`.
- Demonstrates:
  - Bayer ellipse contact shadow and exponential halo on their own layers.
  - A ring broken into `ringBack` and `ringFront` (rotated local plane classification `uy`) for true occlusion wrapping around a sphere.
  - SDF sphere with `sdfLight` (light direction `-0.62, -0.78`), rim highlight near the lit edge, deterministic micro-grain `hash2(x,y) ± 0.02`, and a crisp specular disc.
  - Palette transitions via `lerpPalette` with `sp = 0.08` (`1` in `staticMode`).
- How to adapt to other shapes: replace `sphereSdf` with an SDF union `min(...)` of shapes or `sdRoundBox`/`sdPolygon`; keep the back/front layer split for parts that wrap around each other.

### B. `createBotanicalRecipe(getMood?)` — organic / plant / still life
- File: `recipes.ts`, moods `'terracotta' | 'celadon' | 'nocturne'`.
- Demonstrates:
  - Stems from segmented `sdCapsule` with sway increasing toward the tip (base stays still in the pot).
  - Rotated `sdEllipse` leaves with `sdfLight` shading and midribs clipped to `leafD <= 0` (never leak outside the leaf silhouette).
  - Crisp small flower accents at the top focal point; tapered polygon `sdPolygon` pot + `sdRoundBox` rim with horizontal texture lines (`y % 3`) drawn after the stems so stem bases sit inside the pot.

### C. `createVectorMarkRecipe(options?)` — SVG logo, icon, freeform shape, or typography
- `VectorMarkOptions` options:
  - `pathData?: string` — SVG path commands in roughly `-50..50` coordinate space. Supports holes via the `'evenodd'` fill rule.
  - `paint?: (ctx: CanvasRenderingContext2D, scale: number) => void` — draw anything with Canvas2D (text, strokes, combined paths). The context is already `translate`d to the composition center; `scale` is the unit multiplier. For text, set `ctx.fillStyle = '#ffffff'` (**alpha is read, not the source RGB color!**) and size fonts relative to `scale`.
  - `cacheKey?: string` — must change when `paint` content changes (e.g. letters/text change) so the alpha mask cache refreshes.
  - `ramp?: readonly ReadonlyRGB[]` — dark → light material ramp (default 4-stop warm gold).
  - `ditherContour?: boolean` — default `false` (crisp 0.5 alpha contour).
  - `revealSeconds?: number` — duration of bottom-to-top Bayer reveal (default `0.9` seconds; immediately `100%` in `staticMode`).
- Example for typography or a custom path (this `D` example has been visually verified in Chromium):

```ts
const drawLetter = useMemo(() => createVectorMarkRecipe({
  cacheKey: 'letter-D-v1',
  ramp: [hexToRgb('#263238'), hexToRgb('#546e7a'), hexToRgb('#b0bec5'), hexToRgb('#eceff1')],
  paint: (ctx, scale) => {
    ctx.font = `900 ${Math.round(scale * 110)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('D', 0, 0);
  },
}), []);
```
- To draw a non-default `Path2D`, just pass `pathData` (created lazily on the client, SSR-safe). For SVG from a file, extract its `d` attribute into a `pathData` string (or render a same-origin/data-URL `<svg>` into an Image and draw it in `paint` — note `getImageData` will fail from a tainted canvas if you draw a cross-origin URL without CORS).

### D. `createSkylineStripRecipe(getPhase?, options?)` — city / landscape strip (heightfields + reflection + dissolve)
- `getPhase`: `'day' | 'dusk' | 'night'`. Sun position (`sunX`, `sunY`), star intensity (`stars`), and all ramps `lerpPalette` together because they are numbers and RGB arrays.
- `options.topDissolveFraction` — default `0.17` (`topDissolveField`, straight horizontal with no waves). Set `null` to disable top dissolve.
- `options.protectCenterColHalfPx` — optional half-width of the reading column in CSS px (e.g. `328`) to open a vertical Bayer clear zone in the center so text stays legible. Uses actual `frame.cssWidth` (already computed by this recipe).
- Demonstrates: caching a city heightfield profile (`FAR_BLOCKS`/`NEAR_BLOCKS`) recomputed only when `W`/`hy` changes, deterministic `hash2` windows (spaced `y < hy - 3` from the waterline so they do not form overly bright rows along the shoreline reflection), `paintReflection` on the water, and Bayer top dissolve.

---

## Engine parameter customization guide

| Parameter / API | Default | How to tune it and its gotchas |
| --- | --- | --- |
| `pixelSize` (`PIX`) | `4` | In `DitherSurface`, `pix = max(1, round(pixelSize))` and `W = ceil(cssWidth/pix)`, `H = ceil(cssHeight/pix)`. Smaller = more detail & heavier; larger = chunkier. On manual compositions of old source (offscreen `W×H` drawn to a `W*pix` backing), keep one consistent pattern — never mix double backing sizes without `imageSmoothingEnabled = false`. |
| `background` (`BG_RGB`) | `null` (transparent) | `null` produces pure 0/255 alpha over any UI. `RGB` produces an opaque background; it **must match exactly** the `html/body` color (use `hexToRgb` on the same `--bg` value). |
| `fps` | `30` | `DitherSurface` computes `minDelta = max(0, 1000/fps - 1)`. The `1ms` subtraction is intentional so on a 60Hz monitor (`16.67ms` per vsync) `fps=30` draws every 2 frames (`33.33ms >= 32.33ms`) instead of falling into a 3-frame pattern (`25fps`). |
| `animate` | `true` | Set `false` for static illustrations (icons, logos, still art): redraws only on mount, resize, `redrawKey` change, or `handle.redraw()`. `frame.time` does not advance and `frame.dt = 0`. |
| `respectReducedMotion` | `true` | Reads `prefers-reduced-motion: reduce` **live** via a `matchMedia` listener (better than old sources that only read on effect mount). When active: the rAF loop stops completely, the frame draws once with `staticMode=true, dt=0`, and interaction/`redrawKey` still draws one fresh static frame. |
| `pauseOffscreen` | `true` | `IntersectionObserver` stops `requestAnimationFrame` completely when the host leaves the viewport and restarts it on entry. For `.is-fixed` backgrounds set `false` since they are always visible. `simTime` only increases by `dt` so animation never jumps when becoming visible again. |
| `getLayer(key)` pool | Main `target` layer + string-key pool | All pooled layers are cleared **once at the start of the frame**. Calling `getLayer('hero')` twice in one frame returns the same layer (the second draw stacks on the first). Use different keys for different planes. Layers resize automatically only when `W`/`H` changes. |
| `computeSideFade(cssWidthPx, colHalfPx, pixelSize)` | `colHalfPx` from host layout (`(protected content width / 2) + inner margin`), `fadeW` clamped `8..18` logical px | Produces `colHalfW = colHalfPx / pix` and `fadeW = min(18, max(8, (max(0, cssWidthPx/2 - colHalfPx) * 0.34) / pix))`. Choose `colHalfPx` as half your protected content width plus a small inner safety margin. Ensure `cssWidth / 2 > colHalfPx` so a visible outer art margin remains outside the protected zone. |
| `topDissolveFraction` | `0.17` | `topDissolveField(y, H, fraction)` is purely linear on the `y` axis. Adding `sin(x...)` to the field creates a wavy edge — avoid if you want a calm flat boundary near text. |
| Bayer `matrix` | `BM4` | Can be swapped to `makeBayer(2)` or `makeBayer(8)` on `sampleRamp`, `setDither`, `erase`, `applyKeepField`, and the `matrix` option in `drawLayer`. Pick **one** consistent Bayer size per scene so textures do not mix unevenly. |
| Color ramp length | 3–4 stops per material | `sampleRamp` is safe for 1 stop up to N stops. For `lerpRamp(a, b, t)` both ramps must have equal length. Keep luminance steps between stops distinct enough — contrast between planes is driven more by `L` placement and visible stop count. |

---

## Specialized shape recipes (short cookbook)

- **SVG logo / icon with a very specific shape:** use `createVectorMarkRecipe({ pathData })`. Do not try to re-guess complex SVG paths with circles and boxes. Let the browser rasterize `Path2D` onto the logical grid, threshold contour at `alpha >= 0.5`, then add neighbor bevel + `sampleRamp`.
- **Letters, monograms, numbers, or pixel labels:** `paint(ctx, scale)` with bold `ctx.font` + `fillText` (see the example in `createVectorMarkRecipe` above). Change `cacheKey` whenever the text changes so the mask cache rebuilds. For labels that change every frame, throttle/cache so `rasterizeAlphaMask` does not run every frame.
- **Gem crystal / faceted object (low-poly pixel):** build a list of triangles/polygons for facets with shared vertices. Each facet has its own flat normal `(nx, ny)` → `L_facet = clamp01(ambient + (1-ambient)*max(0, nx*lx + ny*ly))` → fill pixels inside `sdPolygon(facet) <= 0` with `sampleRamp(ramp, L_facet, x, y)`. Because each facet has flat lighting, contrast between facets is crisp, and Bayer smooths tonal transitions along facet boundaries without blur.
- **Small character or animal silhouette:** assemble capsules (`sdCapsule`) and ellipses (`sdEllipse`) for body/limbs, union them with `min(d1, d2)` on the SDF before testing `<= 0` so joints never have holes. Simplify the pose until its gestalt reads as a single 1-color shadow block first, then add a shadow ramp and one eye/collar accent.
- **Mountain / cliff / hill:** heightfield `top[x]` from the max of tent functions (`max(0, 1 - |x-peakX|/peakW) * peakH`). Crisp contour `y >= top[x]`; fill interior with `L` based on elevation and side facing the sun; bright/snow crest at `elev > threshold + small hash/sin`; finish with a thin `stampMistGlaze` at the base.
- **Glass reflection / glossy floor / water:** `paintReflection(scene, target, { waterlineY, tint, time, fallbackColor })`. Safe to call with `source === target` because the function only reads mirror rows `my = waterlineY - dy` that always sit **above** the waterline and writes rows `y = waterlineY + dy` **below** it. For a glossy floor under an inline object, reflect the object layer into a floor layer with low `alpha` (`drawLayer(reflectedLayer, { alpha: 0.35 })`) and simulate vertical blur with ripple offsets — never CSS `filter: blur`.

---
