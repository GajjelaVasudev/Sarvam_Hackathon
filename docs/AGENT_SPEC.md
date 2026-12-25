# Agent Specification

> **Status:** Phase 2 intelligence engine, deterministic intervention policy, and execution state machine implemented in `apps/backend/src/modules/agent/`. External Gmail/Calendar tool execution and database persistence are deferred to later phases.

## Core Product Loop

`SPEAK (Saaras) → UNDERSTAND (Sarvam 105B) → ACT (Deterministic Policy + Optional Bulbul TTS)`

## Core Agent Responsibilities

1. **Capture Intention** — Accept typed or Saaras-transcribed student intentions (`source: 'text' | 'voice'`).
2. **Understand & Diagnose Blocker** — Use `sarvam-105b` (strict `json_schema` + Zod validation) to extract:
   - `task` (concise task description)
   - `blocker` (`OVERWHELM`, `UNCERTAINTY`, `FEAR_PERFECTIONISM`, `BOREDOM`, `LOW_ENERGY`, `DISTRACTION`, `OTHER`)
   - `confidence` (`0..1` or `null` — never fabricated)
   - `reason` (evidence grounded in user input)
   - `clarificationNeeded` / `clarificationQuestion`
   - `suggestedFirstAction`
3. **Select Blocker-Specific Intervention (Deterministic Code)** — The LLM interprets the situation; `intervention.policy.ts` owns strategy selection:
   - `OVERWHELM` → `MICRO_SLICE`
   - `UNCERTAINTY` → `CLARIFY_BY_DRAFTING`
   - `FEAR_PERFECTIONISM` → `UGLY_FIRST_DRAFT`
   - `BOREDOM` → `SHORT_TIMEBOX`
   - `LOW_ENERGY` → `LOW_FRICTION_PREP`
   - `DISTRACTION` → `FRICTION_RESET`
   - `OTHER` → `GENTLE_FIRST_STEP`
4. **First-Action Quality Guardrails** — Every proposed first action is checked deterministically to:
   - start with a clear concrete verb
   - name a specific object/target (minimum 4 words)
   - stay concise (≤ 220 chars)
   - avoid generic motivational phrases
   If an LLM action fails checks, a deterministic blocker-specific fallback action is used.
5. **Clarification Policy** — Ask **at most one** useful clarification question per session. Blocker hypotheses are always correctable (`POST /api/sessions/:id/correct-blocker`) and never block the student from starting.
6. **Execution State Machine** — Deterministic lifecycle in `session.state-machine.ts`:
   `CAPTURED → UNDERSTANDING → CLARIFYING → ACTION_OFFERED → WORKING → CHECKING → DONE / PARKED`
   Preserves `originalIntention`, `blockerCorrections`, `completedWork`, `parkReason`, and `nextAction`.

## Remaining Details (Later Phases)

- Persistent database backing for `InMemorySessionStore`.
- Gmail and Google Calendar execution tools with explicit approval gates.
- Progress verification beyond user-reported entries.
