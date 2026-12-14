# Liquid Composer Studio upgrade: plan and status

This document records the audit of the existing codebase, what has been
implemented against the studio brief, and what remains. It is the starting
point for each new working session.

## 1. Audit of the existing codebase

The app is a Vite, React 19, Tailwind and Nanostores project with an Electron
wrapper. The glass renderer is WebGL2 (`src/engine/LiquidGlass.ts` and the
GLSL in `src/engine/shaders/`), and `src/engine/IconRenderer.ts` composes
layers. Baseline before this upgrade: `tsc` clean, production build clean, no
test runner.

### Already implemented

- Layer tree with groups (one level), drag reordering, inline rename, duplicate,
  arrange, visibility, undo and redo with coalescing (`src/store/iconStore.ts`).
- Autosave to localStorage and IndexedDB, with versioned migration
  (`src/store/persistence.ts`).
- `.lcomp` project files: a ZIP holding `project.json` and original artwork
  (`src/engine/ProjectFile.ts`).
- Command palette, keyboard shortcut registry and shortcut overlay
  (`src/store/actions.ts`, `src/components/ui/CommandPalette.tsx`).
- Device preview at real sizes in light and dark, with the four appearances
  (`src/components/preview/DevicePreview.tsx`).
- Export: PNG at 256 to 4096 px, JPEG, ICO, `.icon` documents, appearance ZIPs,
  Web/PWA and Android launcher bundles (`src/engine/IconRenderer.ts`,
  `src/engine/exportBundles.ts`).
- Eyedropper where the browser supports it (`src/components/ui/ColorPicker.tsx`).
- Agent API, CLI and MCP server (`src/agent/`, `scripts/agent/`, `api/mcp.ts`).

### Gaps against the brief

| Brief section | Current state |
| --- | --- |
| 1. Editor | Single selection was the only mode before this session (multi-selection is now in place, see section 2). No rotate, flip or resize handles. Snapping targets the icon centre only. Zoom is stepped and there is no pinch or touch handling. No rulers, user guides or artboards. |
| 2. Glass engine | Refraction, aberration, blur, frostiness, shadows and highlights exist. `fresnel` and `glare` are declared in `src/types/index.ts` but never read, so they are dead config. No environment reflection, no thickness model, no roughness control separate from frostiness. |
| 3. Vector studio | Shape library offers basic shapes (rectangle, circle, triangle, star and similar). No Bézier paths, node editing, boolean operations, path outlining, or compound paths. |
| 4. Typography | No text layers. |
| 5. Image tools | Raster import works. No per-layer adjustments (brightness, contrast, hue, temperature, sharpening), no background removal, no masking, no tracing. |
| 6. Icon platforms | Only iOS and watchOS design targets (`src/engine/platforms.ts`). Android, Windows, favicon and PWA are export-only. |
| 7. Export | No SVG, WebP or PDF output, no batch export, no naming templates, no export presets, no export preview before saving. |
| 8. Brand workspace | Not started. |
| 9. Asset library | Not started. Shape presets only. |
| 10. Preview lab | Device preview exists for iOS. Android, Windows, macOS Dock, browser tab and PWA previews are not implemented. |
| 11. UI | Not reviewed in this pass. Resizable panels, collapsible sidebars and theme support still need checking against the brief. |
| 12. Browser-first | Electron is required for native file dialogs only. Core features run in the browser. No touch gestures beyond pointer events. |
| 13. Performance | No workers. No tests existed before this upgrade. |
| 14. Projects | `.lcomp` version is 1. Adding platforms or artboards needs a version bump with migration. |

## 2. Implemented in this session

### Selection and layer locking (Phase 2, partial)

- `Layer.locked` (optional). Older files and autosave data without the field
  behave as unlocked. The flag round-trips through autosave and `.lcomp` files
  because both spread the layer object.
- `$selectedLayerIds` holds the full selection. `$selectedLayerId` remains the
  primary layer, which the inspector edits. `selectLayer` sets both, so
  existing callers are unaffected.
- Shift, ⌘ or Ctrl-click in the layer list or on canvas adds or removes a layer.
  Dragging a multi-selection moves every layer by the primary's offset, and
  snapping is decided by the primary.
- Delete, nudge (arrow keys), duplicate and lock act on the whole selection.
  Arrange, style copy and paste, and the inspector act on the primary layer.
- A locked layer, or any layer inside a locked group, cannot be moved, nudged,
  deleted or cut. It is skipped by canvas hit testing, so clicks fall through to
  the layer beneath, and it can still be selected from the layer list.
- Duplicating a locked layer produces an unlocked copy.
- Undo and redo cover lock toggles and multi-layer nudges. A multi-layer nudge is
  one undo step.

Tests live in `src/store/__tests__/layers.test.ts`: 25 tests covering selection,
locking, lock-aware removal and nudging, duplicate and cut, and undo. Run them
with `npm test`.

## 3. Remaining work, in order

1. **Transforms (Phase 2).** Resize, rotate and flip handles on canvas. This
   needs a `rotation` and `flipped` field on `LayerLayout`, and the renderer and
   the `.icon` writer must be checked, because Icon Composer's format may not
   represent rotation. Requires a project format version bump.
2. **Multi-selection visuals.** Outlines for every selected layer, not just the
   primary. Copy and paste of multiple layers. An inspector summary when several
   layers are selected.
3. **Vector tools and typography (Phase 3).** Path layers with Bézier data,
   boolean operations, text layers. Path and text data need schema changes and a
   version bump.
4. **Image tools (Phase 3).** Per-layer adjustments in a worker or shader.
   Background removal needs a model decision: model size and whether it ships
   with the app or downloads on demand.
5. **Glass engine (Phase 4).** Make `fresnel` and `glare` real, or remove them.
   Add an environment-reflection term and a thickness model. Test presets
   (clear, dark, tinted, frosted, layered) against the shader output.
6. **Platforms and previews (Phase 5).** Android, Windows and favicon artboards
   with real dimensions and masks. Previews for each.
7. **Export center and brand workspace (Phase 6).** SVG and WebP output, batch
   export, naming templates, presets, export preview. Brand palettes and
   accessibility checks.
8. **Mobile, PWA and performance (Phase 7).** Touch gestures, pinch zoom, WebGL
   context-loss handling checks.
9. **Tests and hardening (Phase 8).** Browser-level tests for canvas interaction.

## 4. Verification status

- `npx tsc --noEmit`: passes.
- `npm test`: 25 tests pass.
- `npx vite build`: passes. The existing chunk-size warning is unchanged.
- Canvas and layer-list interaction has been checked by code review and type
  checks only. No browser was available in the build environment, so the
  pointer behaviour has not been exercised in a running browser. This should be
  the first check in the next session.
