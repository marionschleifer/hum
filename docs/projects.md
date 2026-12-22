# Ecosystem and upcoming projects

Hum is the central task and urgency hub. Other tools live in two monorepos (one for Code Blossom, one for Marion's personal apps) and push actionable tasks into Hum over HTTPS using the External Tasks API (`PUT /api/external/tasks`, `POST /api/external/tasks/complete`, `POST /api/external/tasks/drop`).

## Repository architecture

### 1. Hum (standalone hub, public MIT)
- Repo: `marionschleifer/hum` (`/Users/marion/hum`)
- Stack: Bun + SQLite on Fly.io (`https://overdrive.marionschleifer.com`)
- Role: central todo tracker with a Today list (due, overdue, recurring tasks due today, and tasks pinned for today, filterable by theme) and an Urgent tag. Receives manual, voice, Shortcut, CLI (Accounto), and External Tasks API inputs.

### 2. Code Blossom Ops monorepo (`CB-codeblossom/code-blossom-ops`, private)
- Local path: `/Users/marion/code-blossom-ops`
- Stack: Node 24 + npm workspaces + Next.js + Supabase on Railway
- Shared package: `packages/hum-client` (`@code-blossom/hum-client`)
- Apps:
  - **`apps/social`** (migrated from `code-blossom-social` with full git history): social media content generation and scheduling. Next step: push review/approval/info-needed tasks to Hum with deep links and auto-complete them when approved.
  - **`apps/partnerships`** (to build): structures communications and follow-ups around partnerships, donors, and fundraising, feeding follow-up tasks to Hum.
  - **`apps/projects`** (to build): manages Code Blossom programs (refugees, women in business, full stack), feeding operational tasks and deadlines to Hum.

### 3. Marion Ops personal monorepo (`marionschleifer/marion-ops`, private)
- Local path: `/Users/marion/marion-ops`
- Stack: Node 24 + npm workspaces
- Shared package: `packages/hum-client` (`@marion/hum-client`)
- Apps:
  - **`apps/learning`** (to build): standalone learning tracker extracted from Hum (books, YouTube videos, learning tasks). Legacy learning rows (`kind IN ('book', 'video')` and `theme_id = 'learning'`) remain preserved in Hum's SQLite database for migration.
  - **`apps/toppy-trainer`** (to build): takes Marion's athletic goals, reads Garmin and Whoop data, schedules trainings, and pushes workouts to Hum (`theme: "Exercise"`).
  - **`apps/time-tracker`** (to build): local macOS screen and active-window tracker that measures time spent across Accounto, Code Blossom, training, and personal work. Kept local/personal so Accounto and personal screen activity stays private.
