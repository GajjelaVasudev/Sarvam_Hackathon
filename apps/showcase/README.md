# Unstuck Showcase Website

Static product launch showcase for **Unstuck — Get unstuck. Get moving.**

Preserves the approved Stitch visual design, Sora/Manrope typography, Electric Cyan & Deep Slate surfaces, interactive 3D phone stage, and animated voice orb while reflecting **real verified product capabilities**.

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

Outputs a clean static bundle to `apps/showcase/dist/` ready for Netlify, Vercel, GitHub Pages, or Render Static Sites.

## Structure

- `index.html` — Single-file showcase site with Tailwind styling, interactive 3D app stage, animated orb/aurora, APK build hub, Sarvam AI stack cards, and FAQ.
- `images/image_1.png` — Avatar image asset referenced inside the showcase phone mockups.
- `reference-screen.png` — Original full-page visual reference screenshot from the provided ZIP.
- `package.json` — Zero-dependency `dev` server and static `build` scripts.
