# Sarvam AI Usage Plan

> **Status:** Three Sarvam AI products are implemented in `apps/backend/` and **live-verified** against the real Sarvam API: `sarvam-105b`, `saaras:v4`, and `bulbul:v3`.
> Do **not** assume an exact remaining credit balance unless verified directly in the Sarvam AI dashboard.

## Three-Product Strategy (`SPEAK → UNDERSTAND → ACT`)

| Product | Model ID | Endpoint | Role in User Journey | Live Status |
| --- | --- | --- | --- | --- |
| **Sarvam 105B** | `sarvam-105b` | `POST https://api.sarvam.ai/v2/chat/completions` | Understand intention, detect blocker, propose grounded first action | **Live-verified** (Phase 1) |
| **Saaras (STT)** | `saaras:v4` | `POST https://api.sarvam.ai/speech-to-text` | Transcribe spoken student intentions (`multipart/form-data`, auto language detection) | **Live-verified** (Phase 2) |
| **Bulbul (TTS)** | `bulbul:v3` | `POST https://api.sarvam.ai/text-to-speech` | Speak interventions & first actions on demand (base64 audio for Flutter) | **Live-verified** (Phase 2) |

## Verified API Details (from `docs.sarvam.ai` + Live Smoke Checks)

### Sarvam 105B
- Auth: `api-subscription-key` header.
- Uses `reasoning_effort: "none"` for diagnostics (`max_tokens: 32`) and structured `understand` calls (`max_tokens: 512`) so reasoning tokens do not exhaust the output budget.
- Live check (Phase 1): connectivity `453ms` (20 tokens), `understand` `345ms` (363 tokens).

### Saaras (STT)
- Request: `multipart/form-data` with `file`, `model`, `mode` (`transcribe` | `translate` | `verbatim` | `translit` | `codemix`), optional `language_code`.
- Limits: max **30 seconds** per REST request; backend enforces `SAARAS_MAX_AUDIO_BYTES` (default 5 MB) and allowed audio MIME types.
- Supports 23 languages (22 official Indian languages + English) with automatic language detection.
- Live check (Phase 2): `438ms`, `languageCode: "en-IN"`, `languageProbability: 1`, exact transcript match on 51,926-byte WAV.

### Bulbul (TTS)
- Request: JSON `{ text, target_language_code, speaker, model, output_audio_codec, speech_sample_rate }`.
- Limits: max **2,500 characters** per REST request; 11 supported languages (`hi-IN`, `bn-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `mr-IN`, `or-IN`, `pa-IN`, `ta-IN`, `te-IN`, `en-IN`).
- Response: `{ request_id, audios: [base64String] }`.
- Live check (Phase 2): `1512ms`, returned 51,926-byte `wav` audio (`16000 Hz`, speaker `shubh`).

## Credit Management & Logging

- Budget: **1,000 Sarvam AI credits**.
- Automated tests (`npm test`) mock all three APIs (**0 credits consumed**).
- Bulbul TTS is called **only on demand** (`/api/speech/synthesize` or `/api/sessions/:id/speak`).
- Logs record metadata only (`model`, `latencyMs`, token `usage`, `bytes`, `charCount`, `languageCode`) — never API keys, audio bytes, or private transcript/text payloads.
- Reconcile exact credit usage against the Sarvam AI dashboard (no wallet balance endpoint is assumed).
