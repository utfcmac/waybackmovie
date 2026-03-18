<div align="center">

# 🎬 WaybackMovie

**Turn any website's history into a timelapse video**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![Playwright](https://img.shields.io/badge/Playwright-Latest-2EAD33?style=flat-square&logo=playwright)](https://playwright.dev/)
[![Wayback Machine](https://img.shields.io/badge/Wayback_Machine_CDX-API-orange?style=flat-square)](https://archive.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)

[Features](#-features) • [Quick Start](#-quick-start) • [API](#-api-reference) • [Architecture](#-architecture) • [Configuration](#-configuration)

</div>

---

## 🎯 Overview

WaybackMovie fetches archived snapshots from the [Wayback Machine](https://web.archive.org), captures screenshots of each snapshot using a headless browser, and stitches them together into an MP4 video. A real-time dashboard lets you watch the process live as frames are captured.

### Why WaybackMovie?

- 📜 **Visualize web history**: See how any website evolved over decades
- 🧠 **Smart sampling**: Works equally well for small blogs and sites with millions of snapshots (e.g. google.com since 1998)
- 📊 **Real-time tracking**: Live progress dashboard with multi-stage indicators
- 🎞️ **Interactive preview**: Watch frames being captured in a scrollable filmstrip
- 🎥 **Production ready**: Automatic retry, adaptive rate limiting, exponential backoff, cleanup
- 🎞️ **Smooth output**: Crossfade transitions between frames, configurable hold time
- ✏️ **Post-processing**: Delete, re-capture, or swap frames with alternative snapshots after capture
- 📅 **Date overlay**: Optional date stamp burned into the video (EU or US format)
- ⚙️ **Settings panel**: Adjustable frame count, date range filter, overlay options

> [!CAUTION]
> This tool makes heavy use of archive.org resources. Respect rate limits and be mindful of server load. The tool includes built-in adaptive rate limiting (~6 requests/minute with automatic backoff), but intensive use can still impact archive.org's infrastructure.

<img src="docs/screenshot-dashboard.png" alt="WaybackMovie Dashboard showing NDR.de timelapse generation" width="100%" />

## ✨ Features

- 🔍 **Two-step pipeline**: CDX API query + Playwright screenshot capture
- 🎯 **Adaptive sampling**: Automatically selects ~500 representative frames regardless of total snapshot count
- ⚙️ **Configurable pipeline**: Adjust hold time, frame count, date ranges, resolution, timeouts
- 📊 **Multi-stage progress**: Track analyzing, sampling, screenshotting, and encoding phases
- 🖼️ **Live filmstrip**: Watch frames appear in real-time with click-to-enlarge
- 📄 **Detailed job status**: View current timestamp, success/failure counts, warnings
- ✂️ **Frame editing**: Delete unwanted frames, re-capture, or swap with nearby snapshots
- 🔄 **Re-encode on demand**: Re-generate the video after editing frames
- 📥 **In-browser playback**: HTML5 video player with download option
- 💾 **Temporary storage**: Auto-cleanup of frames and videos after configurable retention periods
- 📈 **Error resilience**: Automatic retry with JS disabled, exponential backoff, fallback strategies
- 🎬 **Web-optimized output**: FFmpeg encoding with H.264 codec, crossfade transitions

## 🚀 Quick Start

### Prerequisites

- Node.js 18+
- [FFmpeg](https://ffmpeg.org/) - must be available on `PATH`
- Chromium (installed automatically via Playwright)

### Install FFmpeg

```bash
# macOS
brew install ffmpeg

# Ubuntu/Debian
sudo apt install ffmpeg

# Windows (via Chocolatey)
choco install ffmpeg
```

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/utfcmac/waybackmovie.git
cd waybackmovie

# 2. Install dependencies (also sets up git hooks automatically)
npm install

# 3. Install Playwright browsers
npx playwright install chromium

# 4. Start development server
npm run dev
# -> http://localhost:3000
```

### Production Build

```bash
# Build standalone application
npm run build

# Start production server
npm run start
```

## 📡 API Reference

### Estimate Snapshot Count

```bash
GET /api/snapshots?url=example.com
```

Quick estimate of available snapshots and date range.

**Response:**
```json
{
  "total": 54321,
  "oldest": "19961220120000",
  "newest": "20260315080000"
}
```

### Create Video Generation Job

```bash
POST /api/jobs
Content-Type: application/json

{
  "url": "example.com",
  "options": {
    "maxFrames": 500,
    "holdSeconds": 2,
    "dateRange": {
      "from": "19960101",
      "to": "20251231"
    },
    "overlay": {
      "enabled": true,
      "dateFormat": "eu"
    }
  }
}
```

**Response:** `201 Created`
```json
{
  "jobId": "550e8400-e29b-41d4-a716-446655440000"
}
```

### Get Job Status

```bash
GET /api/jobs/:jobId
```

**Response:**
```json
{
  "id": "550e8400-...",
  "url": "http://example.com",
  "stage": "SCREENSHOTTING",
  "progress": {
    "analyzing": {
      "total": 1234,
      "done": true
    },
    "sampling": {
      "totalSnapshots": 1234,
      "selectedFrames": 487,
      "done": true
    },
    "screenshotting": {
      "total": 487,
      "captured": 127,
      "failed": 3,
      "currentTimestamp": "20150301120000"
    },
    "encoding": {
      "percent": 0,
      "done": false
    }
  },
  "frameCount": 130,
  "successFrames": 127,
  "errors": [],
  "hasVideo": false
}
```

### Subscribe to Job Events (SSE)

```bash
GET /api/jobs/:jobId/events
```

Server-Sent Events stream for real-time updates.

**Event Types:**
- `job:state` - Job state changed
- `job:stage` - Pipeline stage changed
- `job:progress` - Progress updated
- `job:frame-ready` - New frame captured
- `job:frame-failed` - Frame capture failed
- `job:error` - Error occurred
- `job:complete` - Job finished successfully
- `job:cancelled` - Job was cancelled
- `job:frame-updated` - Frame was re-captured or swapped
- `job:frame-deleted` - Frame was deleted

### Cancel Running Job

```bash
DELETE /api/jobs/:jobId
```

### Get Frame Image

```bash
GET /api/jobs/:jobId/frames/:index
```

Returns individual frame as PNG.

### Delete a Frame

```bash
DELETE /api/jobs/:jobId/frames/:index
```

Removes a frame from the job (requires re-encode to apply).

### Re-capture a Frame

```bash
POST /api/jobs/:jobId/frames/:index/recapture
Content-Type: application/json

{ "timestamp": "20150301120000" }
```

Re-captures a frame with the same or a different Wayback timestamp.

### Get Alternative Snapshots

```bash
GET /api/jobs/:jobId/frames/:index/alternatives
```

Returns nearby snapshots that can be used to replace the current frame.

### Re-encode Video

```bash
POST /api/jobs/:jobId/reencode
```

Re-generates the video after frame edits (deletions, re-captures, swaps).

### Download Video

```bash
GET /api/jobs/:jobId/video
```

Downloads the generated MP4 video.

## 🏗️ Architecture

```
  ┌──────────────────┐         ┌─────────────────────┐
  │  Next.js UI      │◄───────►│  Next.js API Routes │
  │  (React + SSE)   │   HTTP  │  (App Router)       │
  └──────────────────┘         └─────────────────────┘
                                         │
                                         ▼
                               ┌─────────────────────┐
                               │  Job Manager        │
                               │  (Pipeline Orchestr.)│
                               └─────────────────────┘
                                         │
                    ┌────────────────────┼───────────┐
                    ▼                    ▼           ▼
          ┌─────────────────┐  ┌──────────────┐  ┌──────────┐
          │  CDX Client     │  │  Screenshot  │  │  FFmpeg  │
          │  (Wayback API)  │  │  Engine      │  │  Encode  │
          └─────────────────┘  │  (Playwright)│  │(crossfade)│
                    │           └──────────────┘  └──────────┘
                    ▼                  │
          ┌─────────────────┐         ▼
          │ Snapshot Sampler│  ┌─────────────────┐
          │ (Smart Select)  │  │  Temp Storage   │
          └─────────────────┘  │  (PNG frames)   │
                                └─────────────────┘
```

### Pipeline Stages

| Stage | Description | Output |
|-------|-------------|--------|
| **Analyzing** | Queries Wayback Machine CDX API to estimate total snapshot count and date range | Snapshot count estimate |
| **Sampling** | Applies server-side collapse and client-side temporal sampling to select ~500 frames | List of selected timestamps |
| **Capturing** | Opens each archived page in headless Chromium and takes a screenshot | PNG files |
| **Encoding** | Assembles screenshots into MP4 with crossfade transitions (2s hold, ~0.5s blend) | MP4 video file |

### Smart Sampling Algorithm

The tool automatically adapts its strategy based on the number of available snapshots:

| Estimated Snapshots | Collapse Strategy | Client-Side Sampling | Result |
|---------------------|-------------------|----------------------|--------|
| < 500 | None (all snapshots) | Deduplicate by hash | All unique snapshots |
| 500 - 5,000 | 1 per day | None | ~365 frames/year |
| 5,000 - 50,000 | 1 per month | None | ~12 frames/year |
| > 50,000 | 1 per month | Uniform temporal sampling | ~500 frames total |

This ensures the tool works equally well for a small personal blog and for google.com (millions of snapshots since 1998).

### Technology Stack

| Category | Technology |
|----------|-----------|
| Framework | [Next.js 16](https://nextjs.org) (App Router) |
| Language | [TypeScript 5.7](https://www.typescriptlang.org/) (strict mode) |
| Styling | [Tailwind CSS v4](https://tailwindcss.com) |
| Screenshots | [Playwright](https://playwright.dev) (headless Chromium) |
| Video Encoding | [FFmpeg](https://ffmpeg.org) (via child_process) |
| Real-time Updates | Server-Sent Events (SSE) |
| Data Source | [Wayback Machine CDX API](https://github.com/internetarchive/wayback/tree/master/wayback-cdx-server) |

## 📦 Project Structure

```
waybackmovie/
├── src/
│   ├── app/                              # Next.js App Router
│   │   ├── page.tsx                      # Landing page (URL input + snapshot estimate)
│   │   ├── jobs/[jobId]/page.tsx         # Job dashboard (progress + preview + video)
│   │   └── api/
│   │       ├── jobs/route.ts             # POST: create job
│   │       ├── jobs/[jobId]/route.ts     # GET: status, DELETE: cancel
│   │       ├── jobs/[jobId]/events/      # GET: SSE stream
│   │       ├── jobs/[jobId]/frames/      # GET/DELETE: frame images
│   │       ├── jobs/[jobId]/frames/*/recapture/    # POST: re-capture frame
│   │       ├── jobs/[jobId]/frames/*/alternatives/ # GET: nearby snapshots
│   │       ├── jobs/[jobId]/reencode/   # POST: re-encode after edits
│   │       ├── jobs/[jobId]/video/       # GET: download MP4
│   │       └── snapshots/route.ts        # GET: snapshot count estimate
│   ├── components/
│   │   ├── progress-tracker.tsx          # Multi-stage progress indicator
│   │   ├── frame-preview.tsx             # Live filmstrip with enlargement
│   │   └── video-player.tsx              # HTML5 video player + download
│   ├── hooks/
│   │   └── use-job-events.ts             # SSE subscription with reconnection
│   └── lib/
│       ├── config.ts                     # Centralized configuration
│       ├── models/job.ts                 # TypeScript types and state machine
│       ├── services/
│       │   ├── cdx-client.ts             # Wayback Machine CDX API client
│       │   ├── snapshot-sampler.ts       # Smart sampling algorithm
│       │   ├── screenshot-engine.ts      # Playwright screenshot capture
│       │   ├── video-encoder.ts          # FFmpeg video assembly
│       │   └── job-manager.ts            # Pipeline orchestration + SSE emitter
│       └── utils/
│           ├── rate-limiter.ts           # Token bucket rate limiter
│           ├── retry.ts                  # Exponential backoff
│           ├── url-validator.ts          # URL normalization
│           └── temp-dir.ts              # Temp directory management
├── .github/
│   └── workflows/
│       ├── ci.yml                        # CI workflow (build + test)
│       └── release.yml                   # Release workflow (tags -> GitHub Release)
├── .githooks/
│   ├── pre-commit                        # Check unstaged files + git user
│   ├── commit-msg                        # Validate conventional commits
│   └── README.md                         # Hook documentation
├── scripts/
│   └── setup-hooks.sh                    # Git hooks installation script
├── package.json
├── tsconfig.json
└── .env.example                          # Environment variables template
```

## ⚙️ Configuration

All configuration is centralized in `src/lib/config.ts`:

### Pipeline Settings

| Setting | Default | Description |
|---------|---------|-------------|
| `CDX_RATE_LIMIT` | 10 req/min | Requests to Wayback Machine CDX API |
| `SCREENSHOT_CONCURRENCY` | 1 | Sequential capture (adaptive pacing) |
| `SCREENSHOT_DELAY` | 5s | Base delay between screenshot requests |
| `SCREENSHOT_TIMEOUT` | 45s | Max time to wait for a page to load |
| `HOLD_SECONDS` | 2 | Seconds each frame is displayed in video |
| `CROSSFADE_INTERP` | 192 | Crossfade sharpness (0-255, higher = shorter blend) |
| `OUTPUT_FPS` | 15 | Output video frame rate (for smooth crossfade) |
| `DEFAULT_MAX_FRAMES` | 500 | Number of frames to sample |
| `MAX_CONCURRENT_JOBS` | 2 | Parallel video generation jobs |

### Storage Settings

| Setting | Default | Description |
|---------|---------|-------------|
| `FRAME_CLEANUP_DELAY` | 30 min | Time before temporary PNGs are deleted |
| `VIDEO_RETENTION` | 2 hours | Time before output MP4 is deleted |
| `TEMP_DIR` | `$TMPDIR/waybackmovie/` | Directory for temporary files |

### Sampling Thresholds

| Setting | Default | Description |
|---------|---------|-------------|
| `SAMPLING_THRESHOLD_LOW` | 500 | Below this: use all snapshots |
| `SAMPLING_THRESHOLD_MED` | 5,000 | Below this: collapse to 1/day |
| `SAMPLING_THRESHOLD_HIGH` | 50,000 | Below this: collapse to 1/month |
| `SAMPLING_THRESHOLD_EXTREME` | 50,000 | Above this: collapse + temporal sampling |

## 🔧 Error Handling

| Scenario | Behavior |
|----------|----------|
| URL with no snapshots | Job fails immediately with clear message |
| archive.org rate limit (HTTP 429) | Adaptive backoff (20s × failures), delay increases to max 45s |
| Page load timeout | Hard timeout at 60s, retry with JS disabled, then skip frame |
| > 50% frames failed | Job aborts with warning |
| < 2 successful frames | Job fails (can't make video from 1 frame) |
| FFmpeg not installed | Job fails at startup with installation instructions |
| Browser crash on old page | Caught per-context, continues with next frame |
| Job cancellation | Graceful shutdown, cleanup of temp files |

## 🔒 Security & Privacy

### Data Privacy

- All processing happens locally on your server
- No data is sent to third parties (except archive.org for fetching snapshots)
- Temporary files are auto-cleaned after retention period
- Full control over your generated videos

### Best Practices

- **Monitor disk space** - Large jobs can generate hundreds of PNG files
- **Set resource limits** - Configure max concurrent jobs based on your hardware
- **Respect archive.org** - Built-in rate limiting helps, but don't abuse the service
- **Consider caching** - Implement CDX response caching for frequently requested URLs

## 🛠️ NPM Scripts

```bash
# Development
npm run dev                # Start Next.js dev server (port 3000)

# Production
npm run build              # Build standalone application
npm run start              # Start production server

# Code Quality
npm run lint               # Run ESLint (if configured)

# Git Hooks
npm run setup:hooks        # Install git hooks manually
# Hooks run automatically after npm install
```

## 🎨 How It Works

### 1. URL Input & Estimation

```
User enters URL → CDX API query (limit=1, collapse=timestamp:8)
                → Estimate total snapshots and date range
                → Display estimate to user
```

### 2. Job Creation

```
User clicks "Generate" → POST /api/jobs
                       → Create Job object with unique ID
                       → Return jobId to client
                       → Redirect to /jobs/:jobId
```

### 3. Pipeline Execution

```
Job Manager starts pipeline:

Stage 1: ANALYZING
  ├─ CDX API query (full scan with collapse)
  └─ Emit progress events

Stage 2: SAMPLING
  ├─ Apply smart sampling algorithm
  ├─ Select ~500 representative frames
  └─ Emit progress events

Stage 3: SCREENSHOTTING (sequential, adaptive pacing)
  ├─ For each selected timestamp:
  │   ├─ Open in headless Chromium (5s base delay)
  │   ├─ Wait for DOM + images (with hard timeout at 60s)
  │   ├─ Detect rate limits (HTTP 429, soft blocks)
  │   ├─ Take screenshot → PNG file
  │   ├─ Emit frame-ready event (live preview)
  │   └─ On failure: backoff + retry with JS disabled
  ├─ Adaptive pacing: speeds up on success, slows on failure
  └─ Emit progress events

Stage 4: ENCODING
  ├─ FFmpeg spawns child process
  ├─ Concat PNGs with 2s hold per frame
  ├─ Apply crossfade transitions (~0.5s blend)
  ├─ H.264 codec, web-optimized (15 FPS output)
  └─ Emit progress events

Job COMPLETE
  ├─ Video available for playback/download
  └─ Schedule cleanup of temp files
```

### 4. Real-time Updates

```
Client subscribes to SSE endpoint:
  GET /api/jobs/:jobId/events

Server emits events:
  - job:stage → Update progress tracker
  - job:progress → Update percentage bars
  - job:frame-ready → Add frame to filmstrip
  - job:complete → Show video player
```

## 📊 Usage Examples

### Basic Usage

```bash
# Enter URL: example.com
# Estimated snapshots: 1,234
# Selected strategy: 1 per day
# Result: ~487 frames, 2s hold + crossfade, ~16 min video
```

### Large Site

```bash
# Enter URL: google.com
# Estimated snapshots: 2,543,101 (since 1998)
# Selected strategy: 1 per month + temporal sampling
# Result: ~500 frames, 2s hold + crossfade, ~17 min video
```

### Custom Options (via API)

```bash
curl -X POST http://localhost:3000/api/jobs \
  -H "Content-Type: application/json" \
  -d '{
    "url": "apple.com",
    "options": {
      "maxFrames": 1000,
      "holdSeconds": 1.5,
      "dateRange": {
        "from": "20000101",
        "to": "20101231"
      }
    }
  }'
```

## 🗺️ Roadmap

- [x] **Phase 1: MVP** - Core pipeline end-to-end (CDX, sampling, screenshots, encoding, basic UI)
- [x] **Phase 2: Real-time Dashboard** - Enhanced progress tracking, live filmstrip
- [x] **Phase 3: Polish** - Settings panel (frame count, date range), post-processing (delete/recapture/swap frames), re-encode, date overlay
- [ ] **Phase 4: Extensions** - GIF export, persistent jobs, cloud storage
- [ ] **Phase 5: Advanced Features** - Diff detection, frame deduplication, custom sampling strategies

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

### For Human Contributors

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'feat: add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

### Development Guidelines

- Use TypeScript for type safety
- Follow Conventional Commits format (enforced by git hooks)
- Test pipeline changes with various URLs (small blog, medium site, huge site like google.com)
- Update README if adding features
- Consider performance and resource usage implications

### Git Hooks

Git hooks are automatically installed on `npm install`:

- **pre-commit**: Checks for unstaged files and validates git user (optional)
- **commit-msg**: Enforces Conventional Commits format

**Bypass hooks (not recommended):**
```bash
git commit --no-verify
```

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

**TL;DR:** You can do whatever you want with this code! Use it, modify it, distribute it, even commercially. No restrictions.

## 🙏 Acknowledgments

- [Wayback Machine](https://archive.org/) - Internet history preservation
- [Playwright](https://playwright.dev) - Reliable browser automation
- [FFmpeg](https://ffmpeg.org) - Powerful video processing
- [Next.js](https://nextjs.org) - Modern React framework
- [Tailwind CSS](https://tailwindcss.com) - Utility-first CSS framework

---

<div align="center">

Made with ❤️ for web history enthusiasts

[Report Bug](https://github.com/utfcmac/waybackmovie/issues) • [Request Feature](https://github.com/utfcmac/waybackmovie/issues)

</div>
