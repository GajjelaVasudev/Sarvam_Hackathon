# Unstuck

> **Get unstuck. Get moving.**

An AI-powered procrastination execution companion for students — built for the **Sarvam AI Year-End Hackathon 2026 (Track 5: Stop Procrastinating)**.

Most productivity apps fail students at the hardest moment: **starting and restarting**. They give you longer to-do lists, louder reminders, rigid Pomodoro timers, or generic motivational quotes. **Unstuck** focuses on the real execution loop:

```text
Understand intention → Identify blocker → Offer concrete intervention
→ Execute in focused sessions → Record real progress → Generate next step → Preserve restart point
```

---

## Live Links

- **Showcase Website (GitHub Pages):** https://gajjelavasudev.github.io/Sarvam_Hackathon/
- **The Unstuck Film (Narrated Product Ad):** https://drive.google.com/file/d/1A9PnLOF-Y91Nrstgr0-BPNpQ-1VCPDpG/view?usp=sharing
- **Android APK (GitHub Release `v1.0.0`, ARM64, `18.4 MB`):** https://github.com/GajjelaVasudev/Sarvam_Hackathon/releases/download/v1.0.0/unstuck-v1.0.0-arm64.apk
- **Hosted Backend API (Render Free Tier):** https://unstuck-backend-bhux.onrender.com (health check: `/health`)

---

## Features

| Area | Status | What Actually Works |
| --- | --- | --- |
| **Voice & Text Task Capture** | Implemented | Record audio (`16kHz` mono WAV) via Saaras v4 or type naturally; review and edit the Sarvam 105B draft before saving |
| **Blocker Diagnosis (7 categories)** | Implemented | `OVERWHELM`, `UNCERTAINTY`, `FEAR_PERFECTIONISM`, `DISTRACTION`, `LOW_ENERGY`, `BOREDOM`, `OTHER` |
| **Multi-Session Focus & Task Steps** | Implemented | Ordered `task_steps` (`009`/`010`), independent completion checkboxes (`Mark current step complete` vs `Mark entire task complete`), session ending never auto-completes the parent task |
| **Intelligent Next-Step Generation** | Implemented | `POST /api/tasks/:id/next-step` reuses existing unfinished steps first, deduplicates via idempotency keys, avoids repeating completed work, and asks for clarification instead of inventing steps |
| **"I'm stuck" Mid-Session Help** | Implemented | Pinned control visible across Sessions 1, 2, 3+ even with long step descriptions; pauses timer safely without losing elapsed time |
| **Outcome-Based Learning Loop** | Implemented | Two concrete strategies per blocker persisted in `stuck_interventions`; shifts away from unhelpful approaches (`helped = 0`) and recalls helpful ones (`tried = 1, helped = 1`) |
| **Voice-First In-Session Controls** | Implemented | Reusable inline mic button (`UnstuckMicButton`) for progress recording, `"I'm stuck"` explanation, and next-step clarification |
| **Spoken AI Responses (TTS)** | Implemented | On-demand `UnstuckSpeakButton` via Sarvam Bulbul v3 (`"Hear intervention"`, `"Hear next step"`); never auto-plays and strictly respects `spokenResponsesEnabled` |
| **Profile & Settings** | Implemented | Editable display name, education info, short bio, local gallery avatar (`image_picker`, resized to `512px`), `Profile N/6` indicator, theme, focus duration, language, spoken responses, gentle nudges, privacy clear |
| **Google Calendar Integration** | Implemented | Isolated OAuth 2.0 (read-only), encrypted SQLite tokens, today/upcoming events, deterministic free-slot engine (`Asia/Kolkata`, buffers, working hours), slot-aware task recommendation |
| **Gmail Integration** | Implemented (Backend) | Isolated OAuth 2.0, encrypted SQLite tokens, search, obligation extraction, draft creation/edit/explicit-approval send with `SEND_UNKNOWN` reconciliation *(mobile inbox UI planned)* |
| **Product Showcase Website** | Implemented | Static launch site (`apps/showcase/`) with 3D interactive phone stage, animated voice orb, **The Unstuck Film**, and direct GitHub Releases APK download deployed via GitHub Pages |
| **Multilingual Support** | Partial | English (`en-IN`): full UI + voice. Hindi, Telugu, Tamil, Kannada: voice STT/TTS & AI understanding supported *(live Telugu-English code-mixed understanding verified)*; full static UI translation pending |
| **Multi-User Auth** | Planned | Currently a single-user MVP (`account_id = 'default'`) |

