# Unstuck Hackathon Demo Guide

## Scenario: Student Preparing for DBMS Placements

This demo runs end-to-end against real SQLite persistence and live Sarvam AI APIs (`105B`, `Saaras v4`, `Bulbul v3`).

### Prep Checklist
1. Ensure `apps/backend/.env` has a valid `SARVAM_API_KEY`.
2. Start backend:
   ```powershell
   cd apps/backend
   npm run dev
   ```
3. Confirm `GET http://127.0.0.1:3000/health` returns `status: "ok"`.
4. Connect Android device over USB and forward port:
   ```powershell
   adb reverse tcp:3000 tcp:3000
   ```
5. Open **Unstuck** (built with `--dart-define=API_BASE_URL=http://127.0.0.1:3000`).

### Exact Demo Sequence (~3 minutes)
1. **Capture (Voice or Text):** Say or type *"I need to prepare for my DBMS placement interview. I have studied normalization but I'm confused about transactions."*
   - Show Sarvam 105B identifying **`UNCERTAINTY`**, keeping `dueAt` ambiguous, and suggesting a concrete first step.
2. **Confirm & Start Session 1:** Tap **Confirm & Start Focus**. Backend auto-creates Step 1 in `task_steps`.
3. **Hit `"I'm stuck"`:** Tap **`"I'm stuck"`** (pinned below the timer dial). Record a brief blocker explanation via the inline mic (or select **Unclear**). Show the concrete intervention and tap **"Hear intervention"** (Bulbul v3 TTS).
4. **Resume Same Session:** Tap **Resume focus** — elapsed active time is preserved.
5. **Complete Session 1 (NOT the whole task):** Tap **End session**, speak or type your work summary (*"Listed 5 topics: DBMS architecture, ER model, Normalization, Transactions, SQL"*), check **`"Mark current step complete"`** (leave **`"Mark entire task complete"`** unchecked!), and confirm.
6. **Generate Next Distinct Step:** On **Progress & Restart**, tap **`"Suggest next step"`**. Show Sarvam 105B producing a distinct Step 2 grounded in the 5 recorded topics (plus optional **"Hear next step"** playback).
7. **Start Session 2:** Tap **Start next session**. Show **`"I'm stuck"`** remains pinned cleanly above the bottom dock even with a longer AI-generated step description.
8. **Outcome Learning:** Open **`"I'm stuck"`**, mark **Not really** / tap **`"Try another"`** to show the system rotating to the alternate concrete strategy.
9. **Close & Reopen App:** Show persisted parent task, completed Step 1, active Step 2, and `Profile` stats/settings.

### Fallback / Recovery If Live API Times Out
- **Voice transcription fails:** Type directly into the editable input field — every voice workflow keeps full text fallback.
- **Sarvam intervention fails:** Backend automatically falls back to the deterministic 7×2 blocker intervention library without losing the active session.
- **Next-step generation fails:** Existing completed session and steps are preserved untouched; user can tap retry or adjust plan manually.
