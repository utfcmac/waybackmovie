# CLAUDE.md -- Project Guide for AI Assistants

## Project Overview

WaybackMovie is a Next.js web application that generates timelapse videos from Wayback Machine snapshots. Users enter a URL, the tool fetches historical snapshots via the CDX API, captures screenshots with Playwright, and encodes them into an MP4 with FFmpeg.

## Tech Stack

- **Next.js 16** (App Router, `output: 'standalone'`)
- **TypeScript** (strict mode, path alias `@/*` → `./src/*`)
- **Tailwind CSS v4** (via `@tailwindcss/postcss`, CSS-based config with `@import "tailwindcss"`)
- **Playwright** (headless Chromium for screenshots, dynamic import in `screenshot-engine.ts`)
- **FFmpeg** (spawned via `child_process`, must be on system PATH)
- **SSE** (Server-Sent Events for real-time frontend updates)

## Commands

```bash
npm run dev        # Start dev server (Next.js with Turbopack)
npm run build      # Production build (outputs to .next/standalone)
npm run start      # Start production server
npm run lint       # ESLint
npx tsc --noEmit   # Type check
```

## Architecture

### Pipeline Flow

```
POST /api/jobs → JobManager.createJob() → Background pipeline:
  ANALYZING → SAMPLING → SCREENSHOTTING → ENCODING → COMPLETE
```

The `JobManager` (singleton in `src/lib/services/job-manager.ts`) orchestrates the entire pipeline and emits SSE events at each step. Jobs run in-memory (`Map<string, Job>`), not persisted.

### Key Files

| File | Purpose |
|------|---------|
| `src/lib/services/job-manager.ts` | Central orchestrator, state machine, SSE emitter |
| `src/lib/services/cdx-client.ts` | Wayback Machine CDX API, `resumeKey` pagination |
| `src/lib/services/snapshot-sampler.ts` | Smart sampling with CDX collapse + temporal selection |
| `src/lib/services/screenshot-engine.ts` | Sequential capture, adaptive pacing, hard timeout, 429 detection |
| `src/lib/services/video-encoder.ts` | FFmpeg concat demuxer, scale+pad, crossfade via framerate filter |
| `src/lib/models/job.ts` | All TypeScript types (`Job`, `CdxRecord`, `FrameResult`, etc.) |
| `src/lib/config.ts` | All tunable constants (rate limits, concurrency, timeouts) |
| `src/hooks/use-job-events.ts` | Client-side SSE hook with reducer |

### API Routes

| Route | Method | Purpose |
|-------|--------|---------|
| `/api/jobs` | POST | Create job |
| `/api/jobs/[jobId]` | GET | Job status |
| `/api/jobs/[jobId]` | DELETE | Cancel job |
| `/api/jobs/[jobId]/events` | GET | SSE stream |
| `/api/jobs/[jobId]/frames/[index]` | GET | Serve frame PNG |
| `/api/jobs/[jobId]/frames/[index]` | DELETE | Delete a frame |
| `/api/jobs/[jobId]/frames/[index]/recapture` | POST | Re-capture frame (same or alt timestamp) |
| `/api/jobs/[jobId]/frames/[index]/alternatives` | GET | Nearby snapshots for frame swap |
| `/api/jobs/[jobId]/reencode` | POST | Re-encode video after frame edits |
| `/api/jobs/[jobId]/video` | GET | Download MP4 |
| `/api/snapshots` | GET | Quick snapshot estimate |

### Frontend Pages

| Route | File | Description |
|-------|------|-------------|
| `/` | `src/app/page.tsx` | Landing page with URL input, snapshot estimator |
| `/jobs/[jobId]` | `src/app/jobs/[jobId]/page.tsx` | Real-time job dashboard |

## Conventions

### Code Style
- Use `@/` path alias for all imports (maps to `./src/`)
- CSS variables for theming (defined in `globals.css`), not Tailwind color classes
- Components are `"use client"` where needed, default to server components
- API route params use `{ params: Promise<{ ... }> }` pattern (Next.js 16)
- Dynamic imports for Playwright (`await import("playwright")`) to avoid bundling issues

### Git
- Conventional Commits enforced by `.githooks/commit-msg` (types: feat, fix, docs, style, refactor, perf, test, chore)
- Pre-commit hook checks for unstaged changes
- Hooks auto-configured via `npm run postinstall`

### Rate Limiting & Pacing
- CDX API: 10 req/min (token bucket in `rate-limiter.ts`)
- Wayback page loads: Sequential with 5s base delay, adaptive pacing (3s–45s)
- 429/503 detection via HTTP status + page content inspection
- Backoff: 20s × consecutive failures on rate limit, auto-recovery on success

### Temp Files
- Stored in `$WAYBACK_TEMP_DIR` or `/tmp/waybackmovie/`
- Each job gets its own subdirectory named by job UUID
- Frame PNGs: `frame-000000.png` through `frame-NNNNNN.png`
- Concat file: `frames.txt` (FFmpeg input)
- Output: `output.mp4`
- Auto-cleanup: frames after 30 min, video after 2 hours

## Common Patterns

### Adding a new SSE event type
1. Emit in `job-manager.ts`: `this.emit(jobId, { type: 'job:new-event', data: {...} })`
2. Handle in `use-job-events.ts`: `es.addEventListener('job:new-event', handler)`
3. Add to reducer action types if state update needed

### Adding job options
1. Extend `JobOptions` in `src/lib/models/job.ts`
2. Pass through in `job-manager.ts` → `runPipeline()`
3. Accept in POST `/api/jobs` body

### Modifying sampling behavior
- CDX collapse strategies: `determineStrategy()` in `snapshot-sampler.ts`
- In-memory sampling: `sampleSnapshots()` uses binary search for uniform temporal distribution
- Tunable: `CONFIG.sampling.defaultTargetFrames` (default 500)

## External Dependencies

- **Wayback Machine CDX API**: `https://web.archive.org/cdx/search/cdx` -- no auth required, rate limited
- **Wayback Machine page loads**: `https://web.archive.org/web/{timestamp}if_/{url}` -- `if_` flag = iframe mode (no toolbar)
- **FFmpeg**: system binary, not an npm package
- **Playwright Chromium**: installed via `npx playwright install chromium`

## Known Limitations (MVP)

- Jobs are in-memory only -- lost on server restart
- No persistent queue -- max 2 concurrent jobs, additional jobs may block
- No authentication or user management
- Video files are temporary (deleted after 2 hours)
- No GIF export yet (planned for Phase 4)
- Video uses crossfade transitions (2s hold, ~0.5s blend, 15 FPS output via `framerate` filter)
- Date overlay uses sharp (SVG text on PNG) instead of FFmpeg drawtext (not available in all FFmpeg builds)
