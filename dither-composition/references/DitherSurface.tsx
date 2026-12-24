import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { DitherLayer, type ReadonlyRGB } from './ditherCore';

export interface DitherFrameContext {
  /** Measured host CSS width in pixels (exact value for side-dissolve margin math). */
  cssWidth: number;
  /** Measured host CSS height in pixels. */
  cssHeight: number;
  /** Logical grid width in pixels (approximately CSS width / pixelSize). */
  width: number;
  /** Logical grid height in pixels. */
  height: number;
  /** Target CSS pixels per logical pixel. */
  pixelSize: number;
  /** Accumulated active animation seconds; freezes while paused or in static/reduced mode. */
  time: number;
  /** Simulation step in seconds, clamped to [0, 0.1]; always 0 in static/reduced/first-resume frames. */
  dt: number;
  /** True when motion is reduced or animate=false: draw a single state-accurate frame without loops. */
  staticMode: boolean;
  reducedMotion: boolean;
  /** Primary output layer, cleared before each draw call. */
  target: DitherLayer;
  /** Reusable scratch/compositing layer by key; all pooled layers are cleared once per frame. */
  getLayer: (key: string) => DitherLayer;
}

export interface DitherSurfaceHandle {
  /** Immediately draws one frame (used by static/reduced-motion state changes). */
  redraw: () => void;
}

export interface DitherSurfaceProps {
  draw: (frame: DitherFrameContext) => void;
  /** Target CSS px per logical pixel. Default 4. */
  pixelSize?: number;
  /** Frame-rate cap. Default 30. */
  fps?: number;
  /** Set false for artwork that only redraws on resize, redrawKey, or imperative redraw(). */
  animate?: boolean;
  /** Default true: live-respects prefers-reduced-motion without a rAF loop. */
  respectReducedMotion?: boolean;
  /** Default true: stops the rAF loop completely while the host is outside the viewport. */
  pauseOffscreen?: boolean;
  /** Opaque fallback RGB for mask=0 pixels (must match page background), or null for alpha=0. */
  background?: ReadonlyRGB | null;
  /** Optional activation callback. Omit for non-interactive art (renders role="img" or decorative). */
  onActivate?: () => void;
  /** Accessible description. Required for role="img" artwork; dynamic phase text for interactive art. */
  ariaLabel?: string;
  /** Change to force a redraw when static/reduced and internal state lives outside React props. */
  redrawKey?: string | number;
  id?: string;
  className?: string;
  style?: CSSProperties;
}

