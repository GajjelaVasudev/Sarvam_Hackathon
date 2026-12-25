# Sarvam AI Usage Plan

> **Status:** Planned. No Sarvam AI API calls are implemented yet.
> Do **not** assume or rely on unverified API capabilities, model availability, rate limits, or pricing. Confirm all details against current Sarvam AI documentation and account access before implementation.

## Guiding Principle

Use Sarvam AI products wherever they provide genuine value to the student's six-step procrastination execution workflow—not as novelty add-ons.

## Planned Evaluation Areas

### 1. Model Evaluation
- Review currently available Sarvam AI models and endpoints once API access is confirmed.
- Evaluate candidates against our core workflow needs (structured reasoning, latency, reliability, multilingual/student-friendly phrasing where relevant, and cost).
- Document selected models and rationale in `DECISIONS.md` before locking them into backend code.

### 2. Speech-to-Text (STT)
- Evaluate Sarvam AI speech-to-text for low-friction voice input (e.g., allowing students to quickly capture their intention, describe why they are procrastinating, or record a restart note).
- Compare accuracy, latency, and audio format requirements during testing.

### 3. Optional Text-to-Speech (TTS)
- Treat text-to-speech as **optional**.
- Evaluate only if spoken guidance improves task initiation or reduces friction without slowing down the interaction.

## Credit & Usage Tracking

- Track API usage and credits from the first integration test onward.
- Log token/audio usage, request counts, and errors per workflow step where supported by API responses.
- Keep `SARVAM_API_KEY` strictly in environment variables (see `.env.example`).
- Avoid unnecessary repeated calls during development by testing with concise inputs and small test sets.

## Open Questions

- Exact Sarvam AI models and endpoints available to our hackathon account.
- Confirmed pricing, rate limits, and credit allocation.
- Language coverage requirements for our target student demo.
- Whether TTS adds enough value to include in the hackathon scope.
