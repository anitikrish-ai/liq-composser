# Liquid Composer Studio upgrade: plan and status

This document records the codebase audit, what has been implemented against the
studio brief, and what remains. Start each session by reading it.

## 1. Audit of the existing codebase

The app is a Vite, React 19, Tailwind and Nanostores project with an Electron
wrapper. The glass renderer is WebGL2 (`src/engine/LiquidGlass.ts` and the GLSL
in `src/engine/shaders/`). `src/engine/IconRenderer.ts` composes layers, and
`src/engine/IconDocument.ts` reads and writes Icon Composer `.icon` documents.
Baseline before this upgrade: `tsc` clean, production build clean, no tests.

### Already implemented before this upgrade

- Layer tree with one level of groups, drag reordering, inline rename, duplicate,
  arrange, visibility, undo and redo with coalescing (`src/store/iconStore.ts`).
- Autosave to localStorage and IndexedDB, with versioned migration
  (`src/store/persistence.ts`).
- `.lcomp` project files: a ZIP holding `project.json` and original artwork
  (`src/engine/ProjectFile.ts`).
- Command palette, shortcut registry and shortcut overlay (`src/store/actions.ts`).
- Device preview for iOS, at real sizes, in light and dark, with the four
  appearances (`src/components/preview/DevicePreview.tsx`).
- Export: PNG at 256 to 4096 px, JPEG, ICO, `.icon` documents, appearance ZIPs,
  and Web/PWA and Android launcher bundles.
- Eyedropper where the browser supports it.
- Agent API, CLI and MCP server (`src/agent/`, `scripts/agent/`, `api/mcp.ts`).

### Gaps against the brief (state after this session)

| Brief section | Status |
| --- | --- |
| 1. Editor | Multi-select, locking, rotate, flip and corner resize now exist. Not yet: group-level resize handles, multi-selection outlines, rulers, user guides, artboards, infinite canvas, pinch zoom, smart alignment guides, copy and paste of several layers, and multi-layer transforms. |
| 2. Glass engine | Refraction, aberration, blur, frostiness, shadows and highlights exist. The unused `fresnel`, `glare` and `tint` fields were removed. Not yet: environment reflection, thickness model, separate roughness, material presets beyond the four appearances. The shader cannot be checked without a GPU here. |
| 3. Vector studio | Not started. The shape library offers basic shapes only. No Bézier paths, node editing, boolean operations, path outlining or compound paths. |
| 4. Typography | Not started. |
| 5. Image tools | Raster import works. Not yet: per-layer adjustments, background removal, masking, tracing. |
| 6. Icon platforms | iOS and watchOS only. Android, Windows, favicon and PWA are export-only. |
| 7. Export | PNG, JPEG, ICO, WebP and `.icon` exist. Not yet: SVG and PDF output, batch export with naming templates, export presets, pre-save preview of every asset. |
| 8. Brand workspace | Not started. |
| 9. Asset library | Not started. Shape presets only. |
| 10. Preview lab | iOS device preview only. Android, Windows, Dock, browser-tab and PWA previews are not started. |
| 11. Interface | Not reviewed in this pass. |
| 12. Browser-first | Core features run in the browser. Touch: pointer events only, no pinch. |
| 13. Performance | Tests now exist. No workers, no context-loss tests. |
| 14. Projects | Still `.lcomp` version 1. New fields are optional, so older files still open. Vector and text layers will need a version bump with migration. |

## 2. Implemented in this session

### Selection and layer locking

- `Layer.locked` is optional. Older files and autosave data without it behave as
  unlocked. The flag round-trips through autosave and `.lcomp` because both spread
  the layer object.
- `$selectedLayerIds` holds the whole selection. `$selectedLayerId` stays the
  primary layer, which the inspector edits.
- Shift, ⌘ or Ctrl-click in the layer list or on canvas adds or removes a layer.
  Dragging a multi-selection moves every layer by the primary's offset, and
  snapping is decided by the primary.
- Delete, nudge, duplicate and lock act on the whole selection. Arrange, style
  copy and paste, and the inspector act on the primary layer.
- A locked layer, or any layer in a locked group, can't be moved, nudged,
  deleted, cut, flipped or rotated. Canvas hit testing skips it, so clicks pass
  through, and it can still be selected from the list.
- Duplicating a locked layer makes an unlocked copy. ⇧⌘L toggles the lock.

### Rotation, flip and resize

- `LayerLayout` gained optional `rotation` (degrees, clockwise), `flipX` and
  `flipY`. Missing values mean no transform. The agent recipe schema accepts them.
- `src/engine/transform.ts` holds the pure maths: angle normalisation, the
  renderer's rotated bounds, handle geometry, pointer-driven scale and rotation,
  and the CSS transform for the selection outline. Its order matches the canvas
  transform stack.
- The renderer applies rotation and flip to the artwork in `buildContentCanvas`.
  Shadows, bevels and glass use the artwork, so they follow. The glass bounds use
  the rotated box. The shadow cache key includes the transform.
- Hit testing applies the same transform, so clicks land on a rotated layer.
- The selection outline uses the same transform.
- The selected artwork shows corner handles (resize) and a stalk handle (rotate).
  ⇧ snaps rotation to 15°. Drags listen on the window, so the pointer can leave.
- Inspector: rotation field (−180° to 180°) and Flip H and Flip V toggles.
- Shortcuts: ⇧H, ⇧V and ⇧R. Palette commands: flip, rotate 90°, reset.
- A fill-only layer (no artwork) is not rotated, because it has no artwork to turn.
- Rotation and flip do not appear in `.icon` documents, and the app says so when
  exporting one. `.lcomp` projects keep them. Whether Icon Composer can represent
  them is still open; this export does not write them.

