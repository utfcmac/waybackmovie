import { spawn } from "child_process";
import fs from "fs/promises";
import path from "path";
import { CONFIG } from "@/lib/config";

export interface EncodeOptions {
  inputDir: string;
  outputPath: string;
  holdSeconds?: number;
  resolution?: { width: number; height: number };
  onProgress?: (percent: number) => void;
  /** Optional explicit list of frame files. If omitted, scans inputDir. */
  frameFiles?: string[];
}

/**
 * Check if FFmpeg is available on the system.
 */
export async function checkFfmpeg(): Promise<boolean> {
  return new Promise((resolve) => {
    const proc = spawn("ffmpeg", ["-version"]);
    proc.on("error", () => resolve(false));
    proc.on("close", (code) => resolve(code === 0));
  });
}

/**
 * Build a concat file for FFmpeg listing all frame PNGs in order.
 * Each frame is held for `holdSeconds` before transitioning.
 */
async function writeConcatFile(
  concatPath: string,
  frameFiles: string[],
  holdSeconds: number
): Promise<void> {
  const lines = frameFiles.map(
    (f) => `file '${f}'\nduration ${holdSeconds.toFixed(4)}`
  );
  // Add last file again without duration (FFmpeg concat requirement)
  if (frameFiles.length > 0) {
    lines.push(`file '${frameFiles[frameFiles.length - 1]}'`);
  }
  await fs.writeFile(concatPath, lines.join("\n"), "utf-8");
}

/**
 * Get ordered list of frame PNG files from a directory.
 */
async function getOrderedFrames(dir: string): Promise<string[]> {
  const files = await fs.readdir(dir);
  return files
    .filter((f) => f.startsWith("frame-") && f.endsWith(".png"))
    .sort()
    .map((f) => path.join(dir, f));
}

/**
 * Encode screenshots into an MP4 video using FFmpeg.
 *
 * Pipeline: concat (hold each frame) → scale/pad → framerate (crossfade) → h264
 *
 * The `framerate` filter with interp_start=192 creates a ~0.5s crossfade
 * between frames while holding each frame steady for ~1.5s.
 */
export async function encode(options: EncodeOptions): Promise<string> {
  const hold = options.holdSeconds ?? CONFIG.video.holdSeconds;
  const width = options.resolution?.width ?? CONFIG.screenshot.viewport.width;
  const height =
    options.resolution?.height ?? CONFIG.screenshot.viewport.height;

  const frameFiles = options.frameFiles ?? await getOrderedFrames(options.inputDir);
  if (frameFiles.length === 0) {
    throw new Error("No frames found to encode");
  }

  const concatPath = path.join(options.inputDir, "frames.txt");
  await writeConcatFile(concatPath, frameFiles, hold);

  // Estimate total output frames for progress tracking
  const totalOutputFrames = Math.ceil(
    frameFiles.length * hold * CONFIG.video.outputFps
  );

  const vf = [
    `scale=${width}:${height}:force_original_aspect_ratio=decrease`,
    `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black`,
    `framerate=fps=${CONFIG.video.outputFps}:interp_start=${CONFIG.video.crossfadeInterp}:interp_end=255:scene=${CONFIG.video.sceneThreshold}`,
  ].join(",");

  const args = [
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    concatPath,
    "-vf",
    vf,
    "-c:v",
    CONFIG.video.codec,
    "-preset",
    CONFIG.video.preset,
    "-crf",
    String(CONFIG.video.crf),
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    "-progress",
    "pipe:1",
    "-y",
    options.outputPath,
  ];

  return new Promise((resolve, reject) => {
    const proc = spawn("ffmpeg", args);
    let stderr = "";

    proc.stdout.on("data", (data: Buffer) => {
      const text = data.toString();
      const frameMatch = text.match(/frame=(\d+)/);
      if (frameMatch && options.onProgress) {
        const currentFrame = parseInt(frameMatch[1], 10);
        const percent = Math.min(
          100,
          Math.round((currentFrame / totalOutputFrames) * 100)
        );
        options.onProgress(percent);
      }
    });

    proc.stderr.on("data", (data: Buffer) => {
      stderr += data.toString();
    });

    proc.on("error", (err) => {
      reject(new Error(`FFmpeg failed to start: ${err.message}`));
    });

    proc.on("close", (code) => {
      if (code === 0) {
        options.onProgress?.(100);
        resolve(options.outputPath);
      } else {
        reject(
          new Error(
            `FFmpeg exited with code ${code}: ${stderr.slice(-500)}`
          )
        );
      }
    });
  });
}
