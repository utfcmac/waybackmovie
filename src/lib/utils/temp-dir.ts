import fs from "fs/promises";
import path from "path";
import { CONFIG } from "@/lib/config";

export async function createTempDir(jobId: string): Promise<string> {
  const dir = path.join(CONFIG.tempDir, jobId);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

export async function cleanupTempDir(dirPath: string): Promise<void> {
  try {
    await fs.rm(dirPath, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors
  }
}

export async function checkDiskSpace(): Promise<boolean> {
  // Simple check: try to write and remove a 1MB file
  const testPath = path.join(CONFIG.tempDir, ".space-check");
  try {
    await fs.mkdir(CONFIG.tempDir, { recursive: true });
    const buffer = Buffer.alloc(1024 * 1024, 0);
    await fs.writeFile(testPath, buffer);
    await fs.unlink(testPath);
    return true;
  } catch {
    return false;
  }
}