### Export

- WebP joins PNG and JPEG in the export menu and the palette, at 1024 px. The
  export checks the returned MIME type, because some browsers silently return
  PNG for WebP. In that case it shows an error instead of saving a PNG named
  `.webp`.

## 2b. Added in the most recent session

- **Layer search.** A search box above the layer list filters layers by name,
  case-insensitively. Escape clears it. Reordering still uses the full tree.
- **Selection outlines.** Each selected layer that isn't being edited shows a
  dashed outline, so a multi-selection is visible on canvas.
- **Glass presets.** Five built-in starting points (Clear, Frosted, Dark,
  Layered, Chromatic) built from the glass controls the renderer already reads.
  Applied from the palette to the selected layers. Custom presets can be saved
  from a layer and reapplied. They are kept in `localStorage` for this browser
  only.
- **Colour maths and tokens.** `src/engine/color.ts` parses hex and hsl, computes
  WCAG contrast ratios and grades, and converts to OKLCH (checked against
  published reference values). "Export colour tokens" writes a W3C-style
  `.tokens.json` of every distinct colour in the document, with OKLCH and
  contrast in `$extensions`.
- **Project statistics.** A palette command summarises the layers, glass,
  locked, hidden and rotated items.

Limits of this session: the OKLCH readout is in the token export only, not in
the colour picker. Contrast is reported in the tokens and in the export message,
not in an interactive checker panel. Glass presets have not been judged by eye
against the shader.

## 2c. Added in the latest session

- **Drag and drop.** Images dropped anywhere in the window become layers. A drop
  on the icon centres the layer on the release point, and a multi-file drop is
  offset so the layers do not stack exactly. SVG, PNG, JPEG and WebP are
  accepted. Other files are refused with a message, not ignored.
- **Background removal, on device.** `src/engine/backgroundRemoval.ts` finds the
  background colour from the edges, then removes only the background that
  connects to the edge, so a same-coloured area enclosed by the subject survives.
  It refuses when the result would be nearly empty (over 92% removed), when the
  edges are already transparent, or when no edge colour matched. The browser
  wrapper computes the matte at up to 1600 px and stretches it over the full-size
  picture (up to 4096 px), so large logos keep their edges.
- **Persistence fix.** Persistence saves a layer's picture only when the layer
  first appears. A picture replaced in place, such as after background removal,
  is now written explicitly. Without this it would revert after a reload.

The background removal is classical image processing, not a neural model. It was
chosen because it runs with no download, no upload and no new dependency, and its
behaviour can be tested here. It will not cut out complex photographs. A model
could be added later, but it would need a licence check, a download size decision,
and a browser test. None of those are possible from this environment.

## 2d. Stability and quality pass

- **Pictures stay in step with storage.** Persistence used to save a layer's
  picture only when the layer first appeared. Now `src/store/assetSync.ts`
  compares each layer's picture with the last one saved. It rewrites a picture
  that was replaced in place, and it rewrites an older picture when undo brings
  it back. Writes run one at a time, so an older write can't finish last.
  Previously, undoing a background removal left the removed version in storage.
- **Background removal runs in a worker.** `src/engine/backgroundRemoval.worker.ts`
  holds the pure algorithm, and `src/engine/removalClient.ts` runs it in a Web
  Worker so large pictures don't freeze the editor. If workers are unavailable,
  or the worker fails, the work runs on the page instead. The worker is built as
  its own chunk.
- **Dead glass settings removed.** `fresnel`, `glare` and `tint` on the glass
  config were declared but never read. They are gone from the type. Files that
  still contain them still open, and the fields are dropped when a preset is saved.
  Add them back, with a shader implementation, if they are needed later.
- **No reordering while searching.** A search shows a filtered list, so dragging
  a layer is disabled until the search is cleared.
- **One quality gate.** `npm run check` runs the production build, which
  type-checks, and then the full test suite.

## 3. Verification

- `npx tsc --noEmit`: passes.
- `npm test`: 88 tests pass across the store (selection, locking, removal,
  nudging, duplicate, cut, bulk lock, rotation and flip, undo, glass presets),
  the transform maths, colour maths and tokens, project statistics, layer search,
  background removal and drop-point maths.
- `npm run build`: passes. The existing chunk-size warning is unchanged.
- Not verified: anything visual or interactive. No browser or GPU was available,
  so the renderer output for rotated and flipped artwork, the canvas handles, the
  hit-testing, and the glass shader are unchecked. Check these first in a browser.

## 4. Remaining work, in priority order

1. Browser check of section 2 (handles, rotated shading, hit testing, WebP). Fix
   anything found. Add a Playwright test for the canvas once a browser can run.
2. Multi-selection visuals: outlines for every selected layer, multi-layer copy
   and paste, and an inspector summary for multiple layers.
3. Glass engine: add Fresnel and glare to the shader if they are wanted (the
   fields were removed as unused). Add the environment-reflection term and the
   material presets.
4. Platforms and previews: Android, Windows and favicon artboards with real
   dimensions and masks, and a preview for each.
5. Export center: SVG and PDF output, batch export, naming templates and presets,
   and a pre-save preview of every asset.
6. Vector tools and typography: Bézier path layers, boolean operations, text
   layers. These change the layer schema, so they need a `.lcomp` version bump and
   migration.
7. Image tools: per-layer adjustments in a worker or shader, masking, tracing.
   Background removal exists but is classical, not learned. A learned model would
   need the licence, size and browser checks listed in section 2c.
8. Brand workspace and asset library.
9. Touch: pinch zoom and two-finger pan on the canvas. Zoom is currently stepped.
10. Interface review: resizable panels, collapsible sidebars, theme support.
