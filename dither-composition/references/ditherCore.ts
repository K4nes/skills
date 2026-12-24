// Pure, dependency-free ordered-dither composition primitives for any 2D subject.

export type RGB = [number, number, number];
export type ReadonlyRGB = readonly [number, number, number];

export const B4: readonly (readonly number[])[] = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/** Normalized Bayer matrix: threshold = (value + 0.5) / (size * size). */
export function makeBayer(size: number): number[][] {
  if (size < 1 || (size & (size - 1)) !== 0) {
    throw new Error('Bayer matrix size must be a power of two (2, 4, 8, ...).');
  }
  let m: number[][] = [[0]];
  for (let n = 1; n < size; n *= 2) {
    const next = Array.from({ length: n * 2 }, () => Array<number>(n * 2).fill(0));
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = m[y][x] * 4;
        next[y][x] = v;
        next[y][x + n] = v + 2;
        next[y + n][x] = v + 3;
        next[y + n][x + n] = v + 1;
      }
    }
    m = next;
  }
  const denom = size * size;
  return m.map((row) => row.map((v) => (v + 0.5) / denom));
}

export const BM4 = makeBayer(4);

/** Bitmask indexing keeps negative coordinates valid for power-of-two Bayer sizes. */
export function bayerAt(x: number, y: number, matrix: readonly (readonly number[])[] = BM4): number {
  const n = matrix.length;
  return matrix[y & (n - 1)][x & (n - 1)];
}

/** Single convention everywhere: visible iff coverage > threshold. */
export function bayerVisible(
  coverage: number,
  x: number,
  y: number,
  matrix: readonly (readonly number[])[] = BM4,
  originX = 0,
  originY = 0,
): boolean {
  return clamp01(coverage) > bayerAt(x - originX, y - originY, matrix);
}

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * clamp01(t);

export function lerpRgb(a: ReadonlyRGB, b: ReadonlyRGB, t: number): RGB {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

export function lerpRamp(
  a: readonly ReadonlyRGB[],
  b: readonly ReadonlyRGB[],
  t: number,
): RGB[] {
  if (a.length !== b.length) throw new Error('lerpRamp requires ramps of equal length.');
  return a.map((c, i) => lerpRgb(c, b[i], t));
}

/** Recursively interpolates numbers, RGB tuples, arrays, and plain palette objects (immutable). */
export function lerpPalette<T>(a: T, b: T, t: number): T {
  if (typeof a === 'number' && typeof b === 'number') return lerp(a, b, t) as T;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.map((v, i) => lerpPalette(v, b[i], t)) as T;
  }
  if (
    a !== null && b !== null &&
    typeof a === 'object' && typeof b === 'object' &&
    !Array.isArray(a) && !Array.isArray(b)
  ) {
    const ra = a as Record<string, unknown>;
    const rb = b as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(ra)) out[k] = lerpPalette(ra[k], rb[k], t);
    return out as T;
  }
  return (t >= 1 ? b : a) as T;
}

