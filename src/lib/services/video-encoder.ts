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
  /** Timestamps (YYYYMMDDHHMMSS) per frame, 1:1 with frameFiles order. */
  timestamps?: string[];
  /** Overlay settings for date display. */
  overlay?: { dateFormat: "eu" | "us" };
}

/**
 * Format a Wayback 14-char timestamp as a display date.
 * EU: DD.MM.YYYY, US: MM/DD/YYYY
 */
function formatOverlayDate(ts: string, format: "eu" | "us"): string {
  const y = ts.slice(0, 4);
  const m = ts.slice(4, 6);
  const d = ts.slice(6, 8);
  return format === "eu" ? `${d}.${m}.${y}` : `${m}/${d}/${y}`;
}

/**
 * Burn date overlay onto frame PNGs using sharp + SVG text.
 * Creates copies with "-overlay" suffix, returns new file paths.
 */
async function burnOverlayOnFrames(
  frameFiles: string[],
  timestamps: string[],
  dateFormat: "eu" | "us"
): Promise<string[]> {
  const sharp = (await import("sharp")).default;
  const overlayPaths: string[] = [];

  for (let i = 0; i < frameFiles.length; i++) {
    const text = formatOverlayDate(timestamps[i], dateFormat);
    const parsed = path.parse(frameFiles[i]);
    const overlayPath = path.join(parsed.dir, `${parsed.name}-overlay${parsed.ext}`);

    // Get image dimensions
    const meta = await sharp(frameFiles[i]).metadata();
    const imgW = meta.width ?? 1280;
    const imgH = meta.height ?? 800;

    // SVG text overlay: white text on semi-transparent black box, bottom-left
    const fontSize = Math.round(imgH * 0.03);
    const padX = 24;
    const padY = 8;
    const boxW = fontSize * text.length * 0.62 + padX * 2;
    const boxH = fontSize + padY * 2;
    const boxX = 20;
    const boxY = imgH - boxH - 20;

    const svg = `<svg width="${imgW}" height="${imgH}">
      <rect x="${boxX}" y="${boxY}" width="${boxW}" height="${boxH}" rx="4" fill="rgba(0,0,0,0.55)"/>
      <text x="${boxX + padX}" y="${boxY + padY + fontSize * 0.85}" font-family="monospace, sans-serif" font-size="${fontSize}" fill="white">${text}</text>
    </svg>`;

    await sharp(frameFiles[i])
      .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
      .toFile(overlayPath);

    overlayPaths.push(overlayPath);
  }

  return overlayPaths;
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

  let frameFiles = options.frameFiles ?? await getOrderedFrames(options.inputDir);
  if (frameFiles.length === 0) {
    throw new Error("No frames found to encode");
  }

  // Burn date overlay onto frames if enabled
  let overlayFiles: string[] | null = null;
  if (
    options.overlay &&
    options.timestamps &&
    options.timestamps.length === frameFiles.length
  ) {
    overlayFiles = await burnOverlayOnFrames(
      frameFiles,
      options.timestamps,
      options.overlay.dateFormat
    );
    frameFiles = overlayFiles;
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

    proc.on("close", async (code) => {
      // Clean up overlay files
      if (overlayFiles) {
        for (const f of overlayFiles) {
          try { await fs.unlink(f); } catch { /* ignore */ }
        }
      }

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
