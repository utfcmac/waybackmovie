import crypto from "crypto";
import path from "path";
import {
  type Job,
  type SSEEvent,
  type CdxRecord,
  type FrameResult,
  createInitialProgress,
  jobToJSON,
} from "@/lib/models/job";
import { CONFIG } from "@/lib/config";
import { normalizeUrl } from "@/lib/utils/url-validator";
import { createTempDir, cleanupTempDir } from "@/lib/utils/temp-dir";
import { estimateCount, fetchAllSnapshots, fetchNeighborSnapshots } from "./cdx-client";
import { determineStrategy, sampleSnapshots } from "./snapshot-sampler";
import { ScreenshotEngine } from "./screenshot-engine";
import { encode as encodeVideo, checkFfmpeg } from "./video-encoder";

type SSEListener = (event: SSEEvent) => void;

class JobManager {
  private jobs = new Map<string, Job>();
  private listeners = new Map<string, Set<SSEListener>>();
  private eventBuffers = new Map<string, SSEEvent[]>();
  private activeJobs = 0;
  private eventCounter = 0;

  /**
   * Create a new job and start processing in the background.
   */
  async createJob(
    rawUrl: string,
    options: Job["options"] = {}
  ): Promise<string> {
    const url = normalizeUrl(rawUrl);
    const jobId = crypto.randomUUID();
    const tempDir = await createTempDir(jobId);

    const job: Job = {
      id: jobId,
      url,
      options,
      stage: "QUEUED",
      progress: createInitialProgress(),
      snapshots: [],
      frames: [],
      videoPath: null,
      errors: [],
      createdAt: new Date(),
      updatedAt: new Date(),
      cancellationToken: { cancelled: false },
      tempDir,
      edited: false,
    };

    this.jobs.set(jobId, job);
    this.eventBuffers.set(jobId, []);

    // Check concurrency limit
    if (this.activeJobs >= CONFIG.job.maxConcurrentJobs) {
      this.emit(jobId, {
        type: "job:queued",
        data: { position: this.activeJobs - CONFIG.job.maxConcurrentJobs + 1 },
      });
    }

    // Start pipeline in background
    this.runPipeline(job).catch((err) => {
      this.failJob(
        job,
        err instanceof Error ? err.message : "Unknown pipeline error"
      );
    });

    return jobId;
  }

  getJob(jobId: string): Job | undefined {
    return this.jobs.get(jobId);
  }

  getJobJSON(jobId: string) {
    const job = this.jobs.get(jobId);
    return job ? jobToJSON(job) : null;
  }

  cancelJob(jobId: string): boolean {
    const job = this.jobs.get(jobId);
    if (!job) return false;
    if (job.stage === "COMPLETE" || job.stage === "ERROR") return false;

    job.cancellationToken.cancelled = true;
    job.stage = "CANCELLED";
    job.updatedAt = new Date();
    this.emit(jobId, { type: "job:cancelled", data: {} });

    // Schedule cleanup
    setTimeout(() => this.cleanup(jobId), 5000);
    return true;
  }

  /**
   * Subscribe to SSE events for a job.
   * Returns an unsubscribe function.
   */
  subscribe(
    jobId: string,
    listener: SSEListener,
    lastEventId?: string
  ): () => void {
    if (!this.listeners.has(jobId)) {
      this.listeners.set(jobId, new Set());
    }
    this.listeners.get(jobId)!.add(listener);

    // Replay buffered events if reconnecting
    if (lastEventId) {
      const buffer = this.eventBuffers.get(jobId) || [];
      const startIdx = buffer.findIndex((e) => e.id === lastEventId);
      if (startIdx >= 0) {
        for (let i = startIdx + 1; i < buffer.length; i++) {
          listener(buffer[i]);
        }
      }
    }

    return () => {
      this.listeners.get(jobId)?.delete(listener);
    };
  }

