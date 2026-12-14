import React, {
    useRef,
    useEffect,
    useLayoutEffect,
    useCallback,
    useState,
} from "react";
import { useStore } from "@nanostores/react";
import {
    $layers,
    $background,
    updateLayer,
    setHistoryGesture,
    lockedLayerIds,
} from "../../store/iconStore";
import {
    $appearanceMode,
    $lightAngle,
    $zoom,
    $selectedLayerId,
    $selectedLayerIds,
    toggleLayerSelection,
    makePrimaryLayer,
    $hoveredLayerId,
    $webgl2Status,
    $webgl2Error,
    $webgl2Restores,
    $showGrid,
    $gridStyle,
    $snapEnabled,
    $iconPlatform,
    $tintHue,
    $tintSaturation,
    $tintLightness,
    $mobilePane,
    MOBILE_QUERY,
    selectLayer,
    stepZoom,
} from "../../store/uiStore";
import {
    renderIconToCanvas,
    exportIcon,
    exportZip,
    exportPlatformZip,
    type ExportOptions,
} from "../../engine/IconRenderer";
import { exportBundle } from "../../engine/exportBundles";
import { safeName } from "../../engine/IconDocument";
import { $iconName } from "../../store/iconStore";
import { toast } from "../../store/toastStore";
import { $fileDropZone } from "../useFileDrop";
import { BottomBar } from "../layout/BottomBar";
import { GridFour, CircleHalf } from "@phosphor-icons/react";
import type { Layer, LayerLayout } from "../../types/index";
import { layersForPlatform, platformProfile } from "../../engine/platforms";
import { cssTransform, transformOf } from "../../engine/transform";
import { ArtOutline, TransformHandles } from "./TransformHandles";

const ICON_BASE_SIZE = 750; // px at 100% zoom

function GridOverlay({ size, dark }: { size: number; dark: boolean }) {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const cv = canvasRef.current;
        if (!cv) return;
        const ctx = cv.getContext("2d")!;
        const rgb = dark ? "0,0,0" : "255,255,255";
        ctx.clearRect(0, 0, size, size);
        ctx.lineWidth = 1;

        ctx.strokeStyle = `rgba(${rgb},0.20)`;
        ctx.beginPath();
        for (let i = 1; i < 8; i++) {
            const p = (size * i) / 8;
            ctx.moveTo(p, 0);
            ctx.lineTo(p, size);
            ctx.moveTo(0, p);
            ctx.lineTo(size, p);
        }
        ctx.moveTo(0, 0);
        ctx.lineTo(size, size);
        ctx.moveTo(size, 0);
        ctx.lineTo(0, size);
        ctx.stroke();

        const c = size / 2;
        ctx.strokeStyle = `rgba(${rgb},0.35)`;
        ctx.beginPath();
        for (const r of [410, 256, 102]) {
            const radius = (size * r) / 1024;
            ctx.moveTo(c + radius, c);
            ctx.arc(c, c, radius, 0, Math.PI * 2);
        }
        ctx.stroke();
    }, [size, dark]);

    return (
        <canvas
            ref={canvasRef}
            width={size}
            height={size}
            className="absolute pointer-events-none z-10"
            style={{ width: size, height: size, top: 0, left: 0 }}
        />
    );
}

// ── Hit test ──
const HIT_SIZE = 64; // px
const hitImages = new Map<string, Promise<HTMLImageElement>>();
const hitMasks = new Map<string, Uint8ClampedArray>();
let hitCtx: CanvasRenderingContext2D | null = null;

function loadHitImage(url: string): Promise<HTMLImageElement> {
    let pending = hitImages.get(url);
    if (!pending) {
        pending = new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = url;
        });
        hitImages.set(url, pending);
        pending.catch(() => hitImages.delete(url));
        if (hitImages.size > 32)
            hitImages.delete(hitImages.keys().next().value!);
    }
    return pending;
}

