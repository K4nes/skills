import {
  clamp01,
  columnKeepField,
  computeSideFade,
  hexToRgb,
  hash1,
  hash2,
  lerp,
  lerpPalette,
  linearField,
  paintReflection,
  rasterizeAlphaMask,
  sampleRamp,
  sdCapsule,
  sdCircle,
  sdEllipse,
  sdPolygon,
  sdRoundBox,
  sdfLight,
  topDissolveField,
  type ReadonlyRGB,
} from './ditherCore';
import type { DitherFrameContext } from './DitherSurface';

/*
 * Four subject families built with the exact same DitherLayer + DitherSurface pipeline:
 *   1. Geometric/sculptural artifact (SDF lighting + back/front occlusion + Bayer glow/shadow)
 *   2. Organic botanical still life (branch capsules + rotated leaves + clipped veins)
 *   3. Arbitrary vector mark / logo / text (Path2D alpha -> crisp contour + bevel + Bayer reveal)
 *   4. Skyline/water strip (heightfield layers + palette lerp + reflection + straight top dissolve)
 *
 * Factory pattern keeps mutable transition state and caches per component instance, SSR-safe.
 */

// ─────────────────────────────────────────────────────────────────────────────
// 1. Geometric artifact
// ─────────────────────────────────────────────────────────────────────────────

export type ArtifactMood = 'ember' | 'jade' | 'violet';

interface ArtifactPalette {
  body: ReadonlyRGB[];
  ring: ReadonlyRGB[];
  glow: ReadonlyRGB;
  shadow: ReadonlyRGB;
  glint: ReadonlyRGB;
}

const ARTIFACT_PALETTES: Record<ArtifactMood, ArtifactPalette> = {
  ember: {
    body: [hexToRgb('#2b1e2c'), hexToRgb('#7a3f3c'), hexToRgb('#d9824c'), hexToRgb('#ffd29a')],
    ring: [hexToRgb('#5c3934'), hexToRgb('#f2b879')],
    glow: hexToRgb('#e89b5a'),
    shadow: hexToRgb('#211824'),
    glint: hexToRgb('#fff3d6'),
  },
  jade: {
    body: [hexToRgb('#132b2c'), hexToRgb('#2d6b60'), hexToRgb('#78b99b'), hexToRgb('#d9f2d0')],
    ring: [hexToRgb('#244d49'), hexToRgb('#9ad6b5')],
    glow: hexToRgb('#6fbf9e'),
    shadow: hexToRgb('#102022'),
    glint: hexToRgb('#efffe9'),
  },
  violet: {
    body: [hexToRgb('#1d1a3d'), hexToRgb('#4b3f8c'), hexToRgb('#9677d4'), hexToRgb('#e4d6ff')],
    ring: [hexToRgb('#3a316e'), hexToRgb('#b7a0f0')],
    glow: hexToRgb('#8f74d8'),
    shadow: hexToRgb('#141229'),
    glint: hexToRgb('#f8f2ff'),
  },
};

