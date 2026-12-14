import { zipSync, strToU8 } from 'fflate';
import { exportIcon } from './IconRenderer';
import type { RenderContext } from '../types/index';
import type { AppearanceMode, IconPlatform } from '../types/index';

export type BundleKind = 'web' | 'android';

export const BUNDLE_LABELS: Record<BundleKind, { label: string; detail: string }> = {
  web: { label: 'Web / PWA set', detail: 'ZIP · favicon, manifest' },
  android: { label: 'Android launcher set', detail: 'ZIP · mipmap PNGs' },
};

interface BundleInput {
  layers: RenderContext['layers'];
  background: RenderContext['background'];
  lightAngle: number;
  mode: AppearanceMode;
  platform?: IconPlatform;
  appearanceTint?: string;
  name: string;
}

async function png(input: BundleInput, size: number): Promise<Uint8Array> {
  const blob = await exportIcon(input.layers, input.background, input.lightAngle, input.mode, {
    format: 'png',
    size,
    platform: input.platform,
    appearanceTint: input.appearanceTint,
  });
  return new Uint8Array(await blob.arrayBuffer());
}

/** An .ico that embeds PNG frames, which every current browser and Windows accept. */
function buildIco(frames: { size: number; data: Uint8Array }[]): Uint8Array {
  const headerSize = 6 + frames.length * 16;
  const total = frames.reduce((sum, f) => sum + f.data.length, headerSize);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint16(2, 1, true); // type: icon
  view.setUint16(4, frames.length, true);
  let offset = headerSize;
  frames.forEach((frame, i) => {
    const entry = 6 + i * 16;
    out[entry] = frame.size >= 256 ? 0 : frame.size;
    out[entry + 1] = frame.size >= 256 ? 0 : frame.size;
    view.setUint16(entry + 4, 1, true); // colour planes
    view.setUint16(entry + 6, 32, true); // bits per pixel
    view.setUint32(entry + 8, frame.data.length, true);
    view.setUint32(entry + 12, offset, true);
    out.set(frame.data, offset);
    offset += frame.data.length;
  });
  return out;
}

async function webBundle(input: BundleInput): Promise<Record<string, Uint8Array>> {
  const [s16, s32, s48, s180, s192, s512] = await Promise.all([16, 32, 48, 180, 192, 512].map((size) => png(input, size)));
  const manifest = {
    name: input.name,
    short_name: input.name,
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    display: 'standalone',
  };
  const snippet = [
    '<!-- Paste inside <head>. Place the files from this folder at your site root. -->',
    '<link rel="icon" href="/favicon.ico" sizes="48x48" />',
    '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" />',
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png" />',
    '<link rel="manifest" href="/manifest.webmanifest" />',
    '',
  ].join('\n');
  return {
    'favicon.ico': buildIco([
      { size: 16, data: s16 },
      { size: 32, data: s32 },
      { size: 48, data: s48 },
    ]),
    'favicon-32.png': s32,
    'apple-touch-icon.png': s180,
    'icon-192.png': s192,
    'icon-512.png': s512,
    'manifest.webmanifest': strToU8(JSON.stringify(manifest, null, 2)),
    'head-snippet.html': strToU8(snippet),
  };
}

const ANDROID_DENSITIES: [string, number][] = [
  ['mdpi', 48],
  ['hdpi', 72],
  ['xhdpi', 96],
  ['xxhdpi', 144],
  ['xxxhdpi', 192],
];

async function androidBundle(input: BundleInput): Promise<Record<string, Uint8Array>> {
  const files: Record<string, Uint8Array> = {};
  for (const [density, size] of ANDROID_DENSITIES) {
    files[`res/mipmap-${density}/ic_launcher.png`] = await png(input, size);
  }
  files['play-store-icon-512.png'] = await png(input, 512);
  return files;
}

export async function exportBundle(kind: BundleKind, input: BundleInput): Promise<Blob> {
  const files = kind === 'web' ? await webBundle(input) : await androidBundle(input);
  return new Blob([zipSync(files, { level: 0 }) as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
}
