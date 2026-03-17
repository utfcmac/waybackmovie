import { CONFIG } from "@/lib/config";
import { RateLimiter } from "@/lib/utils/rate-limiter";
import { withRetry, isRetryableError } from "@/lib/utils/retry";
import type { CdxRecord } from "@/lib/models/job";

const rateLimiter = new RateLimiter(CONFIG.cdx.ratePerMinute);

interface CdxEstimate {
  total: number;
  oldest: string;
  newest: string;
}

interface CdxFetchOptions {
  from?: string;
  to?: string;
  collapse?: string;
  filter?: string;
}

/**
 * Estimate the total number of snapshots for a URL.
 * Uses withRetry for each CDX call, runs count + boundaries in parallel.
 * Throws on failure so the caller can show a real error.
 */
export async function estimateCount(url: string): Promise<CdxEstimate> {
  const fetchCdx = (extra: Record<string, string>): Promise<string> =>
    withRetry(
      async () => {
        const params = new URLSearchParams({
          url,
          output: "json",
          filter: "statuscode:200",
          ...extra,
        });
        const res = await fetch(`${CONFIG.cdx.baseUrl}?${params}`, {
          signal: AbortSignal.timeout(20_000),
        });
        if (!res.ok) {
          throw new Error(`CDX API returned ${res.status}`);
        }
        return res.text();
      },
      { maxRetries: 3, baseDelayMs: 3_000, maxDelayMs: 15_000 }
    );

  // Run count query first (most important), then boundaries
  const countText = await fetchCdx({ showNumPages: "true" });

  // Parse page count
  let total = 0;
  try {
    const parsed = JSON.parse(countText.trim());
    if (Array.isArray(parsed) && parsed.length >= 2) {
      total = parseInt(parsed[1][0], 10);
    } else {
      total = parseInt(countText.trim(), 10);
    }
  } catch {
    total = parseInt(countText.trim(), 10);
  }

  if (isNaN(total) || total <= 0) {
    return { total: 0, oldest: "", newest: "" };
  }

  // Default CDX page size is ~150,000 entries
  total = total * 150_000;

  // Fetch boundaries (non-critical - don't fail the whole estimate if these fail)
  let oldest = "";
  let newest = "";
  try {
    const [oldestText, newestText] = await Promise.all([
      fetchCdx({ fl: "timestamp", limit: "1" }),
      fetchCdx({ fl: "timestamp", limit: "-1" }),
    ]);

    try {
      const data = JSON.parse(oldestText.trim());
      if (Array.isArray(data) && data.length > 1) oldest = data[1][0];
    } catch { /* ignore */ }

    try {
      const data = JSON.parse(newestText.trim());
      if (Array.isArray(data) && data.length > 1) newest = data[1][0];
    } catch { /* ignore */ }
  } catch {
    // Boundary queries failed - still return the count
  }

  return { total, oldest, newest };
}

/**
 * Fetch all snapshots using resumeKey-based pagination.
 * Yields pages of CdxRecords.
 */
/**
 * Find nearby snapshots for a given URL and timestamp.
 * Returns up to `count` snapshots closest to the given timestamp (excluding it).
 * Useful for finding alternatives when a snapshot renders badly.
 */