---

## Application Demo

- **Narrated Product Film:** [Watch The Unstuck Film on Google Drive](https://drive.google.com/file/d/1A9PnLOF-Y91Nrstgr0-BPNpQ-1VCPDpG/view?usp=sharing) (also embedded in the [showcase website](https://gajjelavasudev.github.io/Sarvam_Hackathon/#product-film)).

### Primary Demo Scenario: DBMS Placement Preparation

A repeatable end-to-end journey using real SQLite state and live Sarvam APIs:
1. Student captures: *"I need to prepare for my DBMS placement interview. I have studied normalization but I'm confused about transactions."*
2. Sarvam 105B extracts the task, detects **`UNCERTAINTY`**, avoids inventing exact deadlines, and proposes a concrete first step.
3. Student starts **Session 1**, taps **`"I'm stuck"`** (voice or text), gets a tailored intervention, and resumes the **same** session.
4. Student finishes Session 1, records actual topics listed, checks **"Mark current step complete"** (parent task stays **`IN_PROGRESS`**).
5. Student taps **"Suggest next step"** → Sarvam 105B generates a distinct next step grounded in the recorded topics (reused idempotently on retry).
6. Student starts **Session 2** linked to Step 2, sees **`"I'm stuck"`** pinned cleanly above the bottom dock, optionally hears the intervention/next step via Bulbul v3, and explicitly marks the parent task done only when finished.

See [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md) for step-by-step setup and recovery notes.

### Design Screenshots (Approved Stitch Reference Screens)

| Home Dashboard | Voice & Text Capture | Task Review | Focus Session |
| :---: | :---: | :---: | :---: |
| ![Home](design/stitch/screens/01_unstuck_home_dashboard/screen.png) | ![Capture](design/stitch/screens/02_voice_text_capture/screen.png) | ![Review](design/stitch/screens/03_task_understanding_review/screen.png) | ![Focus](design/stitch/screens/04_focus_session/screen.png) |

| Progress & Restart | Task Management | Profile & Preferences | Onboarding |
| :---: | :---: | :---: | :---: |
| ![Restart](design/stitch/screens/05_progress_restart/screen.png) | ![Tasks](design/stitch/screens/06_task_management/screen.png) | ![Profile](design/stitch/screens/07_profile_preferences/screen.png) | ![Onboarding](design/stitch/screens/09_onboarding_flow_1_3/screen.png) |

---

## Sarvam AI Products & Models Used

All Sarvam API calls run **exclusively on the Node.js backend**. No API key is ever shipped in Flutter or the showcase website.

| Product / Model | Status | Role in Unstuck | Backend Module / Endpoint |
| --- | --- | --- | --- |
| **Sarvam 105B** (`sarvam-105b`) | Live & verified | Task understanding, blocker detection, next-step generation, `"I'm stuck"` contextual tailoring | `sarvam.service.ts`, `task-understanding.service.ts`, `next-step.service.ts`, `intervention.service.ts` |
| **Saaras v4** (`saaras:v4`) | Live & verified | Speech-to-text transcription for task capture, progress notes, `"I'm stuck"` explanations, and next-step clarification | `saaras.client.ts`, `POST /api/speech/transcribe`, `POST /api/tasks/understand/voice` |
| **Bulbul v3** (`bulbul:v3`) | Live & verified | On-demand spoken playback of interventions and next steps (speaker default: `shubh`, codec: `mp3`) | `bulbul.client.ts`, `POST /api/speech/synthesize` |

---

## Tech Stack

- **Mobile (`apps/mobile/`):** Flutter (`3.50.4`), Dart (`^3.14.4`), `dio`, `shared_preferences`, `record`, `audioplayers`, `permission_handler`, `path_provider`, `image_picker`, `url_launcher`, `google_fonts`.
- **Backend (`apps/backend/`):** Node.js (`22.14.0`, `node:sqlite`), Express (`^4.21.2`), TypeScript (`^5.7.3`), Zod (`^3.24.2`), Helmet (`^8.0.0`), CORS (`^2.8.5`), dotenv (`^16.4.7`), `tsx` (`^4.19.2`).
- **Showcase (`apps/showcase/`):** Zero-dependency static HTML/Tailwind website built to `dist/` and deployed via GitHub Actions to GitHub Pages.
- **Database:** SQLite with 11 reproducible, forward-only migrations (`001`–`011`).
- **Hosting:** Render Free Tier (`render.yaml`) for the backend; GitHub Pages (`.github/workflows/deploy-showcase.yml`) for the showcase website; GitHub Releases for Android APK distribution.
- **External Integrations:** Sarvam AI (`105B`, `Saaras v4`, `Bulbul v3`), Google Calendar API v3 (OAuth 2.0 read-only), Gmail API (OAuth 2.0 with AES-256-GCM encrypted tokens).

---

## System Architecture

```mermaid
flowchart LR
  Mobile["Flutter Mobile App (Android)"]
  Showcase["Showcase Website (GitHub Pages)"]
  API["Express + TypeScript Backend (Render)"]
  DB[("SQLite (Migrations 001-011)")]
  Sarvam["Sarvam AI (105B · Saaras v4 · Bulbul v3)"]
  Google["Google APIs (Calendar · Gmail OAuth)"]

  Mobile -->|"HTTP/JSON (API_BASE_URL)"| API
  Showcase -->|"APK Download (GitHub Releases)"| Mobile
  API --> DB
  API --> Sarvam
  API --> Google
```

### Multi-Session Task & Intervention Learning Loop

```mermaid
flowchart TD
  Capture["Voice / Text Capture"] --> Understand["Sarvam 105B Task Understanding"]
  Understand --> Review["Review & Confirm Task"]
  Review --> S1["Start Session N (auto-links task_step)"]
  S1 --> Stuck{"Stuck mid-session?"}
  Stuck -->|"Yes"| Diagnose["Blocker Diagnosis + Outcome-Weighted Strategy"]
  Diagnose --> Outcome["Record tried / helped in stuck_interventions"]
  Outcome --> S1
  S1 --> End["End Session (default: markTaskDone = false)"]
  End --> StepCheck{"Current step done?"}
  StepCheck --> Next["POST /api/tasks/:id/next-step (reuse or Sarvam 105B)"]
  Next --> Restart["Progress & Restart Screen"]
  Restart -->|"Start next session"| S1
```

Deep dives:
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/DATABASE.md](docs/DATABASE.md)
- [docs/API_REFERENCE.md](docs/API_REFERENCE.md)
- [docs/SARVAM_INTEGRATION.md](docs/SARVAM_INTEGRATION.md)
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- [docs/SECURITY_PRIVACY.md](docs/SECURITY_PRIVACY.md)
- [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md)

