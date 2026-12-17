import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

const routeMocks = vi.hoisted(() => ({
  authenticateTeacher: vi.fn(),
  authenticateWithCredentials: vi.fn(),
}))

vi.mock("@/server/services/auth.service", () => ({
  authenticateTeacher: routeMocks.authenticateTeacher,
  authenticateWithCredentials: routeMocks.authenticateWithCredentials,
}))

import { POST } from "@/app/api/v1/auth/login/route"
import { AppError } from "@/server/utils/errors"
import { clearRateLimits } from "@/server/security/rate-limit.service"
import { UserRole } from "@prisma/client"

const invalid = () => new AppError("UNAUTHORIZED", "Invalid credentials")
const activeUser = { id: "user_1", role: UserRole.TEACHER, name: "张老师", status: "ACTIVE", sessionVersion: 0 }

function login(identifier: string) {
  return new NextRequest("http://test.local", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ identifier, password: "wrong-password", loginType: "password" }),
  })
}

function advance(ms: number) {
  vi.setSystemTime(Date.now() + ms)
}

describe("login route per-account back-off", () => {
  beforeEach(() => {
    clearRateLimits()
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.stubEnv("SESSION_SECRET", "unit-test-session-secret-of-at-least-32-chars!!")
    routeMocks.authenticateTeacher.mockRejectedValue(invalid())
    routeMocks.authenticateWithCredentials.mockRejectedValue(invalid())
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  it("lets the first failures through, then applies a growing wait between attempts", async () => {
    const statuses: number[] = []
    for (let attempt = 0; attempt < 5; attempt += 1) statuses.push((await POST(login("teacher@example.com") as never)).status)

    expect(statuses).toEqual([401, 401, 401, 429, 429])
    const throttled = await POST(login("teacher@example.com") as never)
    expect(throttled.headers.get("Retry-After")).toBe("2")
    expect(await throttled.json()).toMatchObject({ success: false, data: null, error: { code: "RATE_LIMIT" } })
  })

  it("never locks an account out: a correct password is accepted as soon as the wait has elapsed", async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      advance(60_000) // an attacker pacing requests to dodge the back-off
      expect((await POST(login("teacher@example.com") as never)).status).toBe(401)
    }
    expect((await POST(login("teacher@example.com") as never)).status).toBe(429) // 8s wait after the 5th failure

    advance(8_000)
    routeMocks.authenticateTeacher.mockResolvedValueOnce(activeUser)
    expect((await POST(login("teacher@example.com") as never)).status).toBe(200)

    // The success cleared the history: the next failure is answered immediately.
    routeMocks.authenticateTeacher.mockRejectedValue(invalid())
    expect((await POST(login("teacher@example.com") as never)).status).toBe(401)
  })

  it("does not let a third party's wrong passwords block the real user coming from another address", async () => {
    // An attacker keeps failing from their own address…
    for (let attempt = 0; attempt < 5; attempt += 1) {
      advance(60_000)
      const attack = login("teacher@example.com")
      attack.headers.set("x-forwarded-for", "203.0.113.9")
      expect((await POST(attack as never)).status).toBe(401)
    }
    const attack = login("teacher@example.com")
    attack.headers.set("x-forwarded-for", "203.0.113.9")
    expect((await POST(attack as never)).status).toBe(429)

    // …while the real teacher's correct password, from their own address, is accepted right away.
    routeMocks.authenticateTeacher.mockResolvedValueOnce(activeUser)
    const real = login("teacher@example.com")
    real.headers.set("x-forwarded-for", "100.64.0.7")
    expect((await POST(real as never)).status).toBe(200)
  })

  it("does not count server-side failures as bad credentials", async () => {
    routeMocks.authenticateTeacher.mockRejectedValue(new AppError("INTERNAL_ERROR", "boom"))
    for (let attempt = 0; attempt < 12; attempt += 1) await POST(login("teacher@example.com") as never)

    routeMocks.authenticateTeacher.mockRejectedValue(invalid())
    expect((await POST(login("teacher@example.com") as never)).status).toBe(401)
  })

  it("normalises the identifier so case and spacing share one history", async () => {
    const variants = ["Teacher@Example.com", "  teacher@example.com  ", "TEACHER@EXAMPLE.COM"]
    const statuses: number[] = []
    for (let round = 0; round < 3; round += 1) {
      for (const identifier of variants) statuses.push((await POST(login(identifier))).status)
    }

    expect(statuses).toEqual([401, 401, 401, 429, 429, 429, 429, 429, 429])
  })

  it("keeps separate histories per account and bounds the key size", async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) await POST(login("student-a@example.com") as never)

    expect((await POST(login("student-b@example.com") as never)).status).toBe(401)
    expect((await POST(login(`${"x".repeat(50_000)}@example.com`))).status).toBe(401)
  })

  it("still authenticates when the identifier is missing (nothing to key the back-off on)", async () => {
    const response = await POST(
      new Request("http://test.local", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password: "x" }),
      }) as never,
    )

    expect(response.status).toBe(401)
    expect(routeMocks.authenticateTeacher).toHaveBeenCalledTimes(1)
  })
})
