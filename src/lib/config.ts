import path from "path";
import os from "os";

export const CONFIG = {
  cdx: {
    baseUrl: "https://web.archive.org/cdx/search/cdx",
    ratePerMinute: 10,
    maxRetries: 5,
    pageSize: 10_000,
  },
  screenshot: {
    concurrency: 1,
    ratePerMinute: 6,
    timeoutMs: 45_000,
    viewport: { width: 1280, height: 800 },
    delayBetweenMs: 5_000,
    backoffDelayMs: 20_000,
  },
  video: {
    holdSeconds: 2,
    outputFps: 15,
    crossfadeInterp: 192, // 0-255: higher = shorter crossfade (192 ≈ 0.5s)
    sceneThreshold: 8,
    codec: "libx264",
    crf: 22,
    preset: "fast",
  },
  sampling: {
    defaultTargetFrames: 500,
    maxTargetFrames: 1000,
  },
  job: {
    maxConcurrentJobs: 2,
    frameCleanupDelayMs: 30 * 60_000,
    videoRetentionMs: 2 * 60 * 60_000,
  },
  tempDir: process.env.WAYBACK_TEMP_DIR || path.join(os.tmpdir(), "waybackmovie"),
} as const;
