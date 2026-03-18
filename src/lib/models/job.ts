export type JobStage =
  | "QUEUED"
  | "ANALYZING"
  | "SAMPLING"
  | "SCREENSHOTTING"
  | "ENCODING"
  | "COMPLETE"
  | "ERROR"
  | "CANCELLED";

export interface CdxRecord {
  timestamp: string;
  original: string;
  statuscode: string;
  digest: string;
}

export interface FrameResult {
  index: number;
  success: boolean;
  timestamp: string;
  path?: string;
  error?: string;
  retryable?: boolean;
}

export interface OverlayOptions {
  enabled: boolean;
  dateFormat: "eu" | "us";
}

export interface JobOptions {
  maxFrames?: number;
  holdSeconds?: number;
  dateRange?: { from: string; to: string };
  resolution?: { width: number; height: number };
  overlay?: OverlayOptions;
}

export interface JobProgress {
  analyzing: { total: number | null; done: boolean };
  sampling: {
    totalSnapshots: number;
    selectedFrames: number;
    done: boolean;
  };
  screenshotting: {
    total: number;
    captured: number;
    failed: number;
    currentTimestamp: string;
  };
  encoding: { percent: number; done: boolean };
}

export interface Job {
  id: string;
  url: string;
  options: JobOptions;
  stage: JobStage;
  progress: JobProgress;
  /** Sampled snapshots in order (1:1 with frames by index) */
  snapshots: CdxRecord[];
  frames: FrameResult[];
  videoPath: string | null;
  errors: string[];
  createdAt: Date;
  updatedAt: Date;
  cancellationToken: { cancelled: boolean };
  tempDir: string;
  /** True if frames were edited after initial capture */
  edited: boolean;
}

export interface SSEEvent {
  id?: string;
  type: string;
  data: unknown;
}

export function createInitialProgress(): JobProgress {
  return {
    analyzing: { total: null, done: false },
    sampling: { totalSnapshots: 0, selectedFrames: 0, done: false },
    screenshotting: { total: 0, captured: 0, failed: 0, currentTimestamp: "" },
    encoding: { percent: 0, done: false },
  };
}

export function jobToJSON(job: Job) {
  return {
    id: job.id,
    url: job.url,
    options: job.options,
    stage: job.stage,
    progress: job.progress,
    frameCount: job.frames.length,
    successFrames: job.frames.filter((f) => f.success).length,
    errors: job.errors,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
    hasVideo: job.videoPath !== null,
  };
}
