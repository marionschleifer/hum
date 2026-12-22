# Hum: specification

Hum is Marion's personal task tracker and urgency hub. It collects todos added manually, by voice, via CLI, and from external automation apps, and shows what she needs to do today.

Updated on 2026-12-07 (added the Daily update button on Today).

## Why Hum exists

Marion does not do daily time-budget planning. She needs one calm place where every task across her work, nonprofit, personal life, and automations lands, and where she can immediately see what she needs to do today.

## Scope and platform

- Single user per install. Others can run their own copy: nothing specific to Marion is hardcoded. Her name comes from `HUM_OWNER_NAME`, and Accounto rules only apply where a theme is flagged as Accounto.
- Mac and iPhone only. Delivered as a PWA plus an iOS Shortcut for "Hey Siri" voice capture.
- English only.
- A personal tool kept clean enough to share publicly under the MIT license: no secrets in the repo, configuration through environment variables.

## Structure

- Themes (editable). A new install starts with Work and Personal. Marion's install has Accounto, Code Blossom, hvnly and Personal.
- Hierarchy: Theme, then an optional Project, then Task, then one level of subtasks.
- Recurring tasks behave like normal tasks:
  - Default recurrence is "N times per week" or "N times per month", on any day.
  - Fixed days only when Marion asks for them.
  - Monthly on a date ("every 20th of the month", or the last day) or on the nth working day ("first working day of the month", Monday to Friday).
  - Completing a recurring task records the day and keeps the task open.
  - When a recurring task is on Today:
    - **Monthly**: from this month's date until completed. Stays as overdue on the following days. Never for a date before the task was created.
    - **Fixed weekdays**: on those days, until completed that day.
    - **N times per week or month**: every day until the count for the period is met, except on a day it was already completed.
    - **Every N days, weeks or months** (Todoist imports): once the interval since the last completion has passed.
    - A deadline on a recurring task is ignored for Today.

## Views

- **Today** (home view): one list of open or inbox top-level tasks Marion needs to do today, with one-tap theme filter chips. A task is on it when:
  - its deadline is today or earlier (overdue tasks stay until done),
  - it is a recurring task that is due (see Recurring tasks below), or
  - Marion pinned it with **Do today** (a one-tap button on any task row, or a checkbox in the task sheet). A pin only counts for the day it was set, so unfinished pins drop off the next day.
  - Snoozed tasks are left out unless pinned.
  - Order: urgent first, then oldest due date first, then oldest task first.
  - Urgent tasks without a deadline do not appear on Today on their own.
  - **Daily update**: a button on Today opens a copyable list of every task completed on the current day, for the team's daily updates channel on Slack. It loads fresh on every click, so it always holds everything done so far that day, including recurring tasks completed today. When `HUM_DAILY_UPDATE_THEME` names a theme (Marion's install: Code Blossom), only that theme's tasks are listed. Without it, tasks are grouped by theme and theme chips narrow the list to one theme (the Today filter is preselected). Tasks from a source listed in `HUM_DAILY_UPDATE_SUMMARIES` show as a single line with its label (Marion's install: everything from `code-blossom-social` becomes "Social media"). A leading bracket tag such as `[Refugees]` is left out of titles. Subtasks sit under their parent, or show as "Parent: Subtask" when the parent is not done. Reopened and dropped tasks are left out.
- **Inbox**: unsorted tasks with one-tap theme buttons.
- **Tasks**: all open tasks, switchable between **By theme** (drilling into projects) and **By date** (Overdue, Today, Tomorrow, Next 7 days, Later, No deadline).
- **Settings**: Themes, API tokens & integrations, Passkeys, Todoist import, Archive, Sign out.

## Tasks

- **Urgent** is a tag on a task, set only by Marion or when she explicitly says a task is urgent, essential, or high priority. Urgent tasks sort first and show an Urgent chip. Existing Essential and High priority tasks became Urgent.
- The AI never invents urgency.
- The AI never guesses a theme or urgency it is unsure of. If anything is unclear, the task goes to the inbox.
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
- `PUT /api/external/tasks`: idempotent upsert keyed by `(source, sourceRef)`. Accepts `source`, `sourceRef`, `title`, optional `notes`, `url`, `theme` (id or name), `project` (id or name), `deadline`, `deadlineFixed`, `urgent`, `size`, `stakes`, `labels`, `notBefore`, `reopen`. The older `essential` and `priority` fields are still accepted: `essential: true` or `priority: "high"` means urgent. Unknown or omitted themes send the task to the inbox. Completed or dropped tasks stay closed on re-sync unless `reopen: true` is passed.
- `POST /api/external/tasks/complete`: marks the task matching `(source, sourceRef)` done (idempotent).
- `POST /api/external/tasks/drop`: moves the task matching `(source, sourceRef)` to the archive (idempotent).

## Boundary with Accounto

- Hum sessions never read or investigate anything in `~/accounto`, including its Claude memory folder.
- Accounto sessions may add tasks to Hum through the command-line entry point above. That is the only direction.

## Tech

- Bun and TypeScript (ES2022, ESM). Prefer built-ins over dependencies. Ask before adding any dependency.
- SQLite.
- Hosted on Fly.io (`overdrive.marionschleifer.com`) with persistent volume at `/data/hum.sqlite`.
- Claude API for capture structuring (`claude-sonnet-5-5`).
- OpenAI Whisper for voice transcription.
- Passkey login.
