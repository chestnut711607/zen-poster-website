// 海报画布：背景 + 文字层实时合成预览；编辑模式下可拖拽/四角缩放背景图。
// 移植自 Streamlit 版 image_editor/index.html，交互与参数（bg_transform）完全一致。
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Minus, Plus, Undo2, Redo2 } from "lucide-react";
import type { BackgroundWindow, Transform } from "@/api";

const CANVAS_W = 1080;
const CANVAS_H = 1920;
const FADE = 12; // 上下渐变遮罩高度（px）
const FIT_MARGIN = 24; // 100% 预览时海报与渐变区间的距离

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  initial: Transform;
  corner?: "nw" | "ne" | "sw" | "se";
  ratio: number;
  bounds: { x: number; y: number; w: number; h: number };
};

export type PosterCanvasProps = {
  backgroundWindow?: BackgroundWindow | null;
  bgUrl: string | null;
  overlayUrl: string | null;
  transform: Transform;
  editing: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onTransformChange: (t: Transform) => void;
  onTransformCommit: (t: Transform) => void;
  onTransformNudge: (t: Transform) => void;
  onGestureBegin: () => void;
  onGestureEnd: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onEditingChange: (editing: boolean) => void;
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export default function PosterCanvas({
  bgUrl,
  backgroundWindow,
  overlayUrl,
  transform,
  editing,
  canUndo,
  canRedo,
  onTransformChange,
  onTransformNudge,
  onGestureBegin,
  onGestureEnd,
  onUndo,
  onRedo,
}: PosterCanvasProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const overlayImgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const transformRef = useRef(transform);
  const editingRef = useRef(editing);
  useLayoutEffect(() => {
    transformRef.current = transform;
    editingRef.current = editing;
  }, [transform, editing]);
  const [bgSize, setBgSize] = useState({ width: 0, height: 0 });

  const [zoom, setZoom] = useState(100);
  const [scale, setScale] = useState(0.2); // 海报 css 像素 / 画布像素
  const [ready, setReady] = useState(0); // 图片加载计数，触发重绘

  // 加载图片
  useEffect(() => {
    let cancelled = false;
    if (!bgUrl) {
      bgImgRef.current = null;
      return;
    }
    loadImage(bgUrl).then((img) => {
      if (!cancelled) {
        bgImgRef.current = img;
        setBgSize({ width: img.naturalWidth, height: img.naturalHeight });
        setReady((n) => n + 1);
      }
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [bgUrl]);

  useEffect(() => {
    let cancelled = false;
    if (!overlayUrl) {
      overlayImgRef.current = null;
      return;
    }
    loadImage(overlayUrl).then((img) => {
      if (!cancelled) {
        overlayImgRef.current = img;
        setReady((n) => n + 1);
      }
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [overlayUrl]);

  // 视口尺寸变化 → 重算 fit 比例
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const compute = () => {
      const w = viewport.clientWidth;
      const h = viewport.clientHeight;
      const fit = Math.min((w - 48) / CANVAS_W, Math.max(160, h - 2 * FIT_MARGIN) / CANVAS_H);
      setScale(Math.max(0.08, fit) * (zoom / 100));
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(viewport);
    return () => ro.disconnect();
  }, [zoom]);

  const bounds = useCallback(() => {
    const img = bgImgRef.current;
    const t = transformRef.current;
    if (!img) return { x: 0, y: 0, w: 0, h: 0 };
    const ratio = Math.max(CANVAS_W / img.naturalWidth, CANVAS_H / img.naturalHeight) * t.scale;
    const w = img.naturalWidth * ratio;
    const h = img.naturalHeight * ratio;
    return { x: (CANVAS_W - w) / 2 + t.x, y: (CANVAS_H - h) / 2 + t.y, w, h };
  }, []);

  /** Cover the visible photo window; offsets remain relative to the full poster center. */
  const clampToCover = useCallback((t: Transform): Transform => {
    const img = bgImgRef.current;
    if (!img) return t;
    const window = backgroundWindow ?? { x: 0, y: 0, width: CANVAS_W, height: CANVAS_H, allow_shrink: false };
    const base = Math.max(CANVAS_W / img.naturalWidth, CANVAS_H / img.naturalHeight);
    const minimum = window.allow_shrink
      ? Math.max(window.width / img.naturalWidth, window.height / img.naturalHeight) / base : 1;
    const zoom = Math.max(minimum, Math.min(5, t.scale));
    const w = img.naturalWidth * base * zoom;
    const h = img.naturalHeight * base * zoom;
    const left = (CANVAS_W - w) / 2;
    const top = (CANVAS_H - h) / 2;
    return {
      scale: zoom,
      x: Math.max(window.x + window.width - w - left, Math.min(window.x - left, t.x)),
      y: Math.max(window.y + window.height - h - top, Math.min(window.y - top, t.y)),
    };
  }, [backgroundWindow]);

  // Normalize saved transforms when a different template/window or image is loaded.
  useEffect(() => {
    if (!bgImgRef.current) return;
    const next = clampToCover(transform);
    if (Math.abs(next.scale - transform.scale) > 1e-8 || Math.abs(next.x - transform.x) > 1e-8 || Math.abs(next.y - transform.y) > 1e-8) {
      onTransformChange(next);
    }
  }, [clampToCover, ready, transform, onTransformChange]);

  // 重绘画布
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    if (bgImgRef.current) {
      const b = bounds();
      ctx.drawImage(bgImgRef.current, b.x, b.y, b.w, b.h);
    }
    if (overlayImgRef.current) {
      ctx.drawImage(overlayImgRef.current, 0, 0, CANVAS_W, CANVAS_H);
    }
  }, [ready, transform, scale, bounds, bgUrl, overlayUrl]);

  // 缩放（保持指针下的点不动），移植自 zoomPreview；显示与状态均取整
  const zoomTo = useCallback((value: number, clientX?: number, clientY?: number) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const clamped = Math.round(Math.max(30, Math.min(200, value)));
    const rect = viewport.getBoundingClientRect();
    const cx = clientX ?? rect.left + viewport.clientWidth / 2;
    const cy = clientY ?? rect.top + viewport.clientHeight / 2;
    const before = (scale * 100) / zoom; // fit 部分
    setZoom(clamped);
    // 状态更新后浏览器再滚动画面的比例换算在 effect 后进行；此处按新旧比例直接修正滚动
    const fit = before * clamped;
    const oldS = (before * zoom) / 100;
    const newS = fit / 100;
    if (oldS > 0) {
      const k = newS / oldS;
      viewport.scrollLeft = (viewport.scrollLeft + (cx - rect.left)) * k - (cx - rect.left);
      viewport.scrollTop = (viewport.scrollTop + (cy - rect.top)) * k - (cy - rect.top);
    }
  }, [scale, zoom]);

  // Ctrl+滚轮 / 触控板捏合缩放预览；普通滚轮保持滚动
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    let gestureStart: number | null = null;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      if (gestureStart !== null) return;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? viewport.clientHeight : 1;
      zoomTo(zoom * Math.exp(-e.deltaY * unit * 0.01), e.clientX, e.clientY);
    };
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureStart = zoom;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      if (gestureStart !== null) zoomTo(gestureStart * (e as unknown as { scale: number }).scale, (e as unknown as MouseEvent).clientX, (e as unknown as MouseEvent).clientY);
    };
    const onGestureEnd = (e: Event) => {
      e.preventDefault();
      gestureStart = null;
    };
    viewport.addEventListener("wheel", onWheel, { passive: false });
    viewport.addEventListener("gesturestart", onGestureStart, { passive: false });
    viewport.addEventListener("gesturechange", onGestureChange, { passive: false });
    viewport.addEventListener("gestureend", onGestureEnd, { passive: false });
    return () => {
      viewport.removeEventListener("wheel", onWheel);
      viewport.removeEventListener("gesturestart", onGestureStart);
      viewport.removeEventListener("gesturechange", onGestureChange);
      viewport.removeEventListener("gestureend", onGestureEnd);
    };
  }, [zoom, zoomTo]);

  // 编辑模式下：方向键微调背景位置（2px/次，按住 Shift 为 10px/次）；
  // Cmd/Ctrl+Z 撤回，Cmd/Ctrl+Shift+Z 重做
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!editingRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable || target.closest('[role="tablist"]'))) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) onRedo();
        else onUndo();
        return;
      }
      const step = e.shiftKey ? 10 : 2;
      let dx = 0;
      let dy = 0;
      if (e.key === "ArrowUp") dy = -step;
      else if (e.key === "ArrowDown") dy = step;
      else if (e.key === "ArrowLeft") dx = -step;
      else if (e.key === "ArrowRight") dx = step;
      else return;
      e.preventDefault();
      const t = transformRef.current;
      onTransformNudge(clampToCover({ ...t, x: t.x + dx, y: t.y + dy }));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onTransformNudge, onUndo, onRedo, clampToCover]);

  // 拖拽 / 四角缩放背景（编辑模式）
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!editingRef.current) return;
    e.preventDefault();
    const corner = (e.target as HTMLElement).dataset.corner as DragState["corner"];
    onGestureBegin();
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      initial: { ...transformRef.current },
      corner,
      ratio: scale,
      bounds: bounds(),
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = (e.clientX - drag.startX) / drag.ratio;
    const dy = (e.clientY - drag.startY) / drag.ratio;
    if (drag.corner) {
      const sx = drag.corner.includes("e") ? 1 : -1;
      const sy = drag.corner.includes("s") ? 1 : -1;
      const { w, h } = drag.bounds;
      const change = ((sx * dx * w + sy * dy * h) / (w ** 2 + h ** 2)) * 2;
      // The template photo window determines the minimum scale.
      const next = Math.max(0.0001, Math.min(5, drag.initial.scale * (1 + change)));
      onTransformChange(clampToCover({ ...drag.initial, scale: next }));
    } else {
      onTransformChange(
        clampToCover({ ...drag.initial, x: drag.initial.x + dx, y: drag.initial.y + dy })
      );
    }
  };

  const onPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
      onGestureEnd();
    }
  };

  // 选框位置（裁到画布内），用于编辑模式的边框与把手
  const ratio = bgUrl && bgSize.width && bgSize.height
    ? Math.max(CANVAS_W / bgSize.width, CANVAS_H / bgSize.height) * transform.scale
    : 0;
  const b = {
    w: bgSize.width * ratio,
    h: bgSize.height * ratio,
    x: (CANVAS_W - bgSize.width * ratio) / 2 + transform.x,
    y: (CANVAS_H - bgSize.height * ratio) / 2 + transform.y,
  };
  const sel = {
    left: Math.max(0, b.x) * scale,
    top: Math.max(0, b.y) * scale,
    width: Math.max(20, (Math.min(CANVAS_W, b.x + b.w) - Math.max(0, b.x)) * scale),
    height: Math.max(20, (Math.min(CANVAS_H, b.y + b.h) - Math.max(0, b.y)) * scale),
  };

  const posterW = CANVAS_W * scale;
  const posterH = CANVAS_H * scale;
  const handleCls =
    "absolute w-4 h-4 bg-white border-2 border-[#74B7D9] rounded-sm p-0 touch-none";
  const handles = [
    { corner: "nw", style: { left: -2, top: -2 }, cursor: "nwse-resize" },
    { corner: "ne", style: { right: -2, top: -2 }, cursor: "nesw-resize" },
    { corner: "sw", style: { left: -2, bottom: -2 }, cursor: "nesw-resize" },
    { corner: "se", style: { right: -2, bottom: -2 }, cursor: "nwse-resize" },
  ] as const;

  return (
    <div className="flex h-full flex-col">
      <div className="zp-canvas-actions"><span>{editing ? '拖动图片或四角调整构图' : ''}</span><div><button aria-label="撤回背景调整" title="撤回背景调整" disabled={!canUndo} onClick={onUndo}><Undo2 size={18} /></button><button aria-label="重做背景调整" title="重做背景调整" disabled={!canRedo} onClick={onRedo}><Redo2 size={18} /></button></div></div>

      {/* 视口：唯一可滚动区域，上下 48px 渐变遮罩 */}
      <div
        ref={viewportRef}
        className="relative min-h-0 flex-1 overflow-auto"
        style={{
          overscrollBehavior: "contain",
          WebkitMaskImage: `linear-gradient(to bottom, transparent, #000 ${FADE}px, #000 calc(100% - ${FADE}px), transparent)`,
          maskImage: `linear-gradient(to bottom, transparent, #000 ${FADE}px, #000 calc(100% - ${FADE}px), transparent)`,
        }}
      >
        <div
          className="flex min-h-full items-center justify-center p-6"
          style={{ minWidth: posterW + 48 }}
        >
          <div
            className="relative shrink-0 touch-none bg-white shadow-[0_3px_16px_rgba(0,0,0,0.14)]"
            style={{
              width: posterW,
              height: posterH,
              cursor: editing ? "move" : "default",
            }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
          >
            <canvas ref={canvasRef} width={CANVAS_W} height={CANVAS_H} className="block h-full w-full" />
            {/* 文字层未生成时不露「半成品」：整体遮住，等 overlay 到位再一次亮相 */}
            {!overlayUrl && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[#F7FBFD]">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#74B7D9] border-t-transparent" />
                <span className="text-sm tracking-wide text-neutral-400">正在生成预览…</span>
              </div>
            )}
            {editing && (
              <div
                className="pointer-events-none absolute border-2 border-[#74B7D9]"
                style={{ left: sel.left, top: sel.top, width: sel.width, height: sel.height }}
              >
                {handles.map(({ corner, style, cursor }) => (
                  <button
                    key={corner}
                    data-corner={corner}
                    aria-label={`${corner} 缩放`}
                    className={handleCls}
                    style={{ ...style, cursor, pointerEvents: "auto" }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="zp-canvas-zoom"><button aria-label="缩小预览" disabled={zoom <= 30} onClick={() => zoomTo(zoom - 10)}><Minus size={17} /></button><button className="zp-fit-button" onClick={() => zoomTo(100)} title="恢复适应窗口">{zoom === 100 ? '适应窗口' : `${zoom}%`}</button><button aria-label="放大预览" disabled={zoom >= 200} onClick={() => zoomTo(zoom + 10)}><Plus size={17} /></button></div>
    </div>
  );
}