---

## Repository Structure

```text
Sarvam_Hackathon/
├── .github/workflows/
│   └── deploy-showcase.yml      # GitHub Pages deployment for apps/showcase/
├── apps/
│   ├── backend/
│   │   ├── src/                 # Express routers, SQLite migrations 001–011, Sarvam/Gmail/Calendar modules
│   │   └── tests/               # 29 test suites (122 automated tests)
│   ├── mobile/
│   │   ├── lib/                 # Flutter app (theme, core API/services, 8 feature modules)
│   │   └── test/                # 38 automated widget & unit tests
│   └── showcase/                # Static product showcase website & GitHub Pages README
├── design/stitch/screens/       # Approved Stitch UI exports (13 canonical screens)
├── docs/                        # Architecture, API, DB, deployment, security, and demo docs
├── render.yaml                  # Render Free Tier blueprint for apps/backend
├── .env.example                 # Placeholder environment variables (no secrets)
├── README.md
└── LICENSE                      # MIT License
```

---

## Local Development & Builds

### Prerequisites
- Node.js `22.x` and npm
- Flutter `3.50+` & Android SDK (for building the Android app)
- A Sarvam AI API key (optional for mocked automated tests; required for live AI/voice)

### 1. Backend (`apps/backend/`)

```bash
cd apps/backend
npm install
# Copy .env.example to .env and configure SARVAM_API_KEY (plus optional Google OAuth keys)
npm run typecheck
npm test
npm run dev
```

