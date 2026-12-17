import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  queryRaw: vi.fn(),
}))

vi.mock("@/server/db/prisma", () => ({
  prisma: { $queryRaw: mocks.queryRaw },
}))

import { GET } from "@/app/api/health/ready/route"

describe("B37 readiness probe", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("does not leak the raw database error to anonymous callers", async () => {
    mocks.queryRaw.mockRejectedValue(new Error("Can't reach database server at `postgres:5432`"))

    const response = await GET()
    const text = await response.text()

    expect(response.status).toBe(503)
    expect(text).not.toContain("postgres:5432")
    expect(JSON.parse(text)).toMatchObject({ status: "unavailable", checks: { database: "fail" } })
    expect(console.error).toHaveBeenCalled()
  })

  it("reports ready when the database answers", async () => {
    mocks.queryRaw.mockResolvedValue([{ "?column?": 1 }])

    const response = await GET()

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ status: "ready", checks: { database: "ok" } })
  })
})
