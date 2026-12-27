# Unstuck

> **Get unstuck. Get moving.**

An AI-powered procrastination execution companion for students — built for the **Sarvam AI Year-End Hackathon 2026 (Track 5: Stop Procrastinating)**.

Most productivity apps fail students at the hardest moment: **starting and restarting**. They give you longer to-do lists, louder reminders, rigid Pomodoro timers, or generic motivational quotes. **Unstuck** focuses on the real execution loop:

```text
Understand intention → Identify blocker → Offer concrete intervention
→ Execute in focused sessions → Record real progress → Generate next step → Preserve restart point
```

---

## Features

| Area | Status | What Actually Works |
| --- | --- | --- |
| **Voice & Text Task Capture** | Implemented | Record audio (`16kHz` mono WAV) via Saaras v4 or type naturally; review and edit the Sarvam 105B draft before saving |
| **Blocker Diagnosis (7 categories)** | Implemented | `OVERWHELM`, `UNCERTAINTY`, `FEAR_PERFECTIONISM`, `DISTRACTION`, `LOW_ENERGY`, `BOREDOM`, `OTHER` |
| **Multi-Session Focus & Task Steps** | Implemented | Ordered `task_steps` (`009`/`010`), independent completion checkboxes (`Mark current step complete` vs `Mark entire task complete`), session ending never auto-completes parent task |
| **Intelligent Next-Step Generation** | Implemented | `POST /api/tasks/:id/next-step` reuses existing unfinished steps first, deduplicates via idempotency keys, rejects repeating completed work, and asks for clarification instead of inventing steps |
| **"I'm stuck" Mid-Session Help** | Implemented | Pinned control visible across Sessions 1, 2, 3+ even with long step descriptions; pauses timer safely without losing elapsed time |
| **Outcome-Based Learning Loop** | Implemented | Two concrete strategies per blocker persisted in `stuck_interventions`; shifts away from unhelpful approaches (`helped = 0`) and recalls helpful ones (`tried = 1, helped = 1`) |
| **Voice-First In-Session Controls** | Implemented | Reusable inline mic button (`UnstuckMicButton`) for progress recording, `"I'm stuck"` explanation, and next-step clarification |
| **Spoken AI Responses (TTS)** | Implemented | On-demand `UnstuckSpeakButton` via Sarvam Bulbul v3 (`"Hear intervention"`, `"Hear next step"`); never auto-plays and strictly respects `spokenResponsesEnabled` |
| **Profile & Settings** | Implemented | Editable display name, education info, short bio, local gallery avatar (`image_picker`, resized to `512px`), `Profile N/6` indicator, theme, focus duration, language, spoken responses, gentle nudges, privacy clear |
| **Google Calendar Integration** | Implemented | Isolated OAuth 2.0 (read-only), encrypted SQLite tokens, today/upcoming events, deterministic free-slot engine (`Asia/Kolkata`, buffers, working hours), slot-aware task recommendation |
| **Gmail Integration** | Implemented (Backend) | Isolated OAuth 2.0, encrypted SQLite tokens, search, obligation extraction, draft creation/edit/explicit-approval send with `SEND_UNKNOWN` reconciliation *(mobile inbox UI planned)* |
| **Multilingual Support** | Partial | English (`en-IN`): full UI + voice. Hindi, Telugu, Tamil, Kannada: voice STT/TTS & AI understanding supported *(live Telugu-English code-mixed understanding verified)*; full static UI translation pending |
| **Multi-User Auth** | Planned | Currently a single-user local SQLite MVP (`U-006`) |

---

## Application Demo

> **Demo Video:** *Placeholder — add your public YouTube / Drive / Loom demo recording link here once recorded.*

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

All Sarvam API calls run **exclusively on the Node.js backend**. No API key is ever shipped in Flutter.

