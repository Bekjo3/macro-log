import { NextResponse, type NextRequest } from "next/server";

export interface FailureRateLimiterOptions {
  ipWindowMs: number;
  maxIpFailures: number;
  globalWindowMs: number;
  maxGlobalFailures: number;
  ipLockedMessage: string;
  globalLockedMessage: string;
}

/**
 * Resolves the trusted client IP from Azure / reverse-proxy headers.
 */
export function getClientKey(req: NextRequest): string {
  const azureIp = req.headers.get("x-azure-clientip")?.trim();
  if (azureIp) return azureIp;

  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return req.headers.get("x-real-ip")?.trim() || "local";
}

function pruneWindow(timestamps: number[], windowMs: number, now: number): number[] {
  return timestamps.filter((ts) => now - ts < windowMs);
}

/**
 * Creates an in-memory per-IP and global sliding-window brute-force limiter.
 */
export function createFailureRateLimiter(opts: FailureRateLimiterOptions) {
  const failedByIp = new Map<string, number[]>();
  let globalFailedTimestamps: number[] = [];

  function check(req: NextRequest): NextResponse | null {
    const now = Date.now();
    const clientKey = getClientKey(req);

    globalFailedTimestamps = pruneWindow(
      globalFailedTimestamps,
      opts.globalWindowMs,
      now
    );
    if (globalFailedTimestamps.length >= opts.maxGlobalFailures) {
      const oldest = globalFailedTimestamps[0];
      const retryAfterSec = Math.max(
        1,
        Math.ceil((oldest + opts.globalWindowMs - now) / 1000)
      );
      return NextResponse.json(
        { error: opts.globalLockedMessage },
        { status: 429, headers: { "Retry-After": String(retryAfterSec) } }
      );
    }

    const ipRecent = pruneWindow(
      failedByIp.get(clientKey) || [],
      opts.ipWindowMs,
      now
    );
    if (ipRecent.length === 0) {
      failedByIp.delete(clientKey);
    } else {
      failedByIp.set(clientKey, ipRecent);
    }

    if (ipRecent.length >= opts.maxIpFailures) {
      const oldest = ipRecent[0];
      const retryAfterSec = Math.max(
        1,
        Math.ceil((oldest + opts.ipWindowMs - now) / 1000)
      );
      return NextResponse.json(
        { error: opts.ipLockedMessage },
        { status: 429, headers: { "Retry-After": String(retryAfterSec) } }
      );
    }

    return null;
  }

  function recordFailure(req: NextRequest): void {
    const now = Date.now();
    const clientKey = getClientKey(req);
    const ipRecent = pruneWindow(
      failedByIp.get(clientKey) || [],
      opts.ipWindowMs,
      now
    );
    ipRecent.push(now);
    failedByIp.set(clientKey, ipRecent);

    globalFailedTimestamps = pruneWindow(
      globalFailedTimestamps,
      opts.globalWindowMs,
      now
    );
    globalFailedTimestamps.push(now);
  }

  function clear(req: NextRequest): void {
    const clientKey = getClientKey(req);
    failedByIp.delete(clientKey);
    globalFailedTimestamps = [];
  }

  return { check, recordFailure, clear };
}
