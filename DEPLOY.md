# Deploying Liquid Composer

## Make sure the new code is what gets deployed

- Deploy from the folder extracted from the latest package (Phase 7 or later).
  The original repository does not contain the new features.
- If the project is connected to Git (for example GitHub), commit and push these
  changes to the branch Vercel builds from. Vercel builds only what is pushed.
- In the Vercel project settings, check that **Root Directory** is the folder that
  contains `package.json`, that the build command is `npm run build`, and that the
  output directory is `dist`.

## Check the deployed site

1. Open the site and select an image layer. The right-hand inspector should show
   **Artwork tools** (Remove background) and **Glass presets**.
2. If those are missing, reload with a hard refresh (Ctrl+Shift+R, or Cmd+Shift+R
   on a Mac), or open the site in a private window. The app caches its files with
   a service worker. A new version takes effect after one reload.
3. The command palette (the toolbar button, or Ctrl/Cmd+K) lists every action,
   including the new ones.

## Background removal runs on the device

Nothing is uploaded. The picture is processed in the browser, using a Web Worker.
If workers are blocked, it runs on the page instead, which is slower on large
pictures.
