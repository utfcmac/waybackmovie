import path from "path";
import type { Browser, Page } from "playwright";
import { CONFIG } from "@/lib/config";
import type { CdxRecord, FrameResult } from "@/lib/models/job";

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class ScreenshotEngine {
  private browser: Browser | null = null;
  private consecutiveFailures = 0;
  private currentDelay: number = CONFIG.screenshot.delayBetweenMs;

  async initialize(): Promise<void> {
    if (this.browser) return;
    const { chromium } = await import("playwright");
    this.browser = await chromium.launch({ headless: true });
  }

  /**
   * Check if a Wayback page returned a rate limit or block page.
   */
  private async isRateLimited(page: Page): Promise<boolean> {
    try {
      const content = await page.content();
      return (
        content.includes("429 Too Many Requests") ||
        content.includes("Blocked") ||
        content.includes("Rate limit") ||
        content.includes("This request has been blocked") ||
        content.includes("Wayback Machine has not archived that URL")
      );
    } catch {
      return false;
    }
  }

  /**
   * Hard timeout wrapper: if the inner function doesn't resolve in `ms`,
   * we force-close the context and return an error.
   */
  private withHardTimeout<T>(
    promise: Promise<T>,
    ms: number,
    onTimeout: () => void
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        onTimeout();
        reject(new Error(`Hard timeout after ${ms}ms`));
      }, ms);
      promise.then(
        (val) => { clearTimeout(timer); resolve(val); },
        (err) => { clearTimeout(timer); reject(err); }
      );
    });
  }

  async captureFrame(
    snapshot: CdxRecord,
    outputPath: string,
    enableJs = true
  ): Promise<FrameResult> {
    if (!this.browser) throw new Error("Browser not initialized");

    const context = await this.browser.newContext({
      viewport: CONFIG.screenshot.viewport,
      javaScriptEnabled: enableJs,
    });

    // Hard timeout: if the entire capture takes longer than timeout + 15s buffer,
    // kill the context to prevent hanging forever
    const hardTimeoutMs = CONFIG.screenshot.timeoutMs + 15_000;

    try {
      const result = await this.withHardTimeout(
        this.doCapture(context, snapshot, outputPath),
        hardTimeoutMs,
        () => { context.close().catch(() => {}); }
      );
      return result;
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Unknown screenshot error";
      return {
        index: 0,
        success: false,
        timestamp: snapshot.timestamp,
        error: msg,
        retryable:
          msg.includes("Timeout") ||
          msg.includes("timeout") ||
          msg.includes("Navigation") ||
          msg.includes("net::") ||
          msg.includes("429"),
      };
    } finally {
      // Attempt graceful close (might already be closed by hard timeout)
      await context.close().catch(() => {});
    }
  }

  private async doCapture(
    context: Awaited<ReturnType<Browser["newContext"]>>,
    snapshot: CdxRecord,
    outputPath: string
  ): Promise<FrameResult> {
    const page = await context.newPage();
    const waybackUrl = `https://web.archive.org/web/${snapshot.timestamp}if_/${snapshot.original}`;

    // Use domcontentloaded instead of load - much faster, less likely to hang
    const response = await page.goto(waybackUrl, {
      waitUntil: "domcontentloaded",
      timeout: CONFIG.screenshot.timeoutMs,
    });

    // Check HTTP status from the main response
    const status = response?.status() ?? 0;
    if (status === 429 || status === 503) {
      return {
        index: 0,
        success: false,
        timestamp: snapshot.timestamp,
        error: `HTTP ${status} - rate limited`,
        retryable: true,
      };
    }

    // Check page content for soft rate limits
    if (await this.isRateLimited(page)) {
      return {
        index: 0,
        success: false,
        timestamp: snapshot.timestamp,
        error: "Rate limited by Wayback Machine",
        retryable: true,
      };
    }

    // Wait for images to load (archive.org serves them slowly)
    // Uses a smart approach: wait until no new network requests for 2s, max 12s total
    try {
      await page.waitForLoadState("networkidle", { timeout: 12_000 });
    } catch {
      // networkidle timeout is acceptable - some pages never stop loading
      // (tracking pixels, infinite polling, broken resources)
    }

    // Additional wait: check if visible images have loaded
    try {
      await page.evaluate(() => {
        return Promise.race([
          Promise.all(
            Array.from(document.querySelectorAll("img"))
              .filter((img) => {
                const rect = img.getBoundingClientRect();
                return rect.top < window.innerHeight && rect.width > 0;
              })
              .map(
                (img) =>
                  img.complete
                    ? Promise.resolve()
                    : new Promise((resolve) => {
                        img.addEventListener("load", resolve, { once: true });
                        img.addEventListener("error", resolve, { once: true });
                      })
              )
          ),
          new Promise((resolve) => setTimeout(resolve, 5000)),
        ]);
      });
    } catch {
      // Evaluate can fail on very old/broken pages - that's ok
    }

    // Hide Wayback Machine toolbar
    await page.addStyleTag({
      content:
        "#wm-ipp-base, #wm-ipp-print, #donato, #wm-ipp { display: none !important; visibility: hidden !important; }",
    });

    await page.waitForTimeout(300);

    await page.screenshot({
      path: outputPath,
      fullPage: false,
      type: "png",
    });

    return {
      index: 0,
      success: true,
      timestamp: snapshot.timestamp,
      path: outputPath,
    };
  }

  /**
   * Capture all frames sequentially with adaptive pacing.
   * Slows down on failures, speeds up on success streaks.
   */
  async captureAll(
    snapshots: CdxRecord[],
    outputDir: string,
    onProgress: (result: FrameResult, index: number, total: number) => void,
    cancellationToken: { cancelled: boolean }
  ): Promise<FrameResult[]> {
    const results: FrameResult[] = [];
    const total = snapshots.length;

    for (let i = 0; i < total; i++) {
      if (cancellationToken.cancelled) break;

      // Pace requests with adaptive delay
      if (i > 0) {
        await delay(this.currentDelay);
      }

      const snapshot = snapshots[i];
      const outputPath = path.join(
        outputDir,
        `frame-${String(i).padStart(6, "0")}.png`
      );

      let result = await this.captureFrame(snapshot, outputPath, true);
      result.index = i;

      // On rate limit: back off hard, then retry
      if (!result.success && result.retryable && result.error?.includes("rate")) {
        this.consecutiveFailures++;
        const backoff = CONFIG.screenshot.backoffDelayMs * this.consecutiveFailures;
        console.log(`Rate limited, backing off ${backoff / 1000}s before retry...`);
        await delay(backoff);

        result = await this.captureFrame(snapshot, outputPath, true);
        result.index = i;
      }

      // On other retryable errors: retry once with JS disabled
      if (!result.success && result.retryable && !result.error?.includes("rate")) {
        await delay(3_000);
        result = await this.captureFrame(snapshot, outputPath, false);
        result.index = i;
      }

      // Adapt pacing based on success/failure
      if (result.success) {
        this.consecutiveFailures = 0;
        // Slowly speed up (min 3s between requests)
        this.currentDelay = Math.max(3_000, this.currentDelay - 500);
      } else {
        this.consecutiveFailures++;
        // Slow down on failures (max 45s between requests)
        this.currentDelay = Math.min(45_000, this.currentDelay + 5_000);
      }

      results.push(result);
      onProgress(result, i, total);
    }

    return results;
  }

  async destroy(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }
}
