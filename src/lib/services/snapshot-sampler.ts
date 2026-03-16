import type { CdxRecord } from "@/lib/models/job";
import { CONFIG } from "@/lib/config";

export interface SamplingStrategy {
  collapse: string;
  targetFrames: number;
}

/**
 * Determine CDX query strategy based on estimated snapshot count.
 * Uses server-side collapse to reduce data before it reaches us.
 */
export function determineStrategy(
  estimatedTotal: number,
  maxFrames?: number
): SamplingStrategy {
  const target = maxFrames ?? CONFIG.sampling.defaultTargetFrames;

  if (estimatedTotal <= target) {
    return { collapse: "digest", targetFrames: estimatedTotal };
  }
  if (estimatedTotal <= 5_000) {
    return { collapse: "timestamp:8", targetFrames: target }; // 1 per day
  }
  if (estimatedTotal <= 50_000) {
    return { collapse: "timestamp:6", targetFrames: target }; // 1 per month
  }
  // Massive sites: collapse to monthly, then sample in-memory
  return { collapse: "timestamp:6", targetFrames: target };
}

/**
 * Parse a CDX timestamp (YYYYMMDDhhmmss) to a Date.
 */
function parseTimestamp(ts: string): number {
  const year = parseInt(ts.slice(0, 4));
  const month = parseInt(ts.slice(4, 6)) - 1;
  const day = parseInt(ts.slice(6, 8));
  const hour = parseInt(ts.slice(8, 10)) || 0;
  const minute = parseInt(ts.slice(10, 12)) || 0;
  const second = parseInt(ts.slice(12, 14)) || 0;
  return new Date(year, month, day, hour, minute, second).getTime();
}

/**
 * Deduplicate records by content digest.
 * Keeps the first occurrence of each unique digest.
 */
function deduplicateByDigest(records: CdxRecord[]): CdxRecord[] {
  const seen = new Set<string>();
  return records.filter((r) => {
    if (seen.has(r.digest)) return false;
    seen.add(r.digest);
    return true;
  });
}

/**
 * Sample snapshots using uniform temporal distribution.
 *
 * Divides the total time span into `targetFrames` equal intervals
 * and picks the snapshot closest to each interval's midpoint.
 */
export function sampleSnapshots(
  records: CdxRecord[],
  targetFrames: number
): CdxRecord[] {
  // Step 1: Deduplicate by content
  const unique = deduplicateByDigest(records);

  if (unique.length <= targetFrames) {
    return unique;
  }

  // Step 2: Parse timestamps and sort
  const withTime = unique.map((r) => ({
    record: r,
    time: parseTimestamp(r.timestamp),
  }));
  withTime.sort((a, b) => a.time - b.time);

  // Step 3: Uniform temporal sampling
  const startTime = withTime[0].time;
  const endTime = withTime[withTime.length - 1].time;
  const intervalMs = (endTime - startTime) / targetFrames;

  const sampled: CdxRecord[] = [];
  let searchStart = 0;

  for (let i = 0; i < targetFrames; i++) {
    const targetTime = startTime + intervalMs * (i + 0.5);

    // Binary search for closest record
    let lo = searchStart;
    let hi = withTime.length - 1;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (withTime[mid].time < targetTime) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }

    // Check neighbors for closest
    let bestIdx = lo;
    if (lo > 0) {
      const diffCurrent = Math.abs(withTime[lo].time - targetTime);
      const diffPrev = Math.abs(withTime[lo - 1].time - targetTime);
      if (diffPrev < diffCurrent) bestIdx = lo - 1;
    }

    const candidate = withTime[bestIdx].record;

    // Avoid consecutive duplicates
    if (
      sampled.length === 0 ||
      sampled[sampled.length - 1].timestamp !== candidate.timestamp
    ) {
      sampled.push(candidate);
    }

    // Advance search start for next iteration
    searchStart = Math.max(0, bestIdx - 1);
  }

  return sampled;
}
