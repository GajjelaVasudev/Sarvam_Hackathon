# Unstuck Showcase Website

Static product launch website for **Unstuck — Get unstuck. Get moving.**

Preserves the Stitch visual design, Sora/Manrope typography, Electric Cyan & Deep Slate surfaces, interactive 3D phone stage, animated voice orb, and aurora lighting — now featuring **The Unstuck Film** (narrated product advertisement) and a **direct consumer Android APK download flow**.

## Live Website

- **GitHub Pages:** `https://gajjelavasudev.github.io/Sarvam_Hackathon/`
- **Product Film (Google Drive):** `https://drive.google.com/file/d/1A9PnLOF-Y91Nrstgr0-BPNpQ-1VCPDpG/view?usp=sharing`
- **Hosted Backend API (Render):** `https://unstuck-backend-bhux.onrender.com`

## Run Locally

```bash
cd apps/showcase
npm run dev
```

Open `http://localhost:4173`.

## Production Build

```bash
cd apps/showcase
npm run build
```

Outputs a self-contained static bundle to `apps/showcase/dist/`:
- `dist/index.html`
- `dist/images/image_1.png`

No `npm install` or `npm ci` is needed because `apps/showcase` is a zero-dependency Node build (not Vite).

## Product Film Integration

The **The Unstuck Film** section (`#product-film`) embeds the narrated product advertisement using the official Google Drive preview URL:
`https://drive.google.com/file/d/1A9PnLOF-Y91Nrstgr0-BPNpQ-1VCPDpG/preview`

- No video binary is stored in the repository or copied into `dist/`.
- No autoplay with sound is triggered.
- Includes a subtle loading state, a fullscreen control for the cinema frame, an `onerror` fallback overlay, and a direct **Open in Drive** link for browsers or privacy extensions that restrict embedded Google Drive players.

## Deploying to GitHub Pages

Automated deployment is configured in `.github/workflows/deploy-showcase.yml`:

1. In GitHub, open **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Push changes under `apps/showcase/` to `main`, or trigger **Deploy Showcase to GitHub Pages** manually from the **Actions** tab (`workflow_dispatch`).

Workflow details:
- Builds only `apps/showcase/` with Node.js 22 and `npm run build`.
- Uses minimum required permissions (`contents: read`, `pages: write`, `id-token: write`) and the `github-pages` deployment environment.
- Verifies that no `.apk` files are included in `apps/showcase/dist/`.
- Uploads `apps/showcase/dist/` via the official GitHub Pages Actions.
- All local asset paths (`images/image_1.png`), hash anchors (`#app-screens`, `#product-film`, `#voice-ai`, etc.), and the inline SVG favicon resolve cleanly under `/Sarvam_Hackathon/`.

## APK Download Distribution

The **Download APK** button points directly to the GitHub Release asset:
`https://github.com/GajjelaVasudev/Sarvam_Hackathon/releases/download/v1.0.0/unstuck-v1.0.0-arm64.apk`

- **Version:** `1.0.0`
- **Platform:** Android (`ARM64`, APK format)
- **Size:** `18.4 MB`
- **Backend:** Configured to connect to `https://unstuck-backend-bhux.onrender.com`

Publish the **`v1.0.0`** GitHub Release and attach `unstuck-v1.0.0-arm64.apk` so visitors receive a live download.

## Structure

- `index.html` — Single-file showcase website.
- `images/image_1.png` — Avatar image asset used in showcase mockups.
- `reference-screen.png` — Original Stitch reference screenshot.
- `package.json` — Zero-dependency `dev` server and static `build` scripts.
