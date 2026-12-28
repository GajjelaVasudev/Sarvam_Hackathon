# Unstuck Showcase Website

Static product showcase for **Unstuck — Get unstuck. Get moving.**

Preserves the Stitch visual design, Sora/Manrope typography, Electric Cyan & Deep Slate surfaces, interactive 3D phone stage, animated voice orb, and aurora waves while presenting **verified Unstuck features** and a **direct consumer Android APK download flow**.

## Run Locally

```powershell
cd apps/showcase
npm run dev
```

Open `http://localhost:4173`.

## Production Build

```powershell
cd apps/showcase
npm run build
```

Outputs a self-contained static bundle to `apps/showcase/dist/`:
- `dist/index.html`
- `dist/images/image_1.png`

## Deploying to GitHub Pages

This repository includes an automated GitHub Actions workflow at `.github/workflows/deploy-showcase.yml` that builds `apps/showcase/` and deploys `apps/showcase/dist/` using the official GitHub Pages Actions.

### One-Time Repository Setup

1. Open the repository on GitHub and go to **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Push to `main` (or trigger **Deploy Showcase to GitHub Pages** manually from the **Actions** tab via `workflow_dispatch`).

Once deployed, the showcase is served at:
`https://gajjelavasudev.github.io/Sarvam_Hackathon/`

### Workflow Details

- Builds only `apps/showcase/` using Node.js 22 and `npm run build` (no `npm install` or `npm ci` is needed because `apps/showcase` has zero dependencies and no lockfile).
- Uses the minimum required permissions (`contents: read`, `pages: write`, `id-token: write`) and the `github-pages` deployment environment.
- Uploads only `apps/showcase/dist/` (`index.html` and `images/image_1.png`) and verifies no `.apk` files are included in the artifact.
- All local asset paths (`images/image_1.png`), hash navigation links (`#app-screens`, `#voice-ai`, etc.), and the inline SVG favicon work under the `/Sarvam_Hackathon/` repository subpath.

## Deploying to Other Static Hosts

No backend is required to serve this website. Deploy `apps/showcase` with:
- **Root Directory:** `apps/showcase`
- **Build Command:** `npm run build`
- **Publish / Output Directory:** `dist`

Also compatible with **Render Static Sites**, **Vercel**, and **Netlify**.

## APK Download Distribution

The primary **Download APK** button points directly to the GitHub Release asset:
`https://github.com/GajjelaVasudev/Sarvam_Hackathon/releases/download/v1.0.0/unstuck-v1.0.0-arm64.apk`

Before public launch, publish the **`v1.0.0`** GitHub Release on `GajjelaVasudev/Sarvam_Hackathon` and upload `apps/mobile/build/app/outputs/flutter-apk/unstuck-v1.0.0-arm64.apk` (`18.4 MB`, ARM64 release build connected to `https://unstuck-backend-bhux.onrender.com`).

## Structure

- `index.html` — Single-file showcase website.
- `images/image_1.png` — Avatar image asset used in showcase mockups.
- `reference-screen.png` — Original Stitch reference screenshot.
- `package.json` — Zero-dependency `dev` server and static `build` scripts.
