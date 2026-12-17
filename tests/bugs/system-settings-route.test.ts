import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  requireTeacher: vi.fn(),
  getSystemName: vi.fn(),
}))

vi.mock("@/server/auth/session", () => ({
  requireUser: mocks.requireUser,
  requireTeacher: mocks.requireTeacher,
}))

vi.mock("@/server/services/system-setting.service", () => ({
  getSystemName: mocks.getSystemName,
  setSystemName: vi.fn(),
}))

import { GET, PUT } from "@/app/api/v1/system-settings/route"

describe("B27 system settings access", () => {
  beforeEach(() => {
    mocks.getSystemName.mockResolvedValue("阳光小学")
  })

  it("lets any authenticated role read the display name used by the shared shell", async () => {
    mocks.requireUser.mockResolvedValue({ id: "user_1", role: "STUDENT" })

    const response = await GET()
    const payload = await response.json()

    expect(response.status).toBe(200)
    expect(payload.data.name).toBe("阳光小学")
    expect(mocks.requireTeacher).not.toHaveBeenCalled()
  })

  it("still returns 401 for anonymous callers", async () => {
    const { AppError } = await import("@/server/utils/errors")
    mocks.requireUser.mockRejectedValue(new AppError("UNAUTHORIZED", "Login required"))

    const response = await GET()

    expect(response.status).toBe(401)
  })

  it("keeps the write endpoint teacher-only", async () => {
    const { AppError } = await import("@/server/utils/errors")
    mocks.requireTeacher.mockRejectedValue(new AppError("FORBIDDEN", "Teacher role required"))

    const response = await PUT(new Request("http://test.local", { method: "PUT", body: JSON.stringify({ name: "x" }) }) as never)

    expect(response.status).toBe(403)
  })
})
