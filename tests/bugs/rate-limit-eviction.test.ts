import { describe, expect, it } from "vitest"

import { checkRateLimit, clearRateLimits } from "@/server/security/rate-limit.service"

const WINDOW_MS = 60_000

describe("rate limiter window semantics", () => {
  it("resets a bucket once its window has expired", async () => {
    clearRateLimits()
    expect(checkRateLimit("short-lived", 5, 1).remaining).toBe(4)
    await new Promise((resolve) => setTimeout(resolve, 5))

    expect(checkRateLimit("short-lived", 5, 1).remaining).toBe(4)
  })

  it("blocks once the limit is reached and reports the remaining window", () => {
    clearRateLimits()
    for (let attempt = 0; attempt < 3; attempt += 1) checkRateLimit("limited", 3, WINDOW_MS)

    const result = checkRateLimit("limited", 3, WINDOW_MS)

    expect(result.allowed).toBe(false)
    expect(result.remaining).toBe(0)
    expect(result.retryAfterMs).toBeGreaterThan(0)
  })

  it("keeps accounts independent", () => {
    clearRateLimits()
    for (let attempt = 0; attempt < 3; attempt += 1) checkRateLimit("account-a", 3, WINDOW_MS)

    expect(checkRateLimit("account-a", 3, WINDOW_MS).allowed).toBe(false)
    expect(checkRateLimit("account-b", 3, WINDOW_MS).allowed).toBe(true)
  })
})
