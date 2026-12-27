# Sarvam AI Integration

All Sarvam AI requests run **exclusively on the backend** using `SARVAM_API_KEY` from `apps/backend/.env`. No key is ever bundled into the Flutter application.

## Currently Integrated & Live-Verified Models

### 1. Sarvam 105B (`sarvam-105b`)
- **Base URL:** `https://api.sarvam.ai/v2` (`SARVAM_API_BASE_URL`)
- **Module:** `apps/backend/src/modules/sarvam/sarvam.client.ts`, `sarvam.service.ts`
- **Used by:**
  - `POST /api/tasks/understand` & `POST /api/tasks/understand/voice` (`task-understanding.service.ts`)
  - `POST /api/tasks/:id/next-step` (`next-step.service.ts`)
  - `POST /api/sessions/:id/stuck` (`intervention.service.ts`, optional tailoring with deterministic fallback)
  - `POST /api/agent/understand` (legacy agent session flow)
- **Guardrails:** Explicit `max_tokens`, `reasoning_effort: 'none'`, strict Zod JSON validation, safe retries, anti-repetition checks on next-step generation, and zero invented exact deadlines for relative dates without times.

### 2. Saaras v4 (`saaras:v4`)
- **Base URL:** `https://api.sarvam.ai` (`SARVAM_REST_BASE_URL`)
- **Module:** `apps/backend/src/modules/saaras/saaras.client.ts`, `saaras.service.ts`
- **Used by:**
  - `POST /api/speech/transcribe` (inline voice input for progress recording, `"I'm stuck"`, and next-step clarification)
  - `POST /api/tasks/understand/voice` (voice task capture)
- **Limits & Privacy:** Default `5 MB` max audio size (`SAARAS_MAX_AUDIO_BYTES`); Flutter deletes temporary `.wav` clips inside `finally {}` immediately after upload.

### 3. Bulbul v3 (`bulbul:v3`)
- **Base URL:** `https://api.sarvam.ai` (`SARVAM_REST_BASE_URL`)
- **Module:** `apps/backend/src/modules/bulbul/bulbul.client.ts`, `bulbul.service.ts`
- **Default Speaker / Language:** `shubh` / `en-IN`
- **Used by:** `POST /api/speech/synthesize`, invoked on demand by Flutter `UnstuckSpeakButton` (never auto-plays; respects `LocalPrefs.spokenResponsesEnabled`).

## Evaluated / Not Integrated (Budget Discipline: 1,000 Credits)
- **Sarvam Prism:** Not integrated. With 7 blockers × 2 concrete strategies each in a single-user MVP, deterministic outcome-weighted ranking delivers 0ms latency, 0 credit spend, and 100% explainability.
- **Bulbul v4 Flash:** Not switched yet; `bulbul:v3` is verified and working smoothly.
- **Mayura / EmbeddingGemma 2 / Vision:** Not integrated; tracked as future enhancements once multi-user ownership and full localization are prioritized.