export const DitherSurface = forwardRef<DitherSurfaceHandle, DitherSurfaceProps>(
  function DitherSurface(props, ref) {
    const {
      draw,
      pixelSize = 4,
      fps = 30,
      animate = true,
      respectReducedMotion = true,
      pauseOffscreen = true,
      background = null,
      onActivate,
      ariaLabel,
      redrawKey,
      id,
      className = '',
      style,
    } = props;

    const wrapRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const drawRef = useRef(draw);
    const bgRef = useRef<ReadonlyRGB | null>(background);
    const engineRef = useRef<{ redraw: (nowMs?: number) => void } | null>(null);

    drawRef.current = draw;
    bgRef.current = background;

    const bgKey = background ? `${background[0]},${background[1]},${background[2]}` : 'transparent';

    useImperativeHandle(
      ref,
      () => ({
        redraw: () => engineRef.current?.redraw(performance.now()),
      }),
      [],
    );

    useEffect(() => {
      const wrap = wrapRef.current;
      const cv = canvasRef.current;
      const ctx = cv?.getContext('2d');
      if (!wrap || !cv || !ctx) return;

      const pix = Math.max(1, Math.round(pixelSize));
      const minDelta = Math.max(0, 1000 / Math.max(1, fps) - 1);
      const pool = new Map<string, DitherLayer>();
      const main = new DitherLayer(1, 1);
      let imgData: ImageData;
      let cssW = 1;
      let cssH = 1;

      const getLayer = (key: string): DitherLayer => {
        let layer = pool.get(key);
        if (!layer) {
          layer = new DitherLayer(main.width, main.height);
          pool.set(key, layer);
        }
        return layer;
      };

      const sizeLayers = (): boolean => {
        const r = wrap.getBoundingClientRect();
        const cw = Math.max(1, Math.round(r.width || window.innerWidth || 320));
        const ch = Math.max(1, Math.round(r.height || window.innerHeight || 180));
        cssW = cw;
        cssH = ch;
        const W = Math.max(1, Math.ceil(cw / pix));
        const H = Math.max(1, Math.ceil(ch / pix));
        const changed = cv.width !== W || cv.height !== H;
        if (!changed) return false;
        cv.width = W;
        cv.height = H;
        main.resize(W, H);
        pool.forEach((layer) => layer.resize(W, H));
        imgData = ctx.createImageData(W, H);
        ctx.imageSmoothingEnabled = false;
        return true;
      };

      sizeLayers();
      imgData = ctx.createImageData(main.width, main.height);

      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      let reduced = respectReducedMotion && mq.matches;
      let visible = true;
      let rafId = 0;
      let lastDraw = 0;
      let lastSimStamp = 0;
      let simTime = 0;

      const renderFrame = (nowMs: number, forceStatic = false) => {
        const isStatic = forceStatic || reduced || !animate;
        const nowSec = nowMs * 0.001;
        const dt =
          !isStatic && lastSimStamp > 0
            ? Math.min(0.1, Math.max(0, nowSec - lastSimStamp))
            : 0;
        lastSimStamp = isStatic ? 0 : nowSec;
        simTime += dt;

        main.clear();
        pool.forEach((layer) => layer.clear());
        drawRef.current({
          cssWidth: cssW,
          cssHeight: cssH,
          width: main.width,
          height: main.height,
          pixelSize: pix,
          time: simTime,
          dt,
          staticMode: isStatic,
          reducedMotion: reduced,
          target: main,
          getLayer,
        });

        main.toImageData(imgData, bgRef.current);
        ctx.putImageData(imgData, 0, 0);
      };

      const canAnimate = () => !reduced && animate && visible;

      const tick = (now: number) => {
        if (!canAnimate()) {
          rafId = 0;
          return;
        }
        if (now - lastDraw >= minDelta) {
          lastDraw = now;
          renderFrame(now);
        }
        rafId = requestAnimationFrame(tick);
      };

      const stopLoop = () => {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = 0;
        lastSimStamp = 0;
      };

      const startLoop = () => {
        if (rafId || !canAnimate()) return;
        lastDraw = 0;
        lastSimStamp = 0;
        rafId = requestAnimationFrame(tick);
      };

      const syncLoop = () => {
        if (canAnimate()) startLoop();
        else stopLoop();
      };

      renderFrame(performance.now(), true);
      startLoop();

      engineRef.current = {
        redraw: (nowMs = performance.now()) => renderFrame(nowMs),
      };

      const onResize = () => {
        if (sizeLayers()) renderFrame(performance.now(), true);
      };
      window.addEventListener('resize', onResize);
      const ro = 'ResizeObserver' in window ? new ResizeObserver(onResize) : null;
      ro?.observe(wrap);

      const io =
        pauseOffscreen && 'IntersectionObserver' in window
          ? new IntersectionObserver((entries) => {
              visible = entries[0]?.isIntersecting ?? true;
              syncLoop();
            })
          : null;
      io?.observe(wrap);

      const onMotionChange = () => {
        if (!respectReducedMotion) return;
        reduced = mq.matches;
        renderFrame(performance.now(), true);
        syncLoop();
      };
      mq.addEventListener('change', onMotionChange);

      return () => {
        stopLoop();
        engineRef.current = null;
        window.removeEventListener('resize', onResize);
        ro?.disconnect();
        io?.disconnect();
        mq.removeEventListener('change', onMotionChange);
        pool.clear();
      };
    }, [pixelSize, fps, animate, respectReducedMotion, pauseOffscreen]);

    useEffect(() => {
      engineRef.current?.redraw(performance.now());
    }, [redrawKey, bgKey]);

    const activate = onActivate;
    const interactive = Boolean(activate);
    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
      if (!activate) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activate();
      }
    };

    const classes = [
      'dither-surface',
      interactive ? 'is-interactive' : '',
      className,
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <div
        id={id}
        ref={wrapRef}
        className={classes}
        style={style}
        role={interactive ? 'button' : ariaLabel ? 'img' : undefined}
        tabIndex={interactive ? 0 : undefined}
        aria-label={interactive ? (ariaLabel ?? 'Interactive dither artwork') : ariaLabel}
        aria-hidden={!interactive && !ariaLabel ? true : undefined}
        onPointerDown={activate ? () => activate() : undefined}
        onKeyDown={interactive ? onKeyDown : undefined}
      >
        <canvas ref={canvasRef} aria-hidden="true" />
      </div>
    );
  },
);