  /**
   * Delete a frame from a completed job.
   * Removes the PNG file and marks the frame as deleted.
   */
  async deleteFrame(jobId: string, frameIndex: number): Promise<boolean> {
    const job = this.jobs.get(jobId);
    if (!job || job.stage !== "COMPLETE") return false;

    const frame = job.frames.find((f) => f.index === frameIndex);
    if (!frame) return false;

    // Delete the PNG file
    if (frame.path) {
      try {
        const fs = await import("fs/promises");
        await fs.unlink(frame.path);
      } catch { /* file may already be gone */ }
    }

    // Remove from frames array
    job.frames = job.frames.filter((f) => f.index !== frameIndex);
    job.edited = true;
    job.updatedAt = new Date();

    this.emit(jobId, {
      type: "job:frame-deleted",
      data: { index: frameIndex },
    });

    return true;
  }

  /**
   * Re-capture a frame using the same snapshot.
   */
  async recaptureFrame(jobId: string, frameIndex: number): Promise<FrameResult | null> {
    const job = this.jobs.get(jobId);
    if (!job || job.stage !== "COMPLETE") return null;

    const snapshot = job.snapshots[frameIndex];
    if (!snapshot) return null;

    return this.captureOneFrame(job, frameIndex, snapshot);
  }

  /**
   * Re-capture a frame using a nearby alternative snapshot.
   */
  async recaptureAlternative(
    jobId: string,
    frameIndex: number,
    alternativeTimestamp: string
  ): Promise<FrameResult | null> {
    const job = this.jobs.get(jobId);
    if (!job || job.stage !== "COMPLETE") return null;

    const originalSnapshot = job.snapshots[frameIndex];
    if (!originalSnapshot) return null;

    // Use the alternative timestamp with the same URL
    const altSnapshot: CdxRecord = {
      ...originalSnapshot,
      timestamp: alternativeTimestamp,
    };

    // Update the stored snapshot
    job.snapshots[frameIndex] = altSnapshot;

    return this.captureOneFrame(job, frameIndex, altSnapshot);
  }

  /**
   * Get nearby alternative snapshots for a frame.
   */
  async getAlternatives(jobId: string, frameIndex: number): Promise<CdxRecord[]> {
    const job = this.jobs.get(jobId);
    if (!job) return [];

    const snapshot = job.snapshots[frameIndex];
    if (!snapshot) return [];

    return fetchNeighborSnapshots(job.url, snapshot.timestamp, 5);
  }

  /**
   * Re-encode the video after frame edits.
   */
  async reencode(jobId: string): Promise<boolean> {
    const job = this.jobs.get(jobId);
    if (!job || job.stage !== "COMPLETE") return false;

    const successFrames = job.frames.filter((f) => f.success);
    if (successFrames.length < 2) return false;

    // Re-number frame files to be sequential (required for FFmpeg concat)
    const fs = await import("fs/promises");
    const reindexedDir = job.tempDir;

    // Build ordered list of existing frame PNGs and their timestamps
    const orderedPaths: string[] = [];
    const orderedTimestamps: string[] = [];
    for (const frame of successFrames.sort((a, b) => a.index - b.index)) {
      if (frame.path) {
        try {
          await fs.access(frame.path);
          orderedPaths.push(frame.path);
          orderedTimestamps.push(frame.timestamp);
        } catch { /* skip missing files */ }
      }
    }

    if (orderedPaths.length < 2) return false;

    // Signal re-encoding via SSE
    job.stage = "ENCODING";
    job.progress.encoding = { percent: 0, done: false };
    this.emit(jobId, {
      type: "job:stage",
      data: { stage: "ENCODING", progress: job.progress },
    });

    try {
      const videoPath = path.join(job.tempDir, "output.mp4");

      // Delete old video
      try { await fs.unlink(videoPath); } catch { /* ok */ }

      await encodeVideo({
        inputDir: job.tempDir,
        outputPath: videoPath,
        frameFiles: orderedPaths,
        holdSeconds: job.options.holdSeconds,
        resolution: job.options.resolution,
        timestamps: orderedTimestamps,
        overlay: job.options.overlay?.enabled ? { dateFormat: job.options.overlay.dateFormat } : undefined,
        onProgress: (percent: number) => {
          job.progress.encoding = { percent, done: percent >= 100 };
          this.emit(jobId, {
            type: "job:progress",
            data: { stage: "ENCODING", progress: job.progress },
          });
        },
      });

      job.videoPath = videoPath;
      job.progress.encoding = { percent: 100, done: true };
      job.stage = "COMPLETE";
      job.edited = false;
      job.updatedAt = new Date();

      this.emit(jobId, {
        type: "job:complete",
        data: { progress: job.progress },
      });

      return true;
    } catch (err) {
      job.stage = "COMPLETE"; // Revert to COMPLETE so user can retry
      const msg = err instanceof Error ? err.message : "Re-encode failed";
      job.errors.push(msg);
      this.emit(jobId, { type: "job:error", data: { error: msg } });
      return false;
    }
  }