Runs on `http://localhost:3000` and applies SQLite migrations `001`–`011` automatically on startup.

### 2. Mobile (`apps/mobile/`)

```bash
cd apps/mobile
flutter pub get
flutter analyze --no-fatal-infos
flutter test --concurrency=1

# Production ARM64 release APK pointing to hosted Render backend
flutter build apk --release --target-platform android-arm64 --dart-define=API_BASE_URL=https://unstuck-backend-bhux.onrender.com

# Local development over USB (adb reverse)
adb reverse tcp:3000 tcp:3000
flutter build apk --debug --target-platform android-arm64 --dart-define=API_BASE_URL=http://127.0.0.1:3000
```

### 3. Showcase Website (`apps/showcase/`)

```bash
cd apps/showcase
npm run dev    # http://localhost:4173
npm run build  # Outputs dist/index.html and dist/images/image_1.png
```

---

## Backend Deployment Overview

The backend is deployed on **Render Free Tier** via [`render.yaml`](render.yaml):
- **URL:** `https://unstuck-backend-bhux.onrender.com`
- **Runtime:** Node.js `22.14.0`, root directory `apps/backend`
- **Build command:** `npm ci --include=dev && npm run build` (installs TypeScript declaration dependencies even when `NODE_ENV=production`)
- **Health check:** `GET /health`
- **Storage:** Ephemeral temporary SQLite at `/tmp/unstuck/companion.sqlite` when `NODE_ENV=production` and no `SQLITE_DB_PATH` is provided.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for environment variable configuration and hosting details.

---

## Security, Privacy & Honest Limitations

- **Secrets stay on backend:** `SARVAM_API_KEY`, OAuth client secrets, and AES-256-GCM encrypted Google tokens never reach Flutter or the showcase website.
- **Explicit voice capture:** No background listening; temporary audio clips are deleted immediately after transcription.
- **Hackathon demo hosting limitations (Render Free Tier):**
  - Free-tier instances sleep after inactivity, causing noticeable cold-start latency on the first request (handled with tuned timeouts and retry UI in Flutter).
  - SQLite storage at `/tmp/unstuck/companion.sqlite` is **ephemeral** — server-side tasks, sessions, steps, intervention history, and OAuth connections may reset after restarts or redeployments. Do not store sensitive real personal data on the demo deployment.
- **Single-user MVP:** Multi-user authentication and per-user data isolation are not yet implemented.
- **Partial localization:** Non-English languages support voice STT/TTS and AI understanding; full static UI string translation is pending.
- **Gmail mobile UI:** Backend OAuth, search, draft, approval, and reconciliation routes are implemented; mobile inbox browsing UI is planned.

---

## License

Licensed under the [MIT License](LICENSE) — Copyright (c) 2026 Sarvam Hackathon Team.
