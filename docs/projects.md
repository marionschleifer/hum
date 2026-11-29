# Ecosystem and upcoming projects

Hum is the central task and urgency hub. Other tools own their own domain logic and push actionable tasks into Hum over HTTPS using the External Tasks API (`PUT /api/external/tasks`, `POST /api/external/tasks/complete`, `POST /api/external/tasks/drop`).

## Repository architecture

- **Personal repos (`marionschleifer`)**:
  - `hum` (exists, Bun + SQLite on Fly.io): central todo tracker and urgency hub.
  - `toppy-trainer` (to build): athletic training planner.
  - `learning` (to build): books, YouTube videos, and learning tracker.
- **Code Blossom monorepo (`CB-codeblossom`)**:
  - Houses all Code Blossom nonprofit automation apps (Next.js + Supabase on Railway) plus a shared internal `packages/hum-client` package (~50 lines of `fetch` code) that talks to Hum using `HUM_API_URL` and `HUM_API_TOKEN`.

## Projects

### 1. Hum (exists)
- Central todo tracker and urgency view (Overdue & Today, Essentials, Upcoming deadlines, High priority, sortable/filterable by theme).
- Receives manual, voice, Shortcut, CLI (Accounto), and External Tasks API inputs.

### 2. Code Blossom Social (`code-blossom-social`, exists)
- Social media content generation and scheduling for Code Blossom.
- Next integration step: push review/approval/info-needed tasks to Hum (`source: "code-blossom-social"`, deep link `url` to the draft), and auto-complete them in Hum once approved or published.

### 3. Code Blossom Partnerships & Fundraising (to build, in CB monorepo)
- Structures communications and follow-ups around partnerships, donors, and fundraising.
- Feeds follow-up and outreach tasks to Hum with deadlines, priority, and deep links.

### 4. Code Blossom Project Manager (to build, in CB monorepo)
- Manages Code Blossom programs (refugees, women in business, full stack).
- Feeds operational and program tasks to Hum with deadlines and deep links.

### 5. Toppy Trainer (to build, personal)
- Takes Marion's athletic goals, reads Garmin and Whoop data, and schedules training sessions.
- Feeds scheduled workouts into Hum as tasks (theme: Exercise) and marks them done when completed.

### 6. Learning (to build, personal)
- Standalone app extracted from Hum's former Learning tab.
- Tracks books (To read, Reading, Done), YouTube videos (with automatic title lookup), and learning tasks.
- Existing learning rows (`kind IN ('book', 'video')` and `theme_id = 'learning'`) remain preserved in Hum's SQLite database for future migration.
- Can feed high-priority learning tasks into Hum via the External Tasks API when needed.