export function hexToRgb(hex: string): RGB {
  const raw = hex.trim().replace(/^#/, '');
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) throw new Error(`Invalid hex color: ${hex}`);
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Deterministic hashes: safe inside per-frame pixel loops (unlike Math.random). */
export const hash1 = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export const hash2 = (x: number, y: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7 + 74.7) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * Dithers fractional lightness between adjacent stops of a discrete color ramp.
 * Returns existing ramp entries (no per-pixel array allocation).
 */
export function sampleRamp(
  ramp: readonly ReadonlyRGB[],
  lightness: number,
  x: number,
  y: number,
  matrix: readonly (readonly number[])[] = BM4,
): ReadonlyRGB {
  if (ramp.length === 0) throw new Error('sampleRamp requires at least one color stop.');
  if (ramp.length === 1) return ramp[0];
  const maxI = ramp.length - 1;
  const s = clamp01(lightness) * maxI;
  const base = Math.min(maxI - 1, Math.floor(s));
  const frac = s - base;
  return frac > bayerAt(x, y, matrix) ? ramp[base + 1] : ramp[base];
}

/** Scalar coverage field: 0 before start, 1 after end (works for descending ranges too). */
export function linearField(value: number, start: number, end: number): number {
  const span = end - start;
  if (span === 0) return value >= end ? 1 : 0;
  return clamp01((value - start) / span);
}

/** 0 inside innerRadius, 1 outside outerRadius. Invert with 1 - radialField(...) to reveal a center. */
export function radialField(distance: number, innerRadius: number, outerRadius: number): number {
  return linearField(distance, innerRadius, outerRadius);
}

/** Straight horizontal reveal from the top edge (purely linear on y, no wave modulation). */
export function topDissolveField(y: number, logicalHeight: number, fraction = 0.17): number {
  return linearField(y, 0, logicalHeight * fraction);
}

/** Symmetric vertical Bayer side fade around a protected center zone (e.g. behind text or UI). */
export function computeSideFade(cssWidthPx: number, colHalfPx: number, pixelSize: number) {
  const pix = Math.max(1, pixelSize);
  const sideMarginPx = Math.max(0, cssWidthPx / 2 - colHalfPx);
  return {
    colHalfW: colHalfPx / pix,
    fadeW: Math.min(18, Math.max(8, (sideMarginPx * 0.34) / pix)),
  };
}

export function columnKeepField(x: number, logicalWidth: number, colHalfW: number, fadeW: number): number {
  const distFromCenter = Math.abs(x + 0.5 - logicalWidth / 2);
  return clamp01((distFromCenter - colHalfW) / fadeW);
}

// ── Signed-distance primitives (point coordinates are logical pixels) ──

export function sdCircle(px: number, py: number, cx: number, cy: number, r: number): number {
  return Math.hypot(px - cx, py - cy) - r;
}

export function sdBox(
  px: number,
  py: number,
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
): number {
  const qx = Math.abs(px - cx) - halfW;
  const qy = Math.abs(py - cy) - halfH;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0);
}

export function sdRoundBox(
  px: number,
  py: number,
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  radius: number,
): number {
  return sdBox(px, py, cx, cy, halfW - radius, halfH - radius) - radius;
}

export function sdCapsule(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  radius: number,
): number {
  const ex = bx - ax;
  const ey = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const denom = ex * ex + ey * ey || 1;
  const t = clamp01((wx * ex + wy * ey) / denom);
  return Math.hypot(wx - ex * t, wy - ey * t) - radius;
}

/** Approximate ellipse SDF (accurate sign and outward normal direction). */
export function sdEllipse(
  px: number,
  py: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rotationRad = 0,
): number {
  const dx = px - cx;
  const dy = py - cy;
  const cos = Math.cos(rotationRad);
  const sin = Math.sin(rotationRad);
  const lx = dx * cos + dy * sin;
  const ly = -dx * sin + dy * cos;
  return (Math.hypot(lx / Math.max(0.001, rx), ly / Math.max(0.001, ry)) - 1) * Math.min(rx, ry);
}

export function sdPolygon(px: number, py: number, points: readonly (readonly [number, number])[]): number {
  const n = points.length;
  if (n < 3) throw new Error('sdPolygon requires at least 3 points.');
  const [x0, y0] = points[0];
  let minDistSq = (px - x0) ** 2 + (py - y0) ** 2;
  let sign = 1;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    const ex = xj - xi;
    const ey = yj - yi;
    const wx = px - xi;
    const wy = py - yi;
    const t = clamp01((wx * ex + wy * ey) / (ex * ex + ey * ey || 1));
    const bx = wx - ex * t;
    const by = wy - ey * t;
    minDistSq = Math.min(minDistSq, bx * bx + by * by);
    const c1 = py >= yi;
    const c2 = py < yj;
    const c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) sign = -sign;
  }
  return sign * Math.sqrt(minDistSq);
}

/** Scalar Lambert-like shading from any SDF; lightX/lightY point TOWARD the light source. */
export function sdfLight(
  sdf: (x: number, y: number) => number,
  px: number,
  py: number,
  lightX: number,
  lightY: number,
  ambient = 0.2,
  eps = 0.75,
): number {
  const gx = sdf(px + eps, py) - sdf(px - eps, py);
  const gy = sdf(px, py + eps) - sdf(px, py - eps);
  const inv = 1 / (Math.hypot(gx, gy) || 1);
  const dot = (gx * inv) * lightX + (gy * inv) * lightY;
  return clamp01(ambient + (1 - ambient) * Math.max(0, dot));
}

/**
 * One compositing plane. `rgb` is valid only where `mask[i] === 1`.
 * clear() only resets mask, avoiding O(W*H*3) color fills on sparse layers.
 */
export class DitherLayer {
  width: number;
  height: number;
  rgb: Uint8ClampedArray;
  mask: Uint8Array;

