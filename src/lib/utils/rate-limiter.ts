/**
 * Token bucket rate limiter.
 * Allows burst up to `bucketSize` and refills at `ratePerMinute`.
 */
export class RateLimiter {
  private tokens: number;
  private lastRefill: number;
  private readonly refillIntervalMs: number;
  private ratePerMinute: number;
  private readonly bucketSize: number;
  private waitQueue: Array<() => void> = [];

  constructor(ratePerMinute: number, bucketSize?: number) {
    this.ratePerMinute = ratePerMinute;
    this.bucketSize = bucketSize ?? Math.max(3, Math.floor(ratePerMinute / 4));
    this.tokens = this.bucketSize;
    this.refillIntervalMs = 60_000 / ratePerMinute;
    this.lastRefill = Date.now();
  }

  private refill() {
    const now = Date.now();
    const elapsed = now - this.lastRefill;
    const newTokens = Math.floor(elapsed / this.refillIntervalMs);
    if (newTokens > 0) {
      this.tokens = Math.min(this.bucketSize, this.tokens + newTokens);
      this.lastRefill = now;
    }
  }

  async wait(): Promise<void> {
    this.refill();
    if (this.tokens > 0) {
      this.tokens--;
      return;
    }
    const waitTime = this.refillIntervalMs - (Date.now() - this.lastRefill);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.refill();
        this.tokens = Math.max(0, this.tokens - 1);
        resolve();
      }, Math.max(0, waitTime));
      this.waitQueue.push(() => clearTimeout(timer));
    });
  }

  /** Halve rate after receiving a 429 */
  throttleDown() {
    this.ratePerMinute = Math.max(2, Math.floor(this.ratePerMinute / 2));
  }

  /** Slowly recover rate */
  throttleUp(originalRate: number) {
    this.ratePerMinute = Math.min(
      originalRate,
      this.ratePerMinute + Math.floor(originalRate / 10)
    );
  }

  destroy() {
    for (const cancel of this.waitQueue) cancel();
    this.waitQueue = [];
  }
}
