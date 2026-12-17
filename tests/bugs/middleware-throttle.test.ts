import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
}))

vi.mock("@/server/security/rate-limit.service", () => ({
  checkRateLimit: mocks.checkRateLimit,
}))

import { middleware } from "@/middleware"

function loginPost(headers: Record<string, string> = {}) {
  return new NextRequest("http://test.local/api/v1/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ identifier: "teacher@example.com", password: "x" }),
  })
}

function ipBucketKey() {
  return mocks.checkRateLimit.mock.calls.map((call) => call[0]).find((key) => String(key).startsWith("login:ip:"))
}

describe("login middleware throttling", () => {
  beforeEach(() => {
    mocks.checkRateLimit.mockReset()
    mocks.checkRateLimit.mockReturnValue({ allowed: true, remaining: 1, retryAfterMs: 0 })
    vi.stubEnv("LOGIN_RATE_LIMIT_MAX", "")
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("keys the per-IP bucket on the rightmost X-Forwarded-For hop, not a client-supplied X-Real-IP", async () => {
    await middleware(loginPost({ "x-forwarded-for": "203.0.113.9, 100.64.0.7", "x-real-ip": "10.0.0.1" }))

    expect(ipBucketKey()).toBe("login:ip:100.64.0.7")
  })

  it("falls back to X-Real-IP only when X-Forwarded-For is absent", async () => {
    await middleware(loginPost({ "x-real-ip": "10.0.0.1" }))

    expect(ipBucketKey()).toBe("login:ip:10.0.0.1")
  })

  it("keeps the per-account ceiling loose (10x the per-IP limit) so it cannot be used to lock an account", async () => {
    await middleware(loginPost({ "x-forwarded-for": "100.64.0.7" }))

    const accountCall = mocks.checkRateLimit.mock.calls.find((call) => String(call[0]).startsWith("login:id:"))
    const ipCall = mocks.checkRateLimit.mock.calls.find((call) => String(call[0]).startsWith("login:ip:"))
    expect(accountCall?.[1]).toBe((ipCall?.[1] as number) * 10)
  })

  it("returns the standard error envelope with Retry-After when throttled", async () => {
    mocks.checkRateLimit.mockReturnValueOnce({ allowed: false, remaining: 0, retryAfterMs: 90_000 })

    const response = await middleware(loginPost())
    const payload = await response.json()

    expect(response.status).toBe(429)
    expect(response.headers.get("Retry-After")).toBe("90")
    expect(payload).toMatchObject({ success: false, data: null, error: { code: "RATE_LIMIT" }, meta: null })
  })

  it("throttles paid AI draft requests per client", async () => {
    mocks.checkRateLimit.mockReturnValueOnce({ allowed: false, remaining: 0, retryAfterMs: 1_000 })
    const request = new NextRequest("http://test.local/api/v1/ai/comment-draft", {
      method: "POST",
      headers: { "x-forwarded-for": "100.64.0.9" },
    })

    const response = await middleware(request)

    expect(mocks.checkRateLimit).toHaveBeenCalledWith("ai:draft:100.64.0.9", 30, 15 * 60_000)
    expect(response.status).toBe(429)
  })
})