export function createArtifactRecipe(getMood: () => ArtifactMood = () => 'ember') {
  let cur: ArtifactPalette = ARTIFACT_PALETTES[getMood()];

  return function drawArtifact(frame: DitherFrameContext): void {
    const { width: W, height: H, time, target, getLayer } = frame;
    const sp = frame.staticMode ? 1 : 0.08;
    cur = lerpPalette(cur, ARTIFACT_PALETTES[getMood()], sp);

    const cx = W * 0.5;
    const bob = frame.staticMode ? 0 : Math.sin(time * 1.4) * 1.4;
    const cy = H * 0.44 + bob;
    const R = Math.max(8, Math.min(W, H) * 0.19);
    const groundY = H * 0.8;

    // Soft contact shadow: Bayer stipple on its own layer, so transparent gaps never erase layers below.
    const shadow = getLayer('artifact-shadow');
    const srX = R * 1.35;
    const srY = Math.max(2, R * 0.2);
    for (let y = Math.floor(groundY - srY - 1); y <= Math.ceil(groundY + srY + 1); y++) {
      for (let x = Math.floor(cx - srX - 1); x <= Math.ceil(cx + srX + 1); x++) {
        const d = Math.hypot((x + 0.5 - cx) / srX, (y + 0.5 - groundY) / srY);
        const cov = clamp01(1 - d) * 0.8;
        shadow.setDither(x, y, cur.shadow, cov);
      }
    }

    // Atmospheric halo: exponential radial scalar field converted to ordered-dither stipple.
    const halo = getLayer('artifact-halo');
    const haloR = R * 2.1;
    for (let y = Math.floor(cy - haloR); y <= Math.ceil(cy + haloR); y++) {
      for (let x = Math.floor(cx - haloR); x <= Math.ceil(cx + haloR); x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d > haloR) continue;
        const cov = Math.exp(-d / (R * 0.62)) * 0.42;
        halo.setDither(x, y, cur.glow, cov);
      }
    }

    // Split tilted ring into back and front planes for true occlusion around the sphere.
    const ringBack = getLayer('ring-back');
    const ringFront = getLayer('ring-front');
    const ringOuter = R * 1.7;
    const ringFlat = R * 0.38;
    const tilt = -0.2;
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    for (let y = Math.floor(cy - ringOuter); y <= Math.ceil(cy + ringOuter); y++) {
      for (let x = Math.floor(cx - ringOuter); x <= Math.ceil(cx + ringOuter); x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const ux = (dx * cosT + dy * sinT) / ringOuter;
        const uy = (-dx * sinT + dy * cosT) / ringFlat;
        const band = Math.abs(Math.hypot(ux, uy) - 1) * ringFlat;
        if (band > 1.05) continue;
        const light = clamp01(0.55 - uy * 0.35);
        const col = sampleRamp(cur.ring, light, x, y);
        if (uy < 0) ringBack.set(x, y, col);
        else ringFront.set(x, y, col);
      }
    }

    // Crisp spherical body; Bayer is used INSIDE the contour for shading, not on the outer edge.
    const body = getLayer('artifact-body');
    const sphereSdf = (px: number, py: number) => sdCircle(px, py, cx, cy, R);
    for (let y = Math.floor(cy - R - 1); y <= Math.ceil(cy + R + 1); y++) {
      for (let x = Math.floor(cx - R - 1); x <= Math.ceil(cx + R + 1); x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const d = sphereSdf(px, py);
        if (d > 0) continue;
        let light = sdfLight(sphereSdf, px, py, -0.62, -0.78, 0.16);
        light += (hash2(x, y) - 0.5) * 0.04;
        if (d > -1.8 && light > 0.62) light = Math.min(1, light + 0.25);
        body.set(x, y, sampleRamp(cur.body, light, x, y));
        if (sdCircle(px, py, cx - R * 0.34, cy - R * 0.36, Math.max(1.2, R * 0.085)) <= 0) {
          body.set(x, y, cur.glint);
        }
      }
    }

    target.drawLayer(shadow);
    target.drawLayer(halo);
    target.drawLayer(ringBack);
    target.drawLayer(body);
    target.drawLayer(ringFront);
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Organic botanical still life
// ─────────────────────────────────────────────────────────────────────────────

export type BotanicalMood = 'terracotta' | 'celadon' | 'nocturne';

interface BotanicalPalette {
  pot: ReadonlyRGB[];
  leaf: ReadonlyRGB[];
  stem: ReadonlyRGB;
  vein: ReadonlyRGB;
  bloom: ReadonlyRGB;
}

const BOTANICAL_PALETTES: Record<BotanicalMood, BotanicalPalette> = {
  terracotta: {
    pot: [hexToRgb('#4c2b28'), hexToRgb('#9c5842'), hexToRgb('#d88b63'), hexToRgb('#f0b78a')],
    leaf: [hexToRgb('#1d3529'), hexToRgb('#3f6d45'), hexToRgb('#84a95c'), hexToRgb('#c7d992')],
    stem: hexToRgb('#395537'),
    vein: hexToRgb('#a9c47c'),
    bloom: hexToRgb('#f3c9a8'),
  },
  celadon: {
    pot: [hexToRgb('#2b4145'), hexToRgb('#5f8282'), hexToRgb('#9dbab0'), hexToRgb('#d5e6da')],
    leaf: [hexToRgb('#1b302b'), hexToRgb('#3d5e50'), hexToRgb('#74997a'), hexToRgb('#b8d2ad')],
    stem: hexToRgb('#355246'),
    vein: hexToRgb('#9ec29f'),
    bloom: hexToRgb('#e6efe0'),
  },
  nocturne: {
    pot: [hexToRgb('#171b30'), hexToRgb('#2e3759'), hexToRgb('#56658e'), hexToRgb('#8fa2cc')],
    leaf: [hexToRgb('#0e202b'), hexToRgb('#1d3f52'), hexToRgb('#3e6f82'), hexToRgb('#7aa8b5')],
    stem: hexToRgb('#234656'),
    vein: hexToRgb('#6597a8'),
    bloom: hexToRgb('#f7d894'),
  },
};

export function createBotanicalRecipe(
  getMood: () => BotanicalMood = () => 'terracotta',
) {
  let cur: BotanicalPalette = BOTANICAL_PALETTES[getMood()];

  return function drawBotanical(frame: DitherFrameContext): void {
    const { width: W, height: H, time, target, getLayer } = frame;
    const sp = frame.staticMode ? 1 : 0.08;
    cur = lerpPalette(cur, BOTANICAL_PALETTES[getMood()], sp);

    const S = Math.min(W, H);
    const cx = W * 0.5;
    const baseY = H * 0.84;
    const potW = S * 0.32;
    const potH = potW * 0.78;
    const rimY = baseY - potH;

    const plant = getLayer('botanical-plant');
    const sway = frame.staticMode ? 0 : Math.sin(time * 0.85);

    const segments: readonly (readonly [number, number, number, number])[] = [
      [cx, rimY + 2, cx - S * 0.02 + sway * S * 0.01, H * 0.52],
      [cx - S * 0.02 + sway * S * 0.01, H * 0.52, cx + S * 0.03 + sway * S * 0.03, H * 0.34],
      [cx - S * 0.015, H * 0.59, cx - S * 0.18 + sway * S * 0.022, H * 0.45],
      [cx - S * 0.01, H * 0.55, cx + S * 0.19 + sway * S * 0.02, H * 0.49],
    ];
    const stemRadius = Math.max(0.65, S * 0.0065);
    for (const [ax, ay, bx, by] of segments) {
      const pad = stemRadius + 2;
      for (let y = Math.floor(Math.min(ay, by) - pad); y <= Math.ceil(Math.max(ay, by) + pad); y++) {
        for (let x = Math.floor(Math.min(ax, bx) - pad); x <= Math.ceil(Math.max(ax, bx) + pad); x++) {
          const d = sdCapsule(x + 0.5, y + 0.5, ax, ay, bx, by, stemRadius);
          if (d <= 0) plant.set(x, y, d < -stemRadius * 0.4 ? cur.vein : cur.stem);
        }
      }
    }

    // Leaves: crisp ellipse contour; vein is clipped to (leafD <= 0) so it never spills outside.
    const leaves: readonly (readonly [number, number, number, number, number])[] = [
      [cx - S * 0.08, H * 0.55, S * 0.065, S * 0.027, -2.55],
      [cx + S * 0.09, H * 0.51, S * 0.07, S * 0.028, -0.55],
      [cx - S * 0.15, H * 0.47, S * 0.075, S * 0.03, -2.7],
      [cx - S * 0.06, H * 0.44, S * 0.062, S * 0.026, -2.25],
      [cx + S * 0.15, H * 0.49, S * 0.072, S * 0.029, -0.42],
      [cx + S * 0.1, H * 0.41, S * 0.06, S * 0.025, -0.9],
      [cx + S * 0.03, H * 0.35, S * 0.06, S * 0.025, -1.35],
    ];
    leaves.forEach(([lx, ly, rx, ry, angle], idx) => {
      const ox = frame.staticMode ? 0 : sway * (idx % 2 === 0 ? 1 : -1) * 1.2;
      const x0 = lx + ox;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const pad = Math.max(rx, ry) + 1;
      for (let y = Math.floor(ly - pad); y <= Math.ceil(ly + pad); y++) {
        for (let x = Math.floor(x0 - pad); x <= Math.ceil(x0 + pad); x++) {
          const px = x + 0.5;
          const py = y + 0.5;
          const d = sdEllipse(px, py, x0, ly, rx, ry, angle);
          if (d > 0) continue;
          const leafSdf = (qx: number, qy: number) => sdEllipse(qx, qy, x0, ly, rx, ry, angle);
          const light = clamp01(sdfLight(leafSdf, px, py, -0.7, -0.7, 0.2) * 0.85 + 0.08);
          let col = sampleRamp(cur.leaf, light, x, y);
          // Local axis coordinate along the leaf for a midrib vein from base to tip.
          const along = (px - x0) * cos + (py - ly) * sin;
          const across = -(px - x0) * sin + (py - ly) * cos;
          if (Math.abs(along) < rx * 0.78 && Math.abs(across) < 0.55) col = cur.vein;
          plant.set(x, y, col);
        }
      }
    });

    // Small blossom accents at stem tips.
    const blooms: readonly (readonly [number, number])[] = [
      [cx + S * 0.03 + sway * S * 0.03, H * 0.33],
      [cx - S * 0.185 + sway * S * 0.022, H * 0.44],
      [cx + S * 0.195 + sway * S * 0.02, H * 0.48],
    ];
    for (const [bx, by] of blooms) {
      const br = Math.max(1.4, S * 0.015);
      for (let y = Math.floor(by - br - 1); y <= Math.ceil(by + br + 1); y++) {
        for (let x = Math.floor(bx - br - 1); x <= Math.ceil(bx + br + 1); x++) {
          if (sdCircle(x + 0.5, y + 0.5, bx, by, br) <= 0) plant.set(x, y, cur.bloom);
        }
      }
    }

    // Tapered pot + rim drawn over stem bases so stems sit inside the vessel.
    const pot = getLayer('botanical-pot');
    const potPts: readonly (readonly [number, number])[] = [
      [cx - potW * 0.48, rimY],
      [cx + potW * 0.48, rimY],
      [cx + potW * 0.34, baseY],
      [cx - potW * 0.34, baseY],
    ];
    const potSdf = (px: number, py: number) => sdPolygon(px, py, potPts);
    for (let y = Math.floor(rimY - 1); y <= Math.ceil(baseY + 1); y++) {
      for (let x = Math.floor(cx - potW); x <= Math.ceil(cx + potW); x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const d = potSdf(px, py);
        if (d > 0) continue;
        const ridge = y % 3 === 0 ? -0.07 : 0;
        const light = clamp01(sdfLight(potSdf, px, py, -0.85, -0.25, 0.2) + ridge);
        pot.set(x, y, sampleRamp(cur.pot, light, x, y));
      }
    }
    const rimHalfH = Math.max(1.5, potH * 0.09);
    for (let y = Math.floor(rimY - rimHalfH - 1); y <= Math.ceil(rimY + rimHalfH + 1); y++) {
      for (let x = Math.floor(cx - potW * 0.6); x <= Math.ceil(cx + potW * 0.6); x++) {
        const d = sdRoundBox(x + 0.5, y + 0.5, cx, rimY, potW * 0.54, rimHalfH, 0.7);
        if (d <= 0) pot.set(x, y, sampleRamp(cur.pot, x < cx ? 0.78 : 0.42, x, y));
      }
    }

    target.drawLayer(plant);
    target.drawLayer(pot);
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Arbitrary vector mark / SVG Path2D / typography
// ─────────────────────────────────────────────────────────────────────────────

export interface VectorMarkOptions {
  /** SVG path commands in a roughly -50..50 coordinate box. Compound subpaths support evenodd holes. */
  pathData?: string;
  /** Custom Canvas2D painter in logical pixels (translate already centered; scale = unit factor). */
  paint?: (ctx: CanvasRenderingContext2D, scale: number) => void;
  /** Change when custom paint content changes (for example text string). */
  cacheKey?: string;
  /** Interior material ramp, dark to light. */
  ramp?: readonly ReadonlyRGB[];
  /** Default false: threshold alpha at 0.5 for a crisp contour. True dithers contour anti-aliasing too. */
  ditherContour?: boolean;
  /** Reveal duration in seconds; reduced/static mode renders at full reveal immediately. */
  revealSeconds?: number;
}

const DEFAULT_MARK_PATH =
  'M 0 -50 L 14 -14 L 50 0 L 14 14 L 0 50 L -14 14 L -50 0 L -14 -14 Z';
const DEFAULT_MARK_RAMP: readonly ReadonlyRGB[] = [
  hexToRgb('#3b2d24'),
  hexToRgb('#8f6b3e'),
  hexToRgb('#d8ad62'),
  hexToRgb('#f8e3a6'),
];

export function createVectorMarkRecipe(options: VectorMarkOptions = {}) {
  const ramp = options.ramp ?? DEFAULT_MARK_RAMP;
  const revealSeconds = options.revealSeconds ?? 0.9;
  let cachedPath: Path2D | null = null;
  let maskKey = '';
  let alpha: Uint8ClampedArray | null = null;

  return function drawVectorMark(frame: DitherFrameContext): void {
    const { width: W, height: H, time, target, getLayer } = frame;
    const key = `${W}x${H}:${options.cacheKey ?? options.pathData ?? 'default'}`;

    if (!alpha || maskKey !== key) {
      const scale = (Math.min(W, H) * 0.64) / 100;
      alpha = rasterizeAlphaMask(W, H, (ctx) => {
        ctx.save();
        ctx.translate(W * 0.5, H * 0.47);
        if (options.paint) {
          options.paint(ctx, scale);
        } else {
          if (!cachedPath) cachedPath = new Path2D(options.pathData ?? DEFAULT_MARK_PATH);
          ctx.scale(scale, scale);
          ctx.fillStyle = '#ffffff';
          ctx.fill(cachedPath, 'evenodd');
        }
        ctx.restore();
      });
      maskKey = key;
    }

    // Ground shadow gives an otherwise flat vector mark a physical anchor.
    const shadow = getLayer('mark-shadow');
    const groundY = H * 0.85;
    for (let y = Math.floor(groundY - 4); y <= Math.ceil(groundY + 4); y++) {
      for (let x = Math.floor(W * 0.2); x <= Math.ceil(W * 0.8); x++) {
        const d = Math.hypot((x - W * 0.5) / (W * 0.24), (y - groundY) / 3);
        shadow.setDither(x, y, ramp[0], clamp01(1 - d) * 0.65);
      }
    }

    const mark = getLayer('mark');
    const sampleAlpha = (x: number, y: number) =>
      alpha![Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x))] / 255;

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const a = alpha[i] / 255;
        const inside = options.ditherContour ? sampleAlpha(x, y) > 0.001 : a >= 0.5;
        if (!inside) continue;
        if (options.ditherContour && a < 0.5) {
          // Optional edge stipple for large shapes, still compared against Bayer.
          mark.setDither(x, y, sampleRamp(ramp, 0.5, x, y), a);
          continue;
        }
        // Bevel from local alpha differences: upper-left inner boundary catches light.
        const bevel =
          (1 - sampleAlpha(x, y - 2)) * 0.55 +
          (1 - sampleAlpha(x - 2, y)) * 0.55 -
          (1 - sampleAlpha(x, y + 2)) * 0.32 -
          (1 - sampleAlpha(x + 2, y)) * 0.32;
        const base = 0.42 + (1 - x / W) * 0.18 + (1 - y / H) * 0.2;
        mark.set(x, y, sampleRamp(ramp, clamp01(base + bevel), x, y));
      }
    }

    // Ordered Bayer reveal resolves the mark without blurring or opacity fading.
    const reveal = frame.staticMode ? 1 : clamp01(time / Math.max(0.05, revealSeconds));
    if (reveal < 1) {
      const frontY = lerp(H + 2, -12, reveal);
      mark.applyKeepField((_, y) => linearField(y, frontY, frontY + 10));
    }

    target.drawLayer(shadow);
    target.drawLayer(mark);
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. City / landscape strip — heightfields, water reflection, Bayer top dissolve
// ─────────────────────────────────────────────────────────────────────────────

export type SkylinePhase = 'day' | 'dusk' | 'night';

interface StripPalette {
  sunX: number;
  sunY: number;
  stars: number;
  sky: ReadonlyRGB[];
  far: ReadonlyRGB[];
  near: ReadonlyRGB[];
  sun: ReadonlyRGB;
  window: ReadonlyRGB;
  water: ReadonlyRGB;
}

const STRIP_PALETTES: Record<SkylinePhase, StripPalette> = {
  day: {
    sunX: 0.24,
    sunY: 0.24,
    stars: 0,
    sky: [hexToRgb('#529ed8'), hexToRgb('#76bce8'), hexToRgb('#a7d9ef'), hexToRgb('#dff2f4')],
    far: [hexToRgb('#7aa2b5'), hexToRgb('#a4c2cc')],
    near: [hexToRgb('#355363'), hexToRgb('#5e7f8c')],
    sun: hexToRgb('#fff8de'),
    window: hexToRgb('#cfe8ee'),
    water: hexToRgb('#4e9bc8'),
  },
  dusk: {
    sunX: 0.74,
    sunY: 0.42,
    stars: 0.15,
    sky: [hexToRgb('#3b2c62'), hexToRgb('#8e3f68'), hexToRgb('#d86652'), hexToRgb('#f6b66c')],
    far: [hexToRgb('#633c58'), hexToRgb('#96596c')],
    near: [hexToRgb('#2b1e38'), hexToRgb('#523149')],
    sun: hexToRgb('#ffe29c'),
    window: hexToRgb('#ffcc78'),
    water: hexToRgb('#8b465e'),
  },
  night: {
    sunX: 0.78,
    sunY: 0.22,
    stars: 1,
    sky: [hexToRgb('#0b1230'), hexToRgb('#182549'), hexToRgb('#2d4370'), hexToRgb('#566f9b')],
    far: [hexToRgb('#1b2b47'), hexToRgb('#2f4668')],
    near: [hexToRgb('#0d1729'), hexToRgb('#1e2f49')],
    sun: hexToRgb('#eef4ff'),
    window: hexToRgb('#ffd67a'),
    water: hexToRgb('#132c4a'),
  },
};

const FAR_BLOCKS = Array.from({ length: 42 }, (_, i) => ({
  u0: i / 42,
  u1: (i + 0.92) / 42,
  h: 0.09 + hash1(i * 4.17 + 2.3) * 0.15,
}));

const NEAR_BLOCKS = Array.from({ length: 23 }, (_, i) => ({
  u0: i / 23,
  u1: (i + 0.86) / 23,
  h: 0.1 + hash1(i * 7.91 + 1.1) * 0.23,
}));

export function createSkylineStripRecipe(
  getPhase: () => SkylinePhase = () => 'dusk',
  options: {
    /** CSS px half-width of protected center reading column; omit for no center cutout. */
    protectCenterColHalfPx?: number;
    /** Keep the mobile/inline top dissolve straight (default true, fraction 0.17). */
    topDissolveFraction?: number | null;
  } = {},
) {
  let cur: StripPalette = STRIP_PALETTES[getPhase()];
  let cachedW = -1;
  let farTop = new Float32Array(0);
  let nearTop = new Float32Array(0);
  let hy = 0;

  return function drawSkylineStrip(frame: DitherFrameContext): void {
    const { width: W, height: H, time, target, getLayer } = frame;
    const sp = frame.staticMode ? 1 : 0.08;
    cur = lerpPalette(cur, STRIP_PALETTES[getPhase()], sp);

    const nextHy = Math.round(H * 0.68);
    if (W !== cachedW || nextHy !== hy) {
      cachedW = W;
      hy = nextHy;
      farTop = new Float32Array(W).fill(hy);
      nearTop = new Float32Array(W).fill(hy);
      for (let x = 0; x < W; x++) {
        const u = x / W;
        for (const b of FAR_BLOCKS) {
          if (u >= b.u0 && u < b.u1) farTop[x] = Math.min(farTop[x], hy - b.h * hy);
        }
        for (const b of NEAR_BLOCKS) {
          if (u >= b.u0 && u < b.u1) {
            // Subtle rooftop setback on inner 60% of each block.
            const local = (u - b.u0) / (b.u1 - b.u0);
            const setback = local > 0.2 && local < 0.8 ? 1.12 : 0.88;
            nearTop[x] = Math.min(nearTop[x], hy - b.h * hy * setback);
          }
        }
      }
    }

    // Plane 1: sky + glow + sun/moon + stars. Star occlusion comes free from layer order.
    const sky = getLayer('strip-sky');
    const sunPx = cur.sunX * W;
    const sunPy = cur.sunY * H;
    const sunR = Math.max(4, Math.min(9, H * 0.045));
    for (let y = 0; y <= hy && y < H; y++) {
      const v = y / Math.max(1, hy);
      for (let x = 0; x < W; x++) {
        const d = Math.hypot(x - sunPx, y - sunPy);
        const glow = Math.exp(-d / (sunR * 3)) * 0.4;
        sky.set(x, y, sampleRamp(cur.sky, clamp01(Math.pow(v, 1.2) * 0.84 + glow), x, y));
        if (d < sunR) sky.set(x, y, cur.sun);
      }
    }
    if (cur.stars > 0.02) {
      for (let i = 0; i < 70; i++) {
        const sx = Math.floor(hash1(i * 3.1 + 1.7) * W);
        const sy = Math.floor((0.03 + hash1(i * 7.3 + 4.2) * 0.48) * hy);
        const tw = 0.5 + 0.5 * Math.sin(time * 1.4 + i * 1.7);
        if (tw * cur.stars > 0.48 && sy < farTop[sx] && sy < nearTop[sx]) {
          sky.set(sx, sy, cur.sun);
        }
      }
    }

    // Plane 2: distant city heightfield in a compressed contrast band (atmospheric perspective).
    const far = getLayer('strip-far');
    for (let x = 0; x < W; x++) {
      const top = Math.round(farTop[x]);
      for (let y = Math.max(0, top); y < hy; y++) {
        const depthL = 0.2 + clamp01((y - top) / 14) * 0.55;
        let col = sampleRamp(cur.far, depthL, x, y);
        if (y < hy - 3 && x % 3 === 1 && y % 3 === 1 && hash2(x >> 1, y >> 1) > 0.86) {
          col = sampleRamp(cur.near, 0.65, x, y);
        }
        far.set(x, y, col);
      }
    }

    // Plane 3: foreground city silhouette with sparse deterministic lit windows.
    const near = getLayer('strip-near');
    for (let x = 0; x < W; x++) {
      const top = Math.round(nearTop[x]);
      for (let y = Math.max(0, top); y < hy; y++) {
        const light = 0.1 + clamp01((y - top) / 18) * 0.55 + (x < sunPx ? 0.08 : 0);
        near.set(x, y, sampleRamp(cur.near, light, x, y));
        if (y < hy - 3 && x % 4 === 1 && y % 4 === 2 && hash2(Math.floor(x / 4), Math.floor(y / 4)) > 0.52) {
          near.set(x, y, cur.window);
        }
      }
    }

    target.drawLayer(sky);
    target.drawLayer(far);
    target.drawLayer(near);

    // Reflection reads only rows strictly above hy and writes below hy: self-reflection is safe.
    paintReflection(target, target, {
      waterlineY: hy,
      tint: cur.water,
      time,
      fallbackColor: cur.sky[0],
    });

    // Optional wide-page center cutout (pure vertical Bayer dissolve, no wave).
    if (options.protectCenterColHalfPx !== undefined) {
      const { colHalfW, fadeW } = computeSideFade(
        frame.cssWidth,
        options.protectCenterColHalfPx,
        frame.pixelSize,
      );
      target.applyKeepField((x) => columnKeepField(x, W, colHalfW, fadeW));
    }

    // Inline bottom-strip dissolve: straight horizontal field (fraction 0.17, zero wave).
    if (options.topDissolveFraction !== null) {
      const fraction = options.topDissolveFraction ?? 0.17;
      target.applyKeepField((_, y) => topDissolveField(y, H, fraction));
    }
  };
}
