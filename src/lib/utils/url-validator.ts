/**
 * Normalize and validate a URL for Wayback Machine lookup.
 * Accepts bare domains (google.com) and full URLs.
 */
export function normalizeUrl(input: string): string {
  let url = input.trim();

  if (!url) throw new Error("URL is required");

  // Add protocol if missing
  if (!/^https?:\/\//i.test(url)) {
    url = `http://${url}`;
  }

  try {
    const parsed = new URL(url);

    if (!parsed.hostname.includes(".")) {
      throw new Error("Invalid hostname");
    }

    // Return without trailing slash for consistency
    return parsed.href.replace(/\/+$/, "");
  } catch {
    throw new Error(`Invalid URL: ${input}`);
  }
}

/**
 * Extract a clean domain for CDX queries.
 */
export function extractDomain(url: string): string {
  try {
    const parsed = new URL(url.startsWith("http") ? url : `http://${url}`);
    return parsed.hostname;
  } catch {
    return url;
  }
}
