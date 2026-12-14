import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { updateLayer, setHistoryGesture } from '../../store/iconStore';
import {
  artFraction,
  handleGeometry,
  rotationFromPointer,
  scaleFromPointer,
  transformOf,
  type Point,
} from '../../engine/transform';
import type { Layer } from '../../types/index';

interface Drag {
  mode: 'resize' | 'rotate';
  id: string;
  layout: Layer['layout'];
  center: Point;
  start: Point;
  startScale: number;
  startRotation: number;
}

/** Natural size of the layer's artwork, needed to draw its box. */
function useArtSize(url: string | undefined) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    setSize(null);
    if (!url) return;
    let live = true;
    const img = new Image();
    img.onload = () => {
      if (live) setSize({ w: img.naturalWidth, h: img.naturalHeight });
    };
    img.src = url;
    return () => {
      live = false;
    };
  }, [url]);
  return size;
}

/**
 * Corner handles to resize and a stalk handle to rotate the selected layer.
 * Handles stop pointer events from reaching the canvas, so pressing one never
 * starts a move. Drags listen on the window, so the pointer can leave the icon.
 */
export function TransformHandles({
  layer,
  iconSize,
  areaRef,
}: {
  layer: Layer | null;
  iconSize: number;
  areaRef: RefObject<HTMLDivElement | null>;
}) {
  const art = useArtSize(layer?.blobUrl);
  const drag = useRef<Drag | null>(null);
  const detach = useRef<(() => void) | null>(null);

  // Remove any window listeners still attached when the handles unmount.
  useEffect(() => () => detach.current?.(), []);

  if (!layer || !layer.blobUrl || !art) return null;

  const { layout } = layer;
  const fraction = artFraction(art.w, art.h);
  const halfW = (fraction.w * iconSize * layout.scale) / 200;
  const halfH = (fraction.h * iconSize * layout.scale) / 200;
  const center = {
    x: iconSize * (0.5 + layout.x / 100),
    y: iconSize * (0.5 + layout.y / 100),
  };
  const rotation = transformOf(layout).rotation;
  const { corners, rotateHandle } = handleGeometry(center, halfW, halfH, rotation);
  const topMid = { x: (corners[0].x + corners[1].x) / 2, y: (corners[0].y + corners[1].y) / 2 };

  const begin = (mode: Drag['mode']) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const area = areaRef.current;
    if (!area) return;
    // Work in client pixels, so the maths holds at any on-screen size.
    const rect = area.getBoundingClientRect();
    const k = rect.width / iconSize;
    const clientCenter = {
      x: rect.left + center.x * k,
      y: rect.top + center.y * k,
    };
    drag.current = {
      mode,
      id: layer.id,
      layout,
      center: clientCenter,
      start: { x: e.clientX, y: e.clientY },
      startScale: layout.scale,
      startRotation: rotation,
    };
    setHistoryGesture(true);

    const onMove = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const pointer = { x: ev.clientX, y: ev.clientY };
      if (d.mode === 'resize') {
        const scale = scaleFromPointer(d.center, pointer, d.start, d.startScale);
        updateLayer(d.id, { layout: { ...d.layout, scale } });
      } else {
        const next = rotationFromPointer(d.center, pointer, d.start, d.startRotation, ev.shiftKey);
        updateLayer(d.id, { layout: { ...d.layout, rotation: next } });
      }
    };
    const onEnd = () => {
      drag.current = null;
      setHistoryGesture(false);
      stopListening();
    };
    const stopListening = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      detach.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    detach.current = stopListening;
  };

  return (
    <>
      <svg
        aria-hidden="true"
        width={iconSize}
        height={iconSize}
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 6, overflow: 'visible' }}
      >
        <polygon
          points={corners.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke="#0a84ff"
          strokeWidth={1.5}
        />
        <line
          x1={topMid.x}
          y1={topMid.y}
          x2={rotateHandle.x}
          y2={rotateHandle.y}
          stroke="#0a84ff"
          strokeWidth={1.5}
        />
      </svg>
      {corners.map((p, i) => (
        <button
          key={i}
          type="button"
          aria-label="Resize layer"
          className="layer-transform-handle"
          style={{ left: p.x, top: p.y }}
          onPointerDown={begin('resize')}
        />
      ))}
      <button
        type="button"
        aria-label="Rotate layer"
        className="layer-transform-handle layer-transform-rotate"
        style={{ left: rotateHandle.x, top: rotateHandle.y }}
        onPointerDown={begin('rotate')}
      />
    </>
  );
}

/** Dashed outline around a selected layer that is not the one being edited. */
export function ArtOutline({ layer, iconSize }: { layer: Layer; iconSize: number }) {
  const art = useArtSize(layer.blobUrl);
  if (!layer.blobUrl || !art) return null;
  const fraction = artFraction(art.w, art.h);
  const halfW = (fraction.w * iconSize * layer.layout.scale) / 200;
  const halfH = (fraction.h * iconSize * layer.layout.scale) / 200;
  const center = {
    x: iconSize * (0.5 + layer.layout.x / 100),
    y: iconSize * (0.5 + layer.layout.y / 100),
  };
  const { corners } = handleGeometry(center, halfW, halfH, transformOf(layer.layout).rotation);
  return (
    <svg
      aria-hidden="true"
      width={iconSize}
      height={iconSize}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 5, overflow: 'visible' }}
    >
      <polygon
        points={corners.map((p) => `${p.x},${p.y}`).join(' ')}
        fill="none"
        stroke="#0a84ff"
        strokeWidth={1}
        strokeDasharray="4 3"
        strokeOpacity={0.8}
      />
    </svg>
  );
}