async function getHitMask(
    url: string,
    layout: LayerLayout,
): Promise<Uint8ClampedArray> {
    const key = `${url}:${layout.x}:${layout.y}:${layout.scale}:${JSON.stringify(transformOf(layout))}`;
    const cached = hitMasks.get(key);
    if (cached) return cached;
    const img = await loadHitImage(url);
    const sz = HIT_SIZE;
    if (!hitCtx) {
        const oc = document.createElement("canvas");
        oc.width = oc.height = sz;
        hitCtx = oc.getContext("2d", { willReadFrequently: true })!;
    }
    const ox = hitCtx;
    ox.setTransform(1, 0, 0, 1, 0, 0);
    ox.clearRect(0, 0, sz, sz);
    const scale = layout.scale / 100;
    const tx = layout.x / 100;
    const ty = layout.y / 100;
    const t = transformOf(layout);
    ox.translate(sz / 2 + tx * sz, sz / 2 + ty * sz);
    ox.rotate((t.rotation * Math.PI) / 180);
    ox.scale(scale * (t.flipX ? -1 : 1), scale * (t.flipY ? -1 : 1));
    ox.translate(-sz / 2, -sz / 2);
    const iw = img.naturalWidth,
        ih = img.naturalHeight;
    const sc = Math.min(sz / iw, sz / ih);
    ox.drawImage(img, (sz - iw * sc) / 2, (sz - ih * sc) / 2, iw * sc, ih * sc);
    const data = ox.getImageData(0, 0, sz, sz).data;
    hitMasks.set(key, data);
    if (hitMasks.size > 64) hitMasks.delete(hitMasks.keys().next().value!);
    return data;
}

/**
 * Layers the pointer can pick or drag: visible, raster or vector artwork, and
 * not locked (directly or through a locked group). Topmost first.
 */
function editableCandidates(layers: Layer[]): Layer[] {
    const locked = lockedLayerIds(layers);
    return layers
        .filter(
            (l) =>
                l.visible &&
                l.type !== "group" &&
                !!l.blobUrl &&
                !locked.has(l.id),
        )
        .sort((a, b) => b.order - a.order);
}

/** The selected layer if it can be transformed on canvas: visible artwork that is not locked. */
function handleTargetFor(layers: Layer[], selectedId: string | null): Layer | null {
    if (!selectedId) return null;
    const layer = layers.find(l => l.id === selectedId);
    if (!layer || !layer.blobUrl || layer.type === "group" || !layer.visible) return null;
    return lockedLayerIds(layers).has(layer.id) ? null : layer;
}

