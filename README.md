# Procrastination Execution Companion

> **Note:** *Procrastination Execution Companion* is a placeholder project name for our Sarvam AI Year-End Hackathon project.

## Problem Statement

Students frequently stall on everyday tasks even when they know what needs to be done. Most productivity tools only track tasks or send reminders—they do not diagnose why the student is avoiding the task, adapt the intervention, assist actual execution, verify progress, or preserve a clean place to restart later.

## Product Overview

An AI-powered companion for students designed to turn hesitation into tangible, verified progress across everyday tasks. It integrates Sarvam AI APIs alongside Gmail and Google Calendar (with explicit user approval before external actions).

## Core Workflow

1. Capture the user's intention.
2. Understand why they are procrastinating.
3. Select a blocker-specific intervention.
4. Help execute the actual task.
5. Verify meaningful progress.
6. Preserve a restart point for later.

## Planned Technology Stack

- **Backend:** Node.js, Express, TypeScript
- **Mobile:** Flutter and Dart *(implementation will come later)*
- **AI:** Sarvam AI APIs
- **Integrations:** Gmail API, Google Calendar API (OAuth)
- **Validation:** Zod
- **Database:** To be decided before implementation

## Repository Structure

```text
project-root/
├── apps/
│   ├── backend/
│   └── mobile/
├── docs/
│   ├── PRODUCT_VISION.md
│   ├── AGENT_SPEC.md
│   ├── ARCHITECTURE.md
│   ├── INTEGRATIONS.md
│   └── SARVAM_AI_USAGE.md
├── design/
│   └── stitch/
│       ├── screens/
│       ├── assets/
│       └── references/
├── scripts/
├── .gitignore
├── .env.example
├── README.md
├── IMPLEMENTATION_STATUS.md
├── DECISIONS.md
└── LICENSE
```

## Development Status

Repository initialization is complete. Application code, dependencies, and integrations have not been implemented yet. See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) and [DECISIONS.md](DECISIONS.md) for current progress and open decisions.

## Setup Instructions

*Pending.* Backend, mobile, database, and OAuth setup instructions will be added once the stack is initialized.

For planned environment variables, see [.env.example](.env.example).

## Documentation

- [Product Vision](docs/PRODUCT_VISION.md)
- [Agent Specification](docs/AGENT_SPEC.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Integrations](docs/INTEGRATIONS.md)
- [Sarvam AI Usage Plan](docs/SARVAM_AI_USAGE.md)