export async function fetchNeighborSnapshots(
  url: string,
  timestamp: string,
  count = 5
): Promise<CdxRecord[]> {
  await rateLimiter.wait();

  // Fetch a window of snapshots around the timestamp
  // We request a few before and a few after
  const results: CdxRecord[] = [];

  // Snapshots just before the given timestamp
  const beforeParams = new URLSearchParams({
    url,
    output: "json",
    fl: "timestamp,original,statuscode,digest",
    filter: "statuscode:200",
    to: timestamp,
    limit: `-${count}`,
  });

  // Snapshots just after the given timestamp
  const afterParams = new URLSearchParams({
    url,
    output: "json",
    fl: "timestamp,original,statuscode,digest",
    filter: "statuscode:200",
    from: timestamp,
    limit: String(count + 1), // +1 because 'from' is inclusive
  });

  const fetchRecords = async (params: URLSearchParams): Promise<CdxRecord[]> => {
    try {
      const res = await withRetry(
        async () => {
          const r = await fetch(`${CONFIG.cdx.baseUrl}?${params}`, {
            signal: AbortSignal.timeout(15_000),
          });
          if (!r.ok) throw new Error(`CDX API error: ${r.status}`);
          return r;
        },
        { maxRetries: 2, baseDelayMs: 2_000 }
      );

      const data = await res.json();
      if (!Array.isArray(data) || data.length <= 1) return [];

      const records: CdxRecord[] = [];
      for (let i = 1; i < data.length; i++) {
        const row = data[i];
        if (Array.isArray(row) && row.length >= 4) {
          records.push({
            timestamp: row[0],
            original: row[1],
            statuscode: row[2],
            digest: row[3],
          });
        }
      }
      return records;
    } catch {
      return [];
    }
  };

  await rateLimiter.wait();
  const [before, after] = await Promise.all([
    fetchRecords(beforeParams),
    fetchRecords(afterParams),
  ]);

  // Merge and deduplicate, exclude exact match
  const seen = new Set<string>();
  for (const r of [...before, ...after]) {
    if (r.timestamp !== timestamp && !seen.has(r.timestamp)) {
      seen.add(r.timestamp);
      results.push(r);
    }
  }

  // Sort by proximity to the target timestamp
  results.sort(
    (a, b) =>
      Math.abs(Number(a.timestamp) - Number(timestamp)) -
      Math.abs(Number(b.timestamp) - Number(timestamp))
  );

  return results.slice(0, count);
}

export async function* fetchAllSnapshots(
  url: string,
  options: CdxFetchOptions = {}
): AsyncGenerator<CdxRecord[]> {
  let resumeKey: string | undefined;
  let hasMore = true;

  while (hasMore) {
    await rateLimiter.wait();

    const params = new URLSearchParams({
      url,
      output: "json",
      fl: "timestamp,original,statuscode,digest",
      filter: options.filter ?? "statuscode:200",
      limit: String(CONFIG.cdx.pageSize),
      showResumeKey: "true",
    });

    if (options.collapse) params.set("collapse", options.collapse);
    if (options.from) params.set("from", options.from);
    if (options.to) params.set("to", options.to);
    if (resumeKey) params.set("resumeKey", resumeKey);

    const res = await withRetry(
      async () => {
        const r = await fetch(`${CONFIG.cdx.baseUrl}?${params}`);
        if (!r.ok) {
          const err = new Error(`CDX API error: ${r.status}`);
          if (isRetryableError(err)) throw err;
          throw err;
        }
        return r;
      },
      {
        maxRetries: CONFIG.cdx.maxRetries,
        onRetry: (err) => {
          if (err.message.includes("429")) rateLimiter.throttleDown();
        },
      }
    );

    const data = await res.json();

    if (!Array.isArray(data) || data.length <= 1) {
      hasMore = false;
      return;
    }

    // Check for resume key (last element is a 2-element array with empty second item
    // or the API appends it as the last line)
    const records: CdxRecord[] = [];
    const headerRow = data[0]; // ["timestamp", "original", "statuscode", "digest"]

    // The resume key appears after the last data row as a separate array
    // If showResumeKey=true and there are more results, the last line of the response
    // is the resume key (not wrapped in an array in json mode - it's just appended)
    // In practice with JSON output, we check the last rows
    let dataEnd = data.length;

    // Check if last element looks like a resume key (single string in array, or raw string)
    const lastRow = data[data.length - 1];
    if (Array.isArray(lastRow) && lastRow.length === 2 && lastRow[1] === "") {
      // This might be a marker - but usually resume key is separate
      // Let's handle both cases
      resumeKey = lastRow[0];
      dataEnd = data.length - 1;
    } else if (
      Array.isArray(lastRow) &&
      lastRow.length === 1 &&
      typeof lastRow[0] === "string"
    ) {
      resumeKey = lastRow[0];
      dataEnd = data.length - 1;
    } else {
      // No resume key = no more data
      hasMore = false;
    }

    // Parse records (skip header row at index 0)
    for (let i = 1; i < dataEnd; i++) {
      const row = data[i];
      if (Array.isArray(row) && row.length >= 4) {
        records.push({
          timestamp: row[0],
          original: row[1],
          statuscode: row[2],
          digest: row[3],
        });
      }
    }

    if (records.length > 0) {
      yield records;
    }

    // Safety: if we got fewer records than the limit, we're done
    if (records.length < CONFIG.cdx.pageSize) {
      hasMore = false;
    }
  }
}