  /**
   * Capture a single frame for re-capture operations.
   */
  private async captureOneFrame(
    job: Job,
    frameIndex: number,
    snapshot: CdxRecord
  ): Promise<FrameResult> {
    const framePath = path.join(
      job.tempDir,
      `frame-${String(frameIndex).padStart(6, "0")}.png`
    );

    const engine = new ScreenshotEngine();
    await engine.initialize();

    try {
      let result = await engine.captureFrame(snapshot, framePath, true);
      result.index = frameIndex;

      // Retry with JS disabled if needed
      if (!result.success && result.retryable) {
        result = await engine.captureFrame(snapshot, framePath, false);
        result.index = frameIndex;
      }

      // Update the frame in the job
      const existingIdx = job.frames.findIndex((f) => f.index === frameIndex);
      if (existingIdx >= 0) {
        job.frames[existingIdx] = result;
      } else {
        job.frames.push(result);
        job.frames.sort((a, b) => a.index - b.index);
      }

      job.edited = true;
      job.updatedAt = new Date();

      this.emit(job.id, {
        type: result.success ? "job:frame-updated" : "job:frame-failed",
        data: {
          index: frameIndex,
          timestamp: snapshot.timestamp,
          success: result.success,
          error: result.error,
        },
      });

      return result;
    } finally {
      await engine.destroy();
    }
  }

  private emit(jobId: string, event: SSEEvent) {
    event.id = String(++this.eventCounter);

    // Buffer last 50 events for reconnection
    const buffer = this.eventBuffers.get(jobId);
    if (buffer) {
      buffer.push(event);
      if (buffer.length > 50) buffer.shift();
    }

    const listeners = this.listeners.get(jobId);
    if (listeners) {
      for (const listener of listeners) {
        try {
          listener(event);
        } catch {
          // Ignore listener errors
        }
      }
    }
  }

  private updateStage(job: Job, stage: Job["stage"]) {
    job.stage = stage;
    job.updatedAt = new Date();
    this.emit(job.id, {
      type: "job:stage",
      data: { stage, progress: job.progress },
    });
  }

  private failJob(job: Job, message: string) {
    job.stage = "ERROR";
    job.errors.push(message);
    job.updatedAt = new Date();
    this.emit(job.id, { type: "job:error", data: { error: message } });
    this.activeJobs = Math.max(0, this.activeJobs - 1);

    // Cleanup temp dir after a delay
    setTimeout(() => this.cleanup(job.id), CONFIG.job.frameCleanupDelayMs);
  }

  private async cleanup(jobId: string) {
    const job = this.jobs.get(jobId);
    if (job) {
      await cleanupTempDir(job.tempDir);
    }
  }

