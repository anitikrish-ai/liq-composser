import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import { X } from '@phosphor-icons/react';
import { $layers, $background, $iconName } from '../../store/iconStore';
import { $iconPlatform, $lightAngle, $previewOpen, $tintHue, $tintSaturation, $tintLightness } from '../../store/uiStore';
import { renderIconToCanvas } from '../../engine/IconRenderer';
import { layersForPlatform } from '../../engine/platforms';
import type { AppearanceMode } from '../../types/index';

const SOURCE_SIZE = 256;
const MODES: AppearanceMode[] = ['default', 'dark', 'clear', 'tintedLight'];
type Sources = Partial<Record<AppearanceMode, HTMLCanvasElement>>;

/** Draws one rendered icon at a CSS size, sharp on high-DPI screens. */
function Thumb({ source, size, className }: { source?: HTMLCanvasElement; size: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!source) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  }, [source, size]);
  return <canvas ref={ref} className={className} style={{ width: size, height: size }} aria-hidden="true" />;
}

const PLACEHOLDER_HUES = [210, 140, 25, 330, 265, 190, 50];

function PhoneMock({ theme, source, name }: { theme: 'light' | 'dark'; source?: HTMLCanvasElement; name: string }) {
  return (
    <figure className="preview-phone" data-theme={theme}>
      <div className="preview-screen">
        <div className="preview-grid">
          {Array.from({ length: 8 }, (_, i) =>
            i === 1 ? (
              <div key={i} className="preview-app">
                <Thumb source={source} size={56} />
                <span className="preview-app-label">{name}</span>
              </div>
            ) : (
              <div key={i} className="preview-app" aria-hidden="true">
                <span className="preview-ghost" style={{ background: `hsl(${PLACEHOLDER_HUES[i % PLACEHOLDER_HUES.length]} 35% ${theme === 'dark' ? 32 : 70}%)` }} />
                <span className="preview-ghost-label" />
              </div>
            ),
          )}
        </div>
        <div className="preview-dock" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="preview-ghost" style={{ background: `hsl(${PLACEHOLDER_HUES[(i + 3) % PLACEHOLDER_HUES.length]} 30% ${theme === 'dark' ? 36 : 74}%)` }} />
          ))}
        </div>
      </div>
      <figcaption>{theme === 'light' ? 'Home screen · Light' : 'Home screen · Dark'}</figcaption>
    </figure>
  );
}

const SIZES: [string, number][] = [
  ['App Store', 120],
  ['Home', 60],
  ['Spotlight', 40],
  ['Settings', 29],
  ['Notification', 20],
];

export function DevicePreview() {
  const open = useStore($previewOpen);
  const layers = useStore($layers);
  const background = useStore($background);
  const name = useStore($iconName);
  const lightAngle = useStore($lightAngle);
  const platform = useStore($iconPlatform);
  const hue = useStore($tintHue);
  const sat = useStore($tintSaturation);
  const light = useStore($tintLightness);
  const [sources, setSources] = useState<Sources>({});
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const effectiveLayers = useMemo(() => layersForPlatform(layers, platform), [layers, platform]);
  const tint = `hsl(${hue} ${sat}% ${light}%)`;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setBusy(true);
    const timer = window.setTimeout(async () => {
      const next: Sources = {};
      try {
        for (const mode of MODES) {
          if (cancelled) return;
          const canvas = document.createElement('canvas');
          await renderIconToCanvas(canvas, { layers: effectiveLayers, background, lightAngle, appearanceMode: mode, size: SOURCE_SIZE, platform, appearanceTint: tint });
          next[mode] = canvas;
        }
      } catch (err) {
        console.error(err);
      }
      if (!cancelled) {
        setSources(next);
        setBusy(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, effectiveLayers, background, lightAngle, platform, tint]);

  useEffect(() => {
    if (!open) {
      returnFocus.current?.focus?.();
      return;
    }
    returnFocus.current = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') $previewOpen.set(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;
  const close = () => $previewOpen.set(false);
  const label = name || 'Your App';

  return (
    <div className="overlay-backdrop" onMouseDown={close}>
      <div ref={dialogRef} tabIndex={-1} className="preview-dialog" role="dialog" aria-modal="true" aria-label="Icon preview" onMouseDown={(e) => e.stopPropagation()}>
        <header className="preview-header">
          <h2>Preview</h2>
          <span className="preview-status" aria-live="polite">{busy ? 'Rendering…' : 'Live'}</span>
          <button type="button" className="editor-icon-button" onClick={close} aria-label="Close preview">
            <X size={16} />
          </button>
        </header>

        {platform === 'ios' ? (
          <div className="preview-phones">
            <PhoneMock theme="light" source={sources.default} name={label} />
            <PhoneMock theme="dark" source={sources.dark} name={label} />
          </div>
        ) : (
          <div className="preview-watch">
            <div className="preview-watch-face">
              <Thumb source={sources.default} size={96} />
            </div>
            <p>Apple Watch crops the icon to a circle.</p>
          </div>
        )}

        <section aria-label="Sizes" className="preview-section">
          <h3>Sizes on device (points)</h3>
          <div className="preview-sizes">
            {SIZES.map(([title, px]) => (
              <div key={title} className="preview-size">
                <Thumb source={sources.default} size={px} />
                <span>{title}</span>
                <small>{px} pt</small>
              </div>
            ))}
          </div>
        </section>

        <section aria-label="Variants" className="preview-section">
          <h3>Appearance variants</h3>
          <div className="preview-sizes">
            {(
              [
                ['default', 'Default'],
                ['dark', 'Dark'],
                ['clear', 'Clear'],
                ['tintedLight', 'Tinted'],
              ] as const
            ).map(([mode, title]) => (
              <div key={mode} className="preview-size">
                <Thumb source={sources[mode]} size={72} />
                <span>{title}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