  constructor(width: number, height: number) {
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    this.rgb = new Uint8ClampedArray(this.width * this.height * 3);
    this.mask = new Uint8Array(this.width * this.height);
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.rgb = new Uint8ClampedArray(w * h * 3);
    this.mask = new Uint8Array(w * h);
  }

  clear(): void {
    this.mask.fill(0);
  }

  fill(color: ReadonlyRGB): void {
    for (let i = 0; i < this.mask.length; i++) {
      const p = i * 3;
      this.rgb[p] = color[0];
      this.rgb[p + 1] = color[1];
      this.rgb[p + 2] = color[2];
      this.mask[i] = 1;
    }
  }

  setChannels(x: number, y: number, r: number, g: number, b: number): void {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi < 0 || xi >= this.width || yi < 0 || yi >= this.height) return;
    const i = yi * this.width + xi;
    const p = i * 3;
    this.rgb[p] = r;
    this.rgb[p + 1] = g;
    this.rgb[p + 2] = b;
    this.mask[i] = 1;
  }

  set(x: number, y: number, color: ReadonlyRGB): void {
    this.setChannels(x, y, color[0], color[1], color[2]);
  }

  /** Stamps sparse Bayer-distributed pixels over whatever this layer already holds. */
  setDither(
    x: number,
    y: number,
    color: ReadonlyRGB,
    coverage: number,
    matrix: readonly (readonly number[])[] = BM4,
  ): void {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (bayerVisible(coverage, xi, yi, matrix)) this.set(xi, yi, color);
  }

  erase(
    x: number,
    y: number,
    removeCoverage = 1,
    matrix: readonly (readonly number[])[] = BM4,
  ): void {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi < 0 || xi >= this.width || yi < 0 || yi >= this.height) return;
    if (bayerVisible(removeCoverage, xi, yi, matrix)) this.mask[yi * this.width + xi] = 0;
  }

  /** Applies a Bayer keep-field ONLY to this layer's pixels, leaving transparent gaps untouched. */
  applyKeepField(
    keep: (x: number, y: number) => number,
    matrix: readonly (readonly number[])[] = BM4,
  ): void {
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const i = y * this.width + x;
        if (!this.mask[i]) continue;
        if (!bayerVisible(keep(x, y), x, y, matrix)) this.mask[i] = 0;
      }
    }
  }

  /**
   * Composites a source layer over this layer. Bayer coverage is evaluated in source-local
   * coordinates so stipple textures travel with moving sprites/layers instead of swimming.
   */
  drawLayer(
    source: DitherLayer,
    options: {
      dx?: number;
      dy?: number;
      coverage?: (sourceX: number, sourceY: number) => number;
      alpha?: number;
      matrix?: readonly (readonly number[])[];
    } = {},
  ): void {
    const dx = Math.round(options.dx ?? 0);
    const dy = Math.round(options.dy ?? 0);
    const alpha = options.alpha ?? 1;
    const matrix = options.matrix ?? BM4;
    const covFn = options.coverage;
    for (let sy = 0; sy < source.height; sy++) {
      const ty = sy + dy;
      if (ty < 0 || ty >= this.height) continue;
      for (let sx = 0; sx < source.width; sx++) {
        const si = sy * source.width + sx;
        if (!source.mask[si]) continue;
        const cov = (covFn ? covFn(sx, sy) : 1) * alpha;
        if (!bayerVisible(cov, sx, sy, matrix)) continue;
        const tx = sx + dx;
        if (tx < 0 || tx >= this.width) continue;
        const di = ty * this.width + tx;
        const sp = si * 3;
        const dp = di * 3;
        this.rgb[dp] = source.rgb[sp];
        this.rgb[dp + 1] = source.rgb[sp + 1];
        this.rgb[dp + 2] = source.rgb[sp + 2];
        this.mask[di] = 1;
      }
    }
  }

  /** Writes final ImageData. background=null gives crisp 1-bit transparency (alpha 0 or 255). */
  toImageData(image: ImageData, background: ReadonlyRGB | null = null): void {
    if (image.width !== this.width || image.height !== this.height) {
      throw new Error('toImageData dimensions must match layer dimensions.');
    }
    const data = image.data;
    for (let i = 0; i < this.mask.length; i++) {
      const p = i * 4;
      if (this.mask[i]) {
        const q = i * 3;
        data[p] = this.rgb[q];
        data[p + 1] = this.rgb[q + 1];
        data[p + 2] = this.rgb[q + 2];
        data[p + 3] = 255;
      } else if (background) {
        data[p] = background[0];
        data[p + 1] = background[1];
        data[p + 2] = background[2];
        data[p + 3] = 255;
      } else {
        data[p] = 0;
        data[p + 1] = 0;
        data[p + 2] = 0;
        data[p + 3] = 0;
      }
    }
  }
}

