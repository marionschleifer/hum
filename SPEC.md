# Hum: specification

Hum is Marion's personal task tracker and urgency hub. It collects todos added manually, by voice, via CLI, and from external automation apps, and surfaces what is most urgent right now.

Updated on 2026-11-29 (removed daily planning, training, Google Calendar, Gmail follow-ups, and Learning tab; focused Hum on urgency tracking and external task feeds).

## Why Hum exists

Marion does not do daily time-budget planning. She needs one calm place where every task across her work, nonprofit, personal life, and automations lands, and where she can immediately see what is most urgent.

## Scope and platform

- Single user per install. Others can run their own copy: nothing specific to Marion is hardcoded. Her name comes from `HUM_OWNER_NAME`, and Accounto rules only apply where a theme is flagged as Accounto.
- Mac and iPhone only. Delivered as a PWA plus an iOS Shortcut for "Hey Siri" voice capture.
- English only.
- A personal tool kept clean enough to share publicly under the MIT license: no secrets in the repo, configuration through environment variables.

## Structure

- Themes (editable). A new install starts with Work, Personal and Exercise. Marion's install has Accounto, Code Blossom, hvnly, Personal and Exercise.
- Hierarchy: Theme, then an optional Project, then Task, then one level of subtasks.
- Recurring tasks behave like normal tasks:
  - Default recurrence is "N times per week" or "N times per month", on any day.
  - Fixed days only when Marion asks for them.
  - Monthly on a date ("every 20th of the month", or the last day) or on the nth working day ("first working day of the month", Monday to Friday).

## Views

- **Urgent** (home view): shows open, unsnoozed top-level tasks in four buckets, each task appearing once in its highest bucket:
  1. **Overdue & Today**: deadline on or before today.
  2. **Essentials**: flagged as essential by Marion.
  3. **Upcoming deadlines**: deadline within the next 14 days.
  4. **High priority**: marked high priority.
  - Switchable between **By urgency** (with one-tap theme filter chips) and **By theme** (each theme sorted in the same urgency order).
  - **By urgency** is a horizontal slider with one slide per bucket: Today, Essentials, Upcoming, Priority. It opens on Today. Swipe or tap a tab to move between slides. The slide stays put while tasks change during the session.
- **Inbox**: unsorted tasks with one-tap theme buttons.
- **Tasks**: all open tasks, switchable between **By theme** (drilling into projects) and **By date** (Overdue, Today, Tomorrow, Next 7 days, Later, No deadline).
- **Settings**: Themes, API tokens & integrations, Passkeys, Todoist import, Archive, Sign out.

## Tasks

- **Essential** means only what Marion flags as essential. Nothing else is essential.
- The AI never invents urgency.
- The AI never guesses a theme or priority it is unsure of. If anything is unclear, the task goes to the inbox.
- **Links (`url`)**: any task can hold an `http`/`https` link (for example, a direct link to approve a draft in `code-blossom-social`). Clicking `Open` on a row opens it directly.
- **Archive**: dropped tasks go to the archive and are never deleted.
- **Data preservation**: existing SQLite data (including legacy tables and rows) is preserved across updates.

## Capture channels

- In-app quick add (text)
- Voice, both in-app and through the iOS Shortcut
- External Tasks API for companion apps (token-authenticated, deterministic, no AI parsing)
- A command-line entry point so a session in another folder (for example `~/accounto`) can add a task without reading Hum's internals:

  ```bash
  bun run --cwd ~/hum add "Build workflow x for customer y"
  ```

  It sends the text to Hum's capture endpoint with an API token (`HUM_API_TOKEN` in `~/hum/.env`, created under Settings) and prints where the task went.

## External Tasks API

Companion apps (see `docs/projects.md`) authenticate with `Authorization: Bearer <token>` (created under Settings, API tokens & integrations):

- `GET /api/external/tasks` (optional query params: `source`, `status`, `theme`, `today`)
- `PUT /api/external/tasks`: idempotent upsert keyed by `(source, sourceRef)`. Accepts `source`, `sourceRef`, `title`, optional `notes`, `url`, `theme` (id or name), `project` (id or name), `deadline`, `deadlineFixed`, `priority`, `essential`, `size`, `stakes`, `labels`, `notBefore`, `reopen`. Unknown or omitted themes send the task to the inbox. Completed or dropped tasks stay closed on re-sync unless `reopen: true` is passed.
- `POST /api/external/tasks/complete`: marks the task matching `(source, sourceRef)` done (idempotent).
- `POST /api/external/tasks/drop`: moves the task matching `(source, sourceRef)` to the archive (idempotent).

## Boundary with Accounto

- Hum sessions never read or investigate anything in `~/accounto`, including its Claude memory folder.
- Accounto sessions may add tasks to Hum through the command-line entry point above. That is the only direction.

## Tech

- Bun and TypeScript (ES2022, ESM). Prefer built-ins over dependencies. Ask before adding any dependency.
- SQLite.
- Hosted on Fly.io (`hum-marion.fly.dev`) with persistent volume at `/data/hum.sqlite`.
- Claude API for capture structuring (`claude-sonnet-5-5`).
- OpenAI Whisper for voice transcription.
- Passkey login.