| Product / Model | Status | Role in Unstuck | Backend Module / Endpoint |
| --- | --- | --- | --- |
| **Sarvam 105B** (`sarvam-105b`) | Live & verified | Task understanding, blocker detection, next-step generation, `"I'm stuck"` contextual tailoring | `sarvam.service.ts`, `task-understanding.service.ts`, `next-step.service.ts`, `intervention.service.ts` |
| **Saaras v4** (`saaras:v4`) | Live & verified | Speech-to-text transcription for task capture, progress notes, `"I'm stuck"` explanations, and next-step clarification | `saaras.client.ts`, `POST /api/speech/transcribe`, `POST /api/tasks/understand/voice` |
| **Bulbul v3** (`bulbul:v3`) | Live & verified | On-demand spoken playback of interventions and next steps (speaker default: `shubh`, codec: `mp3`) | `bulbul.client.ts`, `POST /api/speech/synthesize` |

**Evaluated but NOT integrated (to protect the 1,000-credit budget):**
- **Sarvam Prism:** Deterministic outcome-weighted ranking already provides 0ms latency, 0 credit cost, and 100% explainability for the 7×2 strategy library; retained deterministic selection + Sarvam 105B tailoring.
- **Bulbul v4 Flash / Mayura / EmbeddingGemma 2 / Vision:** Not integrated yet; tracked as future evaluation items in [docs/SARVAM_INTEGRATION.md](docs/SARVAM_INTEGRATION.md).

---

## Tech Stack

- **Mobile (`apps/mobile`):** Flutter (`3.50.4`), Dart (`^3.14.4`), `dio` (`^5.11.1`), `shared_preferences` (`^2.5.6`), `record` (`^7.2.0`), `audioplayers` (`^6.8.1`), `permission_handler` (`^13.1.1`), `path_provider` (`^2.1.7`), `image_picker` (`^1.2.4`), `url_launcher` (`^6.3.3`), `google_fonts` (`^9.0.0`).
- **Backend (`apps/backend`):** Node.js (`>=20`, `node:sqlite`), Express (`^4.21.2`), TypeScript (`^5.7.3`), Zod (`^3.24.2`), Helmet (`^8.0.0`), CORS (`^2.8.5`), dotenv (`^16.4.7`), `tsx` (`^4.19.2`).
- **Database:** SQLite (`./data/companion.sqlite`) with 11 reproducible, forward-only migrations (`001`–`011`).
- **Integrations:** Sarvam AI APIs (`105B`, `Saaras v4`, `Bulbul v3`), Google Calendar API v3 (OAuth 2.0 read-only), Gmail API (OAuth 2.0 with AES-256-GCM encrypted tokens).

---

## System Architecture

```mermaid
flowchart LR
  Mobile["Flutter Mobile App (Android)"]
  API["Express + TypeScript Backend"]
  DB[("SQLite (Migrations 001-011)")]
  Sarvam["Sarvam AI (105B · Saaras v4 · Bulbul v3)"]
  Google["Google APIs (Calendar · Gmail OAuth)"]

  Mobile -->|"HTTP/JSON (API_BASE_URL)"| API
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

### Voice Pipeline

```mermaid
sequenceDiagram
  participant User
  participant App as Flutter App
  participant API as Express Backend
  participant Saaras as Saaras v4 (STT)
  participant LLM as Sarvam 105B
  participant Bulbul as Bulbul v3 (TTS)

  User->>App: Tap mic & speak (explicit action)
  App->>API: Base64 WAV (temp file deleted immediately)
  API->>Saaras: Transcribe audio
  Saaras-->>API: Transcript + languageCode
  API->>LLM: Understand / generate next step / tailor intervention
  LLM-->>API: Strict Zod-validated JSON
  API-->>App: Structured response
  opt Spoken responses enabled & user taps Listen
    App->>API: POST /api/speech/synthesize
    API->>Bulbul: Synthesize MP3
    Bulbul-->>App: Base64 audio playback
  end