  private async runPipeline(job: Job): Promise<void> {
    this.activeJobs++;

    try {
      // Pre-flight: check FFmpeg
      const hasFfmpeg = await checkFfmpeg();
      if (!hasFfmpeg) {
        throw new Error(
          "FFmpeg is not installed or not on PATH. Please install FFmpeg."
        );
      }

      // Stage 1: ANALYZING
      this.updateStage(job, "ANALYZING");
      const estimate = await estimateCount(job.url);

      if (estimate.total === 0) {
        throw new Error(
          `No Wayback Machine snapshots found for ${job.url}. The site may not have been archived.`
        );
      }

      job.progress.analyzing = { total: estimate.total, done: true };
      this.emit(job.id, {
        type: "job:progress",
        data: { stage: "ANALYZING", progress: job.progress },
      });

      if (job.cancellationToken.cancelled) return;

      // Stage 2: SAMPLING
      this.updateStage(job, "SAMPLING");
      const strategy = determineStrategy(
        estimate.total,
        job.options.maxFrames
      );

      const allRecords: CdxRecord[] = [];
      const fetchOptions: { collapse: string; from?: string; to?: string } = {
        collapse: strategy.collapse,
      };
      if (job.options.dateRange?.from) fetchOptions.from = job.options.dateRange.from;
      if (job.options.dateRange?.to) fetchOptions.to = job.options.dateRange.to;

      for await (const page of fetchAllSnapshots(job.url, fetchOptions)) {
        allRecords.push(...page);
        this.emit(job.id, {
          type: "job:progress",
          data: {
            stage: "SAMPLING",
            recordsFetched: allRecords.length,
          },
        });
        if (job.cancellationToken.cancelled) return;
      }

      const selected = sampleSnapshots(allRecords, strategy.targetFrames);
      job.snapshots = selected;

      job.progress.sampling = {
        totalSnapshots: allRecords.length,
        selectedFrames: selected.length,
        done: true,
      };
      this.emit(job.id, {
        type: "job:progress",
        data: { stage: "SAMPLING", progress: job.progress },
      });

      if (selected.length < 2) {
        throw new Error(
          `Only ${selected.length} unique snapshot(s) found. Need at least 2 to create a video.`
        );
      }

      if (job.cancellationToken.cancelled) return;

      // Stage 3: SCREENSHOTTING
      this.updateStage(job, "SCREENSHOTTING");
      job.progress.screenshotting.total = selected.length;

      const engine = new ScreenshotEngine();
      await engine.initialize();

      try {
        const results = await engine.captureAll(
          selected,
          job.tempDir,
          (result: FrameResult, index: number, total: number) => {
            job.frames.push(result);
            job.progress.screenshotting = {
              total,
              captured: job.frames.filter((f) => f.success).length,
              failed: job.frames.filter((f) => !f.success).length,
              currentTimestamp: result.timestamp,
            };

            this.emit(job.id, {
              type: result.success ? "job:frame-ready" : "job:frame-failed",
              data: {
                index,
                timestamp: result.timestamp,
                success: result.success,
                error: result.error,
                progress: job.progress,
              },
            });
          },
          job.cancellationToken
        );

        const successCount = results.filter((r) => r.success).length;
        const failRate = 1 - successCount / results.length;

        if (successCount < 2) {
          throw new Error(
            `Only ${successCount} frame(s) captured successfully out of ${results.length}. Cannot create video.`
          );
        }

        if (failRate > 0.5) {
          job.errors.push(
            `Warning: ${Math.round(failRate * 100)}% of frames failed to capture.`
          );
        }
      } finally {
        await engine.destroy();
      }

      if (job.cancellationToken.cancelled) return;

      // Stage 4: ENCODING
      this.updateStage(job, "ENCODING");
      const videoPath = path.join(job.tempDir, "output.mp4");

      const successFrames = job.frames.filter((f) => f.success).sort((a, b) => a.index - b.index);

      await encodeVideo({
        inputDir: job.tempDir,
        outputPath: videoPath,
        holdSeconds: job.options.holdSeconds,
        resolution: job.options.resolution,
        timestamps: successFrames.map((f) => f.timestamp),
        overlay: job.options.overlay?.enabled ? { dateFormat: job.options.overlay.dateFormat } : undefined,
        onProgress: (percent: number) => {
          job.progress.encoding = { percent, done: percent >= 100 };
          this.emit(job.id, {
            type: "job:progress",
            data: { stage: "ENCODING", progress: job.progress },
          });
        },
      });

      // Complete
      job.videoPath = videoPath;
      job.progress.encoding = { percent: 100, done: true };
      this.updateStage(job, "COMPLETE");
      this.emit(job.id, {
        type: "job:complete",
        data: { progress: job.progress },
      });

      // Schedule full cleanup (frames + video together, keep them for editing)
      setTimeout(() => this.cleanup(job.id), CONFIG.job.videoRetentionMs);
    } finally {
      this.activeJobs = Math.max(0, this.activeJobs - 1);
    }
  }
}

// Singleton instance
export const jobManager = new JobManager();
