import { useEffect, useState, useId } from "react";
import { useStore } from "@nanostores/react";
import { $layers, updateLayer } from "../../store/iconStore";
import { $selectedLayerId, $iconPlatform } from "../../store/uiStore";
import { platformLayout, platformProfile } from "../../engine/platforms";
import { normalizeAngle, transformOf } from "../../engine/transform";
import { removeLayerBackground } from "../../engine/backgroundRemover";
import { BUILTIN_GLASS_PRESETS, applyGlassPreset } from "../../engine/glassPresets";
import { NumberInput } from "../ui/NumberInput";
import { Toggle } from "../ui/Toggle";
import { Slider } from "../ui/Slider";

export function CompositionSection() {
    const nameId = useId();
    const selectedId = useStore($selectedLayerId);
    const layers = useStore($layers);
    const platform = useStore($iconPlatform);
    const layer = layers.find(l => l.id === selectedId);
    const [nameValue, setNameValue] = useState(layer?.name ?? "");

    useEffect(() => {
        if (layer) setNameValue(layer.name);
    }, [layer?.name]);

    if (!layer) return null;

    const commitName = () => {
        const trimmed = nameValue.trim();
        if (trimmed && trimmed !== layer.name)
            updateLayer(layer.id, { name: trimmed });
        else setNameValue(layer.name);
    };

    const layout = platformLayout(layer, platform);
    const { visible } = layer;
    const isGroup = layer.type === "group";

    return (
        <div className="border-b border-white/[0.07] pb-5">
            <div className="flex items-center justify-between px-3 py-3">
                <span className="text-xs font-semibold text-[#ebebf5]">
                    Composition
                </span>
                <span className="text-2xs text-[#636366] bg-white/[0.07] px-1.5 py-0.5 rounded">
                    {platformProfile(platform).shortLabel}
                </span>
            </div>

            <div className="px-3 space-y-3">
                <div className="flex items-center justify-between">
                    <span className="text-xs text-[#636366]">Visible</span>
                    <Toggle
                        ariaLabel="Layer visibility"
                        checked={visible}
                        onChange={v => updateLayer(layer.id, { visible: v })}
                    />
                </div>

                <div className="space-y-2">
                    <label htmlFor={nameId} className="text-xs text-[#a1a1aa]">
                        Name
                    </label>
                    <input
                        id={nameId}
                        type="text"
                        value={nameValue}
                        title={layer.sourceFile}
                        onChange={e => setNameValue(e.target.value)}
                        onBlur={commitName}
                        onKeyDown={e => {
                            if (e.key === "Enter") e.currentTarget.blur();
                            if (e.key === "Escape") setNameValue(layer.name);
                            e.stopPropagation();
                        }}
                        className="w-full min-w-0 text-xs text-[#ebebf5] bg-white/[0.06] px-2 py-1 rounded border border-white/[0.08] focus:outline-hidden focus:border-[#0a84ff]"
                    />
                </div>

                {!isGroup && (
                    <>
                        <div className="space-y-2">
                            <span className="text-xs text-[#a1a1aa]">
                                Position
                            </span>
                            <div className="grid grid-cols-2 gap-2">
                                <NumberInput
                                    ariaLabel="Position X"
                                    className="min-w-0"
                                    value={Math.round(layout.x * 10) / 10}
                                    onChange={v =>
                                        updateLayer(layer.id, {
                                            layout: { ...layout, x: v },
                                        })
                                    }
                                    min={-512}
                                    max={512}
                                    step={0.1}
                                    unit="X"
                                />
                                <NumberInput
                                    ariaLabel="Position Y"
                                    className="min-w-0"
                                    value={Math.round(layout.y * 10) / 10}
                                    onChange={v =>
                                        updateLayer(layer.id, {
                                            layout: { ...layout, y: v },
                                        })
                                    }
                                    min={-512}
                                    max={512}
                                    step={0.1}
                                    unit="Y"
                                />
                            </div>
                        </div>

                        <div className="space-y-1">
                            <Slider
                                layout="stacked"
                                label="Scale"
                                value={layout.scale}
                                onChange={v =>
                                    updateLayer(layer.id, {
                                        layout: { ...layout, scale: v },
                                    })
                                }
                                min={1}
                                max={400}
                                unit="%"
                            />
                        </div>

                        {layer.blobUrl && (
                            <div className="space-y-2">
                                <span className="text-xs text-[#a1a1aa]">
                                    Rotation and flip
                                </span>
                                <div className="grid grid-cols-3 gap-2">
                                    <NumberInput
                                        ariaLabel="Rotation"
                                        className="min-w-0 col-span-1"
                                        value={transformOf(layout).rotation}
                                        onChange={v =>
                                            updateLayer(layer.id, {
                                                layout: { ...layout, rotation: normalizeAngle(v) },
                                            })
                                        }
                                        min={-180}
                                        max={180}
                                        step={1}
                                        unit="°"
                                    />
                                    <button
                                        type="button"
                                        aria-pressed={!!layout.flipX}
                                        onClick={() =>
                                            updateLayer(layer.id, {
                                                layout: { ...layout, flipX: !layout.flipX },
                                            })
                                        }
                                        className="text-xs text-[#ebebf5] bg-white/[0.06] px-2 py-1 rounded border border-white/[0.08] aria-pressed:bg-[#0a84ff]/30 aria-pressed:border-[#0a84ff]"
                                    >
                                        Flip H
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={!!layout.flipY}
                                        onClick={() =>
                                            updateLayer(layer.id, {
                                                layout: { ...layout, flipY: !layout.flipY },
                                            })
                                        }
                                        className="text-xs text-[#ebebf5] bg-white/[0.06] px-2 py-1 rounded border border-white/[0.08] aria-pressed:bg-[#0a84ff]/30 aria-pressed:border-[#0a84ff]"
                                    >
                                        Flip V
                                    </button>
                                </div>
                            </div>
                        )}
                    </>
                )}
                {!isGroup && layer.blobUrl && (
                    <div className="space-y-2">
                        <span className="text-xs text-[#a1a1aa]">Artwork tools</span>
                        <button
                            type="button"
                            onClick={() => void removeLayerBackground(layer.id)}
                            className="w-full text-xs text-[#ebebf5] bg-white/[0.06] px-2 py-1.5 rounded border border-white/[0.08] hover:bg-white/[0.1]"
                        >
                            Remove background
                        </button>
                        <p className="text-2xs text-[#636366]">
                            Runs on this device. Nothing is uploaded. Works best on logos and flat backgrounds.
                        </p>
                    </div>
                )}

                {!isGroup && (
                    <div className="space-y-2">
                        <span className="text-xs text-[#a1a1aa]">Glass presets</span>
                        <div className="grid grid-cols-3 gap-1.5">
                            {BUILTIN_GLASS_PRESETS.map(preset => (
                                <button
                                    key={preset.id}
                                    type="button"
                                    title={preset.description}
                                    onClick={() => void applyGlassPreset([layer.id], preset)}
                                    className="text-xs text-[#ebebf5] bg-white/[0.06] px-2 py-1 rounded border border-white/[0.08] hover:bg-white/[0.1]"
                                >
                                    {preset.name}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