```

Deep dives:
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/DATABASE.md](docs/DATABASE.md)
- [docs/API_REFERENCE.md](docs/API_REFERENCE.md)
- [docs/SARVAM_INTEGRATION.md](docs/SARVAM_INTEGRATION.md)
- [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md)
- [docs/DEVELOPMENT_STATUS.md](docs/DEVELOPMENT_STATUS.md)

---

## Project Structure

```text
Sarvam_Hackathon/
├── apps/
│   ├── backend/
│   │   ├── src/
│   │   │   ├── config/          # Zod-validated env config
│   │   │   ├── db/              # SQLite database & migrations 001–011
│   │   │   ├── middleware/      # Validation & centralized error handling
│   │   │   ├── modules/         # sarvam, saaras, bulbul, agent, calendar, gmail, recommendations, sessions, tasks
│   │   │   ├── routes/          # Express routers
│   │   │   ├── app.ts
│   │   │   └── server.ts
│   │   └── tests/               # 28 test suites (120 automated tests)
│   └── mobile/
│       ├── lib/
│       │   ├── app/theme/       # Approved Unstuck Cyan tokens, Sora & Manrope
│       │   ├── core/            # ApiClient, models, services, LocalPrefs, shared widgets
│       │   └── features/        # splash_onboarding, home, capture, review, focus, restart, tasks, profile
│       └── test/                # 38 automated widget & unit tests
├── design/stitch/screens/       # Approved Stitch UI exports (13 canonical screens)
├── docs/                        # Deep technical documentation
├── .env.example                 # Placeholder environment variables (no secrets)
├── README.md
└── LICENSE                      # MIT License
```

---

## Local Setup & Running

### Prerequisites
- Node.js `>=20` and npm
- Flutter `3.50+` & Android SDK (for physical device / emulator builds)
- A Sarvam AI API key (optional for running mocked automated tests; required for live AI/voice)

### 1. Backend

```powershell
cd apps/backend
npm install
# Copy .env.example to .env and set SARVAM_API_KEY (plus optional Google OAuth keys)
npm run typecheck
npm test
npm run dev
```

The backend runs on `http://localhost:3000` and applies SQLite migrations `001`–`011` automatically on boot.

### 2. Mobile (Android — USB-Forwarded Physical Device)

```powershell
cd apps/mobile
flutter pub get
flutter analyze --no-fatal-infos
flutter test --concurrency=1

# Forward backend port over USB and build ARM64 debug APK
adb reverse tcp:3000 tcp:3000
flutter build apk --debug --target-platform android-arm64 --dart-define=API_BASE_URL=http://127.0.0.1:3000
adb install -r build/app/outputs/flutter-apk/app-debug.apk
```

---

## Testing & Validation Status

| Check | Result | Notes |
| --- | --- | --- |
| Backend `npm run typecheck` | Pass | 0 TypeScript errors |
| Backend `npm test` | **120 / 120 pass** | 28 suites (SQLite migrations, lifecycle, next-step, interventions, learning loop, Gmail/Calendar OAuth, Sarvam clients) |
| Flutter `flutter analyze --no-fatal-infos` | Pass | 0 errors, 0 warnings |
| Flutter `flutter test --concurrency=1` | **38 / 38 pass** | Includes Sessions 1/2/3 `"I'm stuck"` visibility, independent step/task completion, `LocalPrefs` persistence |
| Live Sarvam API | Verified | Tested live against `Sarvam 105B` (next-step, `"I'm stuck"`, Telugu-English understanding), `Saaras v4`, and `Bulbul v3` |
| Physical Android Device | APK Installed | USB-forwarded ARM64 debug APK installed on `10BG5A08PR007J7` |

---

## Security, Privacy & Known Limitations

- **Secrets stay on backend:** `SARVAM_API_KEY`, OAuth client secrets, and AES-256-GCM encrypted Google tokens never reach Flutter.
- **Explicit voice capture:** No background listening; temporary `.wav` clips are deleted immediately inside `finally {}` after transcription.
- **Local single-user MVP:** Multi-user authentication and per-user data isolation are not yet implemented (`U-006`).
- **Partial localization:** Non-English languages support voice STT/TTS and AI understanding; full static UI string translation is pending.
- **Gmail mobile UI:** Backend OAuth, search, draft, approval, and reconciliation routes are complete; mobile inbox browsing UI is planned.

---

## License

Licensed under the [MIT License](LICENSE) — Copyright (c) 2026 Sarvam Hackathon Team.
