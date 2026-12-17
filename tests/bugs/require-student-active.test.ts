import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const sessionMocks = vi.hoisted(() => ({
  userFindUnique: vi.fn(),
  cookieValue: { value: "" },
}))

vi.mock("@/server/db/prisma", () => ({
  prisma: { user: { findUnique: sessionMocks.userFindUnique } },
}))

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => sessionMocks.cookieValue }),
}))

import { createSessionToken, requireStudent } from "@/server/auth/session"
import { AppError } from "@/server/utils/errors"

const TEST_SECRET = "unit-test-session-secret-of-at-least-32-chars!!"

describe("B13 requireStudent rejects soft-deleted students", () => {
  beforeEach(() => {
    vi.stubEnv("SESSION_SECRET", TEST_SECRET)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("throws FORBIDDEN when the linked student is soft-deleted", async () => {
    sessionMocks.cookieValue.value = createSessionToken("user_1", 0)
    sessionMocks.userFindUnique.mockResolvedValue({
      id: "user_1",
      role: "STUDENT",
      name: "小明",
      status: "ACTIVE",
      sessionVersion: 0,
      teacherProfile: null,
      studentAccount: { id: "student_1", status: "DELETED" },
      children: [],
    })

    await expect(requireStudent()).rejects.toMatchObject({ code: "FORBIDDEN" })
  })

  it("still allows an active student", async () => {
    sessionMocks.cookieValue.value = createSessionToken("user_2", 0)
    sessionMocks.userFindUnique.mockResolvedValue({
      id: "user_2",
      role: "STUDENT",
      name: "小红",
      status: "ACTIVE",
      sessionVersion: 0,
      teacherProfile: null,
      studentAccount: { id: "student_2", status: "ACTIVE" },
      children: [],
    })

    await expect(requireStudent()).resolves.toMatchObject({ studentId: "student_2" })
  })

  it("maps a rejected student session to a plain AppError", async () => {
    sessionMocks.cookieValue.value = createSessionToken("user_1", 0)
    sessionMocks.userFindUnique.mockResolvedValue({
      id: "user_1",
      role: "STUDENT",
      name: "小明",
      status: "ACTIVE",
      sessionVersion: 0,
      teacherProfile: null,
      studentAccount: { id: "student_1", status: "DELETED" },
      children: [],
    })

    const error = await requireStudent().catch((err: unknown) => err)
    expect(error).toBeInstanceOf(AppError)
    expect((error as AppError).status).toBe(403)
  })
})
