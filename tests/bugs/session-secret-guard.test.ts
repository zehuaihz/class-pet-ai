import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { createSessionToken } from "@/server/auth/session"

describe("B17 SESSION_SECRET guard", () => {
  beforeEach(() => {
    vi.stubEnv("SESSION_SECRET", "unit-test-session-secret-of-at-least-32-chars!!")
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("rejects the placeholder shipped in .env.example and docker-compose.yml", () => {
    vi.stubEnv("SESSION_SECRET", "replace-with-a-long-random-secret-of-at-least-32-chars")

    expect(() => createSessionToken("user_1", 0)).toThrow(/SESSION_SECRET/)
  })

  it("rejects any value that still starts with the replace-with placeholder", () => {
    vi.stubEnv("SESSION_SECRET", "replace-with-your-own-secret-0123456789abcdef0123456789")

    expect(() => createSessionToken("user_1", 0)).toThrow(/SESSION_SECRET/)
  })

  it("rejects the placeholder regardless of case and surrounding whitespace", () => {
    vi.stubEnv("SESSION_SECRET", "  Replace-With-Your-Own-Secret-0123456789abcdef")

    expect(() => createSessionToken("user_1", 0)).toThrow(/SESSION_SECRET/)
  })

  it("still rejects the classic weak values", () => {
    vi.stubEnv("SESSION_SECRET", "change-me")

    expect(() => createSessionToken("user_1", 0)).toThrow(/SESSION_SECRET/)
  })

  it("accepts a strong random secret", () => {
    expect(() => createSessionToken("user_1", 0)).not.toThrow()
  })
})