export function IconCanvas() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const layers = useStore($layers);
    const background = useStore($background);
    const mode = useStore($appearanceMode);
    const lightAngle = useStore($lightAngle);
    const zoom = useStore($zoom);
    const selectedLayerId = useStore($selectedLayerId);
    const selectedLayerIds = useStore($selectedLayerIds);
    const hoveredLayerId = useStore($hoveredLayerId);
    const webgl2Status = useStore($webgl2Status);
    const webgl2Error = useStore($webgl2Error);
    const webgl2Restores = useStore($webgl2Restores);
    const showGrid = useStore($showGrid);
    const gridStyle = useStore($gridStyle);
    const snapEnabled = useStore($snapEnabled);
    const platform = useStore($iconPlatform);
    const tintHue = useStore($tintHue);
    const tintSaturation = useStore($tintSaturation);
    const tintLightness = useStore($tintLightness);
    const tintColor = `hsl(${tintHue} ${tintSaturation}% ${tintLightness}%)`;
    const pane = useStore($mobilePane);
    const [fitSize, setFitSize] = useState<number | null>(null);
    const effectiveLayers = layersForPlatform(layers, platform);
    const profile = platformProfile(platform);
    // const previewRadius =
    //     profile.previewClass === "watchos"
    //         ? "50%"
    //         : profile.previewClass === "macos"
    //           ? "22%"
    //           : "26%";
    const [snapGuide, setSnapGuide] = useState<{ x: boolean; y: boolean }>({
        x: false,
        y: false,
    });
    const over = useStore($fileDropZone) === "canvas";

    const dragState = useRef<{
        layerId: string;
        startX: number;
        startY: number;
        origX: number;
        origY: number;
        rafId: number;
        pendingX: number;
        pendingY: number;
        moved?: boolean;
        /** Other selected layers. They move by the primary's offset. */
        others: { layerId: string; origX: number; origY: number }[];
    } | null>(null);

    const workspaceRef = useRef<HTMLDivElement>(null);
    const iconSize = fitSize ?? Math.round(ICON_BASE_SIZE * (zoom / 100));
    const dpr =
        typeof window !== "undefined"
            ? Math.max(2, Math.min(window.devicePixelRatio || 1, 3))
            : 2;
    const renderSize = Math.max(
        1024,
        Math.min(2048, Math.round((fitSize ?? ICON_BASE_SIZE) * dpr)),
    );

    const outlineImgRef = useRef<HTMLImageElement>(null);
    const transitionCanvasRef = useRef<HTMLCanvasElement>(null);
    const renderingRef = useRef(false);
    const pendingRef = useRef<(() => void) | null>(null);
    const previousPlatformRef = useRef(platform);
    const [transitionOverlayVisible, setTransitionOverlayVisible] =
        useState(false);

    // Preserve the last completed frame before the platform render effect runs.
    // This is a cheap 2D canvas copy and does not invoke WebGL a second time.
    useLayoutEffect(() => {
        const previousPlatform = previousPlatformRef.current;
        previousPlatformRef.current = platform;
        if (previousPlatform === platform) return;

        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            setTransitionOverlayVisible(false);
            return;
        }

        const source = canvasRef.current;
        const snapshot = transitionCanvasRef.current;
        if (!source || !snapshot) return;

        if (
            snapshot.width !== source.width ||
            snapshot.height !== source.height
        ) {
            snapshot.width = source.width;
            snapshot.height = source.height;
        }

        const snapshotContext = snapshot.getContext("2d");
        if (!snapshotContext) return;
        snapshotContext.clearRect(0, 0, snapshot.width, snapshot.height);
        snapshotContext.drawImage(source, 0, 0);
        setTransitionOverlayVisible(true);
    }, [platform]);

    useLayoutEffect(() => {
        const el = workspaceRef.current;
        if (!el) return;
        const mobile = window.matchMedia(MOBILE_QUERY);
        const measure = () => {
            if (!mobile.matches) setFitSize(null);
            else if (el.clientWidth && el.clientHeight)
                setFitSize(
                    Math.max(
                        1,
                        Math.min(el.clientWidth - 24, el.clientHeight - 112),
                    ),
                );
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        mobile.addEventListener?.("change", measure);
        return () => {
            observer.disconnect();
            mobile.removeEventListener?.("change", measure);
        };
    }, []);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (
            !canvas ||
            (window.matchMedia(MOBILE_QUERY).matches &&
                (fitSize === null || pane !== "canvas"))
        )
            return;

        const params = {
            layers: effectiveLayers,
            background,
            lightAngle,
            appearanceMode: mode,
            size: renderSize,
            platform,
            appearanceTint: tintColor,
        };

        const run = () => {
            renderingRef.current = true;
            renderIconToCanvas(canvas, params)
                .catch(console.error)
                .then(() => {
                    renderingRef.current = false;
                    if (pendingRef.current) {
                        const next = pendingRef.current;
                        pendingRef.current = null;
                        next();
                    } else {
                        setTransitionOverlayVisible(false);
                    }
                });
        };

        if (renderingRef.current) {
            pendingRef.current = run;
        } else {
            pendingRef.current = null;
            run();
        }
    }, [
        effectiveLayers,
        background,
        lightAngle,
        mode,
        renderSize,
        platform,
        tintColor,
        webgl2Restores,
        fitSize,
        pane,
    ]);

    useEffect(() => {
        const handleWheel = (e: WheelEvent) => {
            if (!e.ctrlKey) return;
            e.preventDefault();
            stepZoom(e.deltaY < 0 ? 1 : -1);
        };
        window.addEventListener("wheel", handleWheel, { passive: false });
        return () => window.removeEventListener("wheel", handleWheel);
    }, []);

    useEffect(() => {
        const handler = async (e: Event) => {
            const options = (e as CustomEvent<ExportOptions | null>).detail ?? {
                format: "png",
                size: 1024,
            };
            if (options.clipboard) {
                const png = await exportIcon(
                    effectiveLayers,
                    background,
                    lightAngle,
                    mode,
                    {
                        ...options,
                        platform,
                        appearanceTint: tintColor,
                        format: "png",
                    },
                );
                await navigator.clipboard
                    .write([new ClipboardItem({ "image/png": png })])
                    .catch(console.error);
                return;
            }
            const blob = await (
                options.bundle
                    ? exportBundle(options.bundle, {
                          layers: effectiveLayers,
                          background,
                          lightAngle,
                          mode,
                          platform,
                          appearanceTint: tintColor,
                          name: $iconName.get(),
                      })
                    : options.platforms
                    ? exportPlatformZip(layers, background, lightAngle)
                    : options.allModes
                      ? exportZip(
                            effectiveLayers,
                            background,
                            lightAngle,
                            platform,
                            tintColor,
                        )
                      : exportIcon(
                            effectiveLayers,
                            background,
                            lightAngle,
                            mode,
                            { ...options, platform, appearanceTint: tintColor },
                        )
            ).catch((err: unknown) => {
                console.error(err);
                return null;
            });
            if (!blob) {
                toast("Export failed. Try a smaller size.", "error");
                return;
            }
            const ext =
                options.bundle || options.platforms || options.allModes
                    ? "zip"
                    : options.format === "jpeg"
                      ? "jpg"
                      : options.format;
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            const base = safeName($iconName.get());
            a.download = options.bundle
                ? `${base}-${options.bundle}.zip`
                : options.platforms || options.allModes
                  ? `${base}.zip`
                  : `${base}-${options.size}${options.bare ? "-bare" : ""}.${ext}`;
            a.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            toast(`Exported ${a.download}`, "success");
        };
        window.addEventListener("icon-export", handler);
        return () => window.removeEventListener("icon-export", handler);
    }, [
        layers,
        effectiveLayers,
        background,
        lightAngle,
        mode,
        platform,
        tintColor,
    ]);

    const hitTestLayer = useCallback(
        async (
            layer: {
                blobUrl?: string;
                layout: LayerLayout;
            },
            nx: number,
            ny: number,
        ): Promise<boolean> => {
            if (!layer.blobUrl) return false;
            try {
                const data = await getHitMask(layer.blobUrl, layer.layout);
                const px = Math.max(
                    0,
                    Math.min(HIT_SIZE - 1, Math.round(nx * HIT_SIZE)),
                );
                const py = Math.max(
                    0,
                    Math.min(HIT_SIZE - 1, Math.round(ny * HIT_SIZE)),
                );
                return data[(py * HIT_SIZE + px) * 4 + 3] > 10;
            } catch {
                return false;
            }
        },
        [],
    );

    // Starts a drag of `layer`, carrying every other selected, editable layer.
    const beginDrag = (
        layer: Layer,
        e: React.PointerEvent<HTMLDivElement>,
        target: HTMLDivElement,
    ) => {
        const selected = $selectedLayerIds.get();
        const locked = lockedLayerIds(effectiveLayers);
        const others = effectiveLayers
            .filter(
                (l) =>
                    l.id !== layer.id &&
                    selected.includes(l.id) &&
                    l.visible &&
                    l.type !== "group" &&
                    !locked.has(l.id),
            )
            .map((l) => ({ layerId: l.id, origX: l.layout.x, origY: l.layout.y }));
        dragState.current = {
            layerId: layer.id,
            startX: e.clientX,
            startY: e.clientY,
            origX: layer.layout.x,
            origY: layer.layout.y,
            rafId: 0,
            pendingX: layer.layout.x,
            pendingY: layer.layout.y,
            others,
        };
        target.setPointerCapture(e.pointerId);
    };

    // Topmost candidate whose silhouette is under the pointer.
    const findHitLayer = async (
        nx: number,
        ny: number,
        candidates: Layer[],
    ): Promise<string | null> => {
        for (const l of candidates) {
            if (await hitTestLayer(l, nx, ny)) return l.id;
        }
        return null;
    };

    const handleCanvasPointerDown = useCallback(
        async (e: React.PointerEvent<HTMLDivElement>) => {
            if (e.button !== 0) return;
            const rect = (
                e.currentTarget as HTMLDivElement
            ).getBoundingClientRect();
            const nx = (e.clientX - rect.left) / iconSize;
            const ny = (e.clientY - rect.top) / iconSize;
            const target = e.currentTarget as HTMLDivElement;
            const candidates = editableCandidates(effectiveLayers);

            // Shift, ⌘ or Ctrl adds or removes the layer under the pointer. It never drags.
            if (e.shiftKey || e.metaKey || e.ctrlKey) {
                const hitId = await findHitLayer(nx, ny, candidates);
                if (hitId) toggleLayerSelection(hitId);
                return;
            }

            // Fast path: the primary layer is still under the pointer.
            const primary = selectedLayerId
                ? candidates.find((l) => l.id === selectedLayerId)
                : undefined;
            if (primary) {
                beginDrag(primary, e, target);

                // Verify hit async; if miss, cancel drag and do full hit test
                const hit = await hitTestLayer(primary, nx, ny);
                if (hit) return; // drag already armed, all good

                // Miss — cancel drag and fall through to full search below
                dragState.current = null;
            }

            // Slow path: hit test every editable layer, topmost first.
            const hitId = await findHitLayer(nx, ny, candidates);
            if (hitId) {
                // Pressing a layer that is already selected keeps the whole selection.
                makePrimaryLayer(hitId);
                const layer = effectiveLayers.find((l) => l.id === hitId)!;
                beginDrag(layer, e, target);
            } else {
                selectLayer(null);
            }
        },
        [effectiveLayers, iconSize, hitTestLayer, selectedLayerId],
    );

    const hoverRafRef = useRef(0);
    const iconAreaRef = useRef<HTMLDivElement>(null);
    const handleCanvasPointerMove = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            if (dragState.current && !(e.buttons & 1)) {
                dragState.current = null;
                setSnapGuide({ x: false, y: false });
                setHistoryGesture(false);
            }
            if (!dragState.current) {
                if (hoverRafRef.current) return; // already pending
                const clientX = e.clientX;
                const clientY = e.clientY;
                hoverRafRef.current = requestAnimationFrame(async () => {
                    hoverRafRef.current = 0;
                    const el = iconAreaRef.current;
                    if (!el) return;
                    const rect = el.getBoundingClientRect();
                    const nx = (clientX - rect.left) / iconSize;
                    const ny = (clientY - rect.top) / iconSize;
                    const visibleLayers = editableCandidates(effectiveLayers);
                    let hitId: string | null = null;
                    for (const l of visibleLayers) {
                        const hit = await hitTestLayer(l, nx, ny);
                        if (hit) {
                            hitId = l.id;
                            break;
                        }
                    }
                    $hoveredLayerId.set(hitId);
                });
                return;
            }
            const ds = dragState.current;
            if (!ds.moved) {
                if (
                    Math.hypot(e.clientX - ds.startX, e.clientY - ds.startY) < 3
                )
                    return; // px
                ds.moved = true;
            }
            // Convert pixel delta → layout units (percent of icon size)
            const SNAP_THRESHOLD = 8; // px
            let dx = ((e.clientX - ds.startX) / iconSize) * 100;
            let dy = ((e.clientY - ds.startY) / iconSize) * 100;
            const lockX = e.shiftKey && Math.abs(dy) > Math.abs(dx);
            const lockY = e.shiftKey && !lockX;
            if (lockX) dx = 0;
            if (lockY) dy = 0;
            let newX = ds.origX + dx;
            let newY = ds.origY + dy;

            const snapX =
                snapEnabled &&
                Math.abs(newX) < (SNAP_THRESHOLD / iconSize) * 100;
            const snapY =
                snapEnabled &&
                Math.abs(newY) < (SNAP_THRESHOLD / iconSize) * 100;
            if (snapX) newX = 0;
            if (snapY) newY = 0;

            setSnapGuide(prev =>
                prev.x === snapX && prev.y === snapY
                    ? prev
                    : { x: snapX, y: snapY },
            );
            ds.pendingX = newX;
            ds.pendingY = newY;

            if (outlineImgRef.current) {
                const layer = effectiveLayers.find(l => l.id === ds.layerId);
                const scale = layer?.layout.scale ?? 100;
                outlineImgRef.current.style.transform = cssTransform({ ...(layer?.layout ?? { x: 0, y: 0, scale: 100 }), x: newX, y: newY }, iconSize);
            }

            if (!ds.rafId) {
                ds.rafId = requestAnimationFrame(() => {
                    ds.rafId = 0;
                    if (!dragState.current) return;
                    const cur = dragState.current;
                    const dragged = effectiveLayers.find(
                        l => l.id === cur.layerId,
                    );
                    if (!dragged) return;
                    updateLayer(dragged.id, {
                        layout: {
                            ...dragged.layout,
                            x: cur.pendingX,
                            y: cur.pendingY,
                        },
                    });
                    // Snapping is decided by the primary; the rest keep their spacing.
                    const offsetX = cur.pendingX - cur.origX;
                    const offsetY = cur.pendingY - cur.origY;
                    for (const o of cur.others) {
                        const other = effectiveLayers.find(l => l.id === o.layerId);
                        if (!other) continue;
                        updateLayer(other.id, {
                            layout: {
                                ...other.layout,
                                x: o.origX + offsetX,
                                y: o.origY + offsetY,
                            },
                        });
                    }
                    setHistoryGesture(true);
                });
            }
        },
        [effectiveLayers, iconSize, snapEnabled],
    );

    const handleCanvasPointerUp = useCallback(() => {
        dragState.current = null;
        setSnapGuide({ x: false, y: false });
        setHistoryGesture(false);
    }, []);

    const bgStyle = { background: "#171719" };

    return (
        <div
            ref={workspaceRef}
            className="icon-workspace flex-1 min-w-0 flex items-center justify-center relative overflow-hidden"
            data-file-drop="canvas"
            onPointerDown={e => {
                if (
                    e.target === e.currentTarget ||
                    !(e.target as HTMLElement).closest("[data-icon-area]")
                ) {
                    selectLayer(null);
                }
            }}>
            <div
                className="absolute inset-0 transition-colors duration-500"
                style={bgStyle}
            />
            {webgl2Status === "error" && (
                <div
                    className="absolute top-3 left-1/2 -translate-x-1/2 z-30 px-3 py-1.5 rounded-[8px] text-[11px] text-[#ebebf5]"
                    style={{
                        background: "rgba(255,69,58,0.18)",
                        border: "0.5px solid rgba(255,69,58,0.45)",
                    }}>
                    WebGL2 unavailable: {webgl2Error || "unknown error"}. Liquid
                    Glass renders without refraction.
                </div>
            )}

            {over && (
                <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none bg-[#0a84ff]/20 border-4 border-[#0a84ff] border-dashed">
                    <div className="text-white font-medium text-lg">
                        Drop image to add layer
                    </div>
                </div>
            )}

            {snapGuide.x && (
                <div
                    className="absolute pointer-events-none z-30"
                    style={{
                        left: "50%",
                        top: 0,
                        width: 1,
                        height: "100%",
                        background: "rgba(255,59,48,0.7)",
                        transform: "translateX(-0.5px)",
                    }}
                />
            )}
            {snapGuide.y && (
                <div
                    className="absolute pointer-events-none z-30"
                    style={{
                        top: "50%",
                        left: 0,
                        height: 1,
                        width: "100%",
                        background: "rgba(255,59,48,0.7)",
                        transform: "translateY(-0.5px)",
                    }}
                />
            )}

            <div
                ref={iconAreaRef}
                data-icon-area
                className={`relative platform-canvas platform-canvas-${profile.previewClass}`}
                style={{ width: iconSize, height: iconSize }}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerLeave={() => {
                    if (!dragState.current) $hoveredLayerId.set(null);
                }}>
                <TransformHandles
                    layer={handleTargetFor(effectiveLayers, selectedLayerId)}
                    iconSize={iconSize}
                    areaRef={iconAreaRef}
                />
                {effectiveLayers
                    .filter(
                        l =>
                            selectedLayerIds.includes(l.id) &&
                            l.id !== selectedLayerId &&
                            l.visible &&
                            l.type !== "group" &&
                            !!l.blobUrl,
                    )
                    .map(l => (
                        <ArtOutline key={l.id} layer={l} iconSize={iconSize} />
                    ))}
                <canvas
                    ref={transitionCanvasRef}
                    width={renderSize}
                    height={renderSize}
                    aria-hidden="true"
                    className={`platform-transition-overlay${transitionOverlayVisible ? " is-visible" : ""}`}
                />
                <canvas
                    ref={canvasRef}
                    width={renderSize}
                    height={renderSize}
                    style={{
                        width: iconSize,
                        height: iconSize,
                        position: "relative",
                        zIndex: 1,
                        // borderRadius: previewRadius,
                    }}
                    className="block"
                />
                {showGrid && (
                    <GridOverlay size={iconSize} dark={gridStyle === "dark"} />
                )}

                {(() => {
                    const outlineId = hoveredLayerId ?? selectedLayerId;
                    const outlineLayer = outlineId
                        ? effectiveLayers.find(l => l.id === outlineId)
                        : null;
                    if (!outlineLayer?.blobUrl) return null;
                    const isHover =
                        outlineId === hoveredLayerId &&
                        outlineId !== selectedLayerId;
                    const k = 100 / outlineLayer.layout.scale;
                    const gap = Math.max(1, (iconSize * 4) / 1024) * k; // 4 pt of the 1024 pt canvas
                    const band = (isHover ? 3 : 6) * k; // screen px
                    return (
                        <>
                            <svg
                                style={{
                                    position: "absolute",
                                    width: 0,
                                    height: 0,
                                    overflow: "hidden",
                                }}>
                                <defs>
                                    <filter
                                        id="layer-outline"
                                        x="-10%"
                                        y="-10%"
                                        width="120%"
                                        height="120%">
                                        <feMorphology
                                            operator="dilate"
                                            radius={gap - k}
                                            in="SourceAlpha"
                                            result="haloIn"
                                        />
                                        <feMorphology
                                            operator="dilate"
                                            radius={gap}
                                            in="SourceAlpha"
                                            result="inner"
                                        />
                                        <feMorphology
                                            operator="dilate"
                                            radius={gap + band}
                                            in="SourceAlpha"
                                            result="outer"
                                        />
                                        <feMorphology
                                            operator="dilate"
                                            radius={gap + band + k}
                                            in="SourceAlpha"
                                            result="haloOut"
                                        />
                                        <feComposite
                                            in="outer"
                                            in2="inner"
                                            operator="out"
                                            result="ring"
                                        />
                                        <feComposite
                                            in="haloOut"
                                            in2="haloIn"
                                            operator="out"
                                            result="halo"
                                        />
                                        <feComposite
                                            in="halo"
                                            in2="ring"
                                            operator="out"
                                            result="edge"
                                        />
                                        <feFlood
                                            floodColor="#000000"
                                            floodOpacity="0.3"
                                        />
                                        <feComposite
                                            in2="edge"
                                            operator="in"
                                            result="edgeColor"
                                        />
                                        <feFlood
                                            floodColor="#0a84ff"
                                            floodOpacity={isHover ? 0.667 : 1}
                                        />
                                        <feComposite in2="ring" operator="in" />
                                        <feMerge>
                                            <feMergeNode in="edgeColor" />
                                            <feMergeNode />
                                        </feMerge>
                                    </filter>
                                </defs>
                            </svg>
                            <img
                                ref={outlineImgRef}
                                src={outlineLayer.blobUrl}
                                alt=""
                                style={{
                                    position: "absolute",
                                    inset: 0,
                                    width: iconSize,
                                    height: iconSize,
                                    objectFit: "contain",
                                    filter: "url(#layer-outline)",
                                    pointerEvents: "none",
                                    zIndex: 2,
                                    opacity: outlineLayer.opacity / 100,
                                    transform: cssTransform(outlineLayer.layout, iconSize),
                                }}
                            />
                        </>
                    );
                })()}
            </div>

            <div
                className="canvas-controls"
                onPointerDown={e => e.stopPropagation()}>
                <BottomBar />
                <div
                    className="appearance-segments"
                    role="group"
                    aria-label="Icon grid">
                    <button
                        type="button"
                        aria-pressed={showGrid}
                        onClick={() => $showGrid.set(!showGrid)}
                        title="Toggle icon grid">
                        <GridFour size={12} />
                        Grid
                    </button>
                    {showGrid && (
                        <>
                            <span
                                className="segment-divider"
                                aria-hidden="true"
                            />
                            <button
                                type="button"
                                onClick={() =>
                                    $gridStyle.set(
                                        gridStyle === "light"
                                            ? "dark"
                                            : "light",
                                    )
                                }
                                title="Grid style"
                                aria-label={`Grid style: ${gridStyle}`}>
                                <CircleHalf size={12} />
                                {gridStyle === "light" ? "Light" : "Dark"}
                            </button>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
