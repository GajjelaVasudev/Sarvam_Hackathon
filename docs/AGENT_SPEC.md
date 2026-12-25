# Agent Specification

> **Status:** Pending detailed specification.
> This document outlines the initial responsibilities only. Detailed prompts, state transitions, input/output schemas (Zod), tool permissions, and failure-handling rules will be defined before backend implementation.

## Core Agent Responsibilities

The companion's agent workflow is structured around six responsibilities:

1. **Capture Intention**
   - Receive and clarify what the student intends to work on.
   - Normalize the intention into a structured task context.

2. **Diagnose Procrastination Blocker**
   - Understand *why* the student is procrastinating or hesitant to start/continue.
   - Avoid assuming the blocker without input from the user.

3. **Select Blocker-Specific Intervention**
   - Choose an intervention tailored to the diagnosed blocker.
   - Present the next concrete step clearly and keep friction low.

4. **Assist Task Execution**
   - Support the student in doing the actual work.
   - Invoke external integrations (e.g., Gmail API, Google Calendar API) only when useful and only with explicit user approval for state-changing actions.

5. **Verify Meaningful Progress**
   - Check that tangible progress was made toward the stated intention.
   - Distinguish between real progress and incomplete or stalled attempts.

6. **Preserve Restart Point**
   - Record what was accomplished, what remains, and the clearest next action so the student can resume later without losing momentum.

## Pending Details

- Exact state machine and handoff boundaries between the six responsibilities.
- Tool/integration contracts and approval gates.
- Structured output schemas validated with Zod.
- Guardrails and retry/fallback behavior.
- Evaluation criteria for each responsibility.
