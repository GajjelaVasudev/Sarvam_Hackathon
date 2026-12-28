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

## Deploying to Static Hosting

No backend is required to serve this website. Deploy `apps/showcase` with:
- **Root Directory:** `apps/showcase`
- **Build Command:** `npm run build`
- **Publish / Output Directory:** `dist`

Compatible with **Render Static Sites**, **Vercel**, **Netlify**, and **GitHub Pages**.

## APK Download Distribution

The primary **Download APK** button points directly to the GitHub Release asset:
`https://github.com/GajjelaVasudev/Sarvam_Hackathon/releases/download/v1.0.0/unstuck-v1.0.0-arm64.apk`

Before public launch, publish the **`v1.0.0`** GitHub Release on `GajjelaVasudev/Sarvam_Hackathon` and upload `apps/mobile/build/app/outputs/flutter-apk/unstuck-v1.0.0-arm64.apk` (`18.4 MB`, ARM64 release build connected to `https://unstuck-backend-bhux.onrender.com`).

## Structure

- `index.html` — Single-file showcase website.
- `images/image_1.png` — Avatar image asset used in showcase mockups.
- `reference-screen.png` — Original Stitch reference screenshot.
- `package.json` — Zero-dependency `dev` server and static `build` scripts.
