# Sarvam AI Usage Plan

> **Status:** Phase 1 client implemented in `apps/backend/src/modules/sarvam/`. Mocked tests verify client and endpoint behavior. Live API smoke test requires configuring `SARVAM_API_KEY` locally.
> Do **not** assume an exact remaining credit balance unless verified directly in the Sarvam AI dashboard (the chat completions API returns per-request token `usage`, not wallet balance).

## Selected Model & Rationale

- **Model ID:** `sarvam-105b` (configurable via `SARVAM_MODEL`)
- **Rationale:** Official flagship chat/reasoning model suited for structured extraction, blocker diagnosis, and short concrete first-action suggestions.
- **Alternative observed in docs:** `sarvam-105b-conversations` (32K context, aimed at low-latency dialogue / voice agents) — kept noted for potential later evaluation.

## Verified API Capabilities (from `docs.sarvam.ai`)

| Capability | Verified Detail |
| --- | --- |
| Endpoint (V2) | `POST https://api.sarvam.ai/v2/chat/completions` |
| Legacy Endpoint (V1) | `POST https://api.sarvam.ai/v1/chat/completions` |
| Authentication | `api-subscription-key` header (keys formatted `sk_...`) |
| Request Format | OpenAI-compatible JSON (`model`, `messages`, `temperature`, `max_tokens`, `stream`, `response_format`) |
| Structured Outputs | Supports `response_format: { type: "json_schema", json_schema: ... }` and `{ type: "json_object" }` |
| Context Window | `sarvam-105b`: 128K tokens (131,072); `sarvam-105b-conversations`: 32K tokens |
| Usage Reporting | Response includes `usage: { prompt_tokens, completion_tokens, total_tokens }` |
| Error Status Codes | `401`/`403` (auth), `402` (insufficient credits), `429` (rate limit, `Retry-After`), `500`/`503` (provider error/overload) |

*Note: Exact per-account rate limits, current promotional pricing, and exact credit deduction rules must be verified in your Sarvam AI account dashboard.*

## Estimated Request Usage

We have **1,000 Sarvam AI credits** to use carefully.

- **Connectivity check (`GET /api/diagnostics/sarvam`):** Minimal prompt (`"Reply with: OK"`), `max_tokens: 16`, `temperature: 0`.
- **Intention understanding (`POST /api/agent/understand`):** Concise system prompt + user intention (max 1,000 chars), `max_tokens: 400`, `temperature: 0.1`. Typical usage should be ~250–600 total tokens per call depending on prompt/output length.
- **Approximate pricing reported in docs:** Varies by token type (input vs. cached input vs. output/reasoning tokens); check the Sarvam dashboard billing page for current ₹/credit conversion rates.

## Credit Tracking Method

- Every successful completion in `SarvamClient` logs structured JSON containing `model`, `latencyMs`, and `usage` (`prompt_tokens`, `completion_tokens`, `total_tokens`) without logging secrets or raw keys.
- No automatic wallet balance endpoint is assumed; reconcile cumulative logged token usage against the Sarvam dashboard during testing and demo prep.

## Test Strategy

- **Automated tests (`npm test`):** Use mocked `fetch` responses exclusively. **Zero** real Sarvam credits are consumed during routine test runs.
- **Real API smoke test (`npm run smoke:sarvam`):** Separate opt-in script that runs one minimal connectivity check and one sample `understandIntention` call using the configured `SARVAM_API_KEY`.

## Optimization Opportunities

- Use deterministic Zod validation and ordinary TypeScript logic instead of calling Sarvam for input checks or formatting.
- Keep system prompts short and stable to maximize prompt clarity and potential prompt caching savings.
- Set tight `max_tokens` caps (`16` for diagnostics, `400` for `/api/agent/understand`).
- Avoid retrying non-retryable errors (`401`, `402`, `403`, `400`, `INVALID_MODEL_RESPONSE`).
- Keep `sarvam-105b` for reasoning/structured steps; evaluate `sarvam-105b-conversations` later if lower latency is needed.

## Remaining Information to Verify (Live Account)

- Confirm `SARVAM_API_KEY` authenticates cleanly against `POST https://api.sarvam.ai/v2/chat/completions`.
- Confirm `sarvam-105b` returns strict `json_schema` output reliably in live requests.
- Confirm exact credit deduction per `understand` request in the Sarvam dashboard.
- Confirm rate limits (RPM/TPM) assigned to the hackathon account.
- Re-evaluate STT and optional TTS in a later phase.