/**
 * Rasterizes any Canvas2D drawing (Path2D, SVG path, text, strokes) into logical-resolution
 * alpha coverage (0..255). Expensive relative to pixel loops: cache by size + shape key.
 */
export function rasterizeAlphaMask(
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
): Uint8ClampedArray {
  const cv = document.createElement('canvas');
  cv.width = width;
  cv.height = height;
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable.');
  paint(ctx);
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const alpha = new Uint8ClampedArray(width * height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3];
  return alpha;
}

/** Band-limited Bayer mist/glaze overlay for fog, haze, vignette bands, or soft surface sheen. */
export function stampMistGlaze(
  layer: DitherLayer,
  yStart: number,
  bandHeight: number,
  strength: number,
  color: ReadonlyRGB,
): void {
  for (let y = Math.max(0, Math.floor(yStart)); y < Math.min(layer.height, yStart + bandHeight); y++) {
    const t = clamp01((y - yStart) / Math.max(1, bandHeight));
    const cov = (1 - t) * strength;
    for (let x = 0; x < layer.width; x++) layer.setDither(x, y, color, cov);
  }
}

/**
 * Reflects any scene layer into a plane below a waterline: mirrored sampling, row ripple,
 * environment tint, and wavelet darkening. Pass time=0 for a static (non-animated) ripple texture.
 */
export function paintReflection(
  source: DitherLayer,
  target: DitherLayer,
  options: {
    waterlineY: number;
    tint: ReadonlyRGB;
    time?: number;
    fallbackColor?: ReadonlyRGB;
    baseTint?: number;
    depthTint?: number;
    motionScale?: number;
  },
): void {
  const W = target.width;
  const H = target.height;
  const wl = Math.round(options.waterlineY);
  const t = (options.time ?? 0) * (options.motionScale ?? 1);
  const fallback = options.fallbackColor ?? options.tint;
  const baseTint = options.baseTint ?? 0.18;
  const depthTint = options.depthTint ?? 0.18;
  const waterH = Math.max(1, H - wl);
  const sw = source.width;

  for (let y = Math.max(0, wl + 1); y < H; y++) {
    const dy = y - wl;
    const depth = clamp01(dy / waterH);
    const my = Math.max(0, Math.min(source.height - 1, Math.round(wl - dy)));
    const rowPhase = hash1(dy * 7.31 + 1.9) * 6.283;
    const rowRate = 0.38 + hash1(dy * 13.7 + 4.1) * 0.34;
    const rowDrift = Math.sin(t * rowRate + rowPhase) * 0.55 + Math.sin(t * 0.29 - rowPhase * 1.37) * 0.45;
    const tintMix = baseTint + depth * depthTint;

    for (let x = 0; x < W; x++) {
      const localJitter =
        Math.sin(x * 0.11 + rowPhase + t * 0.46) * 0.5 +
        Math.cos(x * 0.23 - t * 0.33 + dy * 1.9) * 0.5;
      const ripple = (rowDrift * 0.65 + localJitter * 0.35) * (0.65 + depth * 1.65);
      const sx = Math.max(0, Math.min(sw - 1, Math.round(x + ripple)));
      const si = my * sw + sx;

      let r: number;
      let g: number;
      let b: number;
      if (si >= 0 && si < source.mask.length && source.mask[si]) {
        r = source.rgb[si * 3];
        g = source.rgb[si * 3 + 1];
        b = source.rgb[si * 3 + 2];
      } else {
        r = fallback[0];
        g = fallback[1];
        b = fallback[2];
      }

      r = r * (1 - tintMix) + options.tint[0] * tintMix;
      g = g * (1 - tintMix) + options.tint[1] * tintMix;
      b = b * (1 - tintMix) + options.tint[2] * tintMix;

      const wavelet =
        Math.sin(x * 0.14 + rowPhase * 1.7 + t * 0.52) *
        Math.cos(dy * 1.73 + t * 0.31 - x * 0.05);
      if (wavelet > 0.48) {
        r *= 0.8;
        g *= 0.8;
        b *= 0.84;
      }

      target.setChannels(x, y, r, g, b);
    }
  }
}
