import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const dbMocks = vi.hoisted(() => ({
  userFindUnique: vi.fn(),
  userFindFirst: vi.fn(),
  userCreate: vi.fn(),
  teacherProfileCreate: vi.fn(),
}))

vi.mock("@/server/db/prisma", () => ({
  prisma: {
    user: { findUnique: dbMocks.userFindUnique, findFirst: dbMocks.userFindFirst, create: dbMocks.userCreate },
    teacherProfile: { create: dbMocks.teacherProfileCreate },
  },
}))

import { authenticateTeacher } from "@/server/services/auth.service"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

describe("authenticateTeacher", () => {
  beforeEach(() => {
    vi.stubEnv("TEACHER_LOGIN_EMAIL", "teacher@example.com")
    vi.stubEnv("TEACHER_LOGIN_PASSWORD", "password123")
  })

  it("rejects invalid credentials", async () => {
    await expect(
      authenticateTeacher({ identifier: "attacker@example.com", password: "password123" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" })
    expect(dbMocks.userFindUnique).not.toHaveBeenCalled()
  })

  it("creates teacher on first valid login", async () => {
    dbMocks.userFindUnique.mockResolvedValue(null)
    dbMocks.userCreate.mockResolvedValue({
      id: "user_1",
      role: "TEACHER",
      name: "张老师",
      status: "ACTIVE",
      teacherProfile: null,
    })
    dbMocks.teacherProfileCreate.mockResolvedValue({ id: "tp_1", schoolName: "测试小学" })

    const user = await authenticateTeacher({
      identifier: "teacher@example.com",
      password: "password123",
    })

    expect(user.id).toBe("user_1")
    expect(user.role).toBe("TEACHER")
    expect(user.teacherProfile?.id).toBe("tp_1")
  })

  it("stops honouring the env bootstrap password once the account has a stored credential", async () => {
    // The stored credential was set through "change password"; the env secret must no longer work.
    dbMocks.userFindUnique.mockResolvedValue({
      id: "user_1",
      role: "TEACHER",
      name: "张老师",
      status: "ACTIVE",
      teacherProfile: { id: "tp_1", schoolName: "测试小学" },
      credentials: [{ passwordHash: "not-the-env-password", passwordSalt: "salt", requireReset: false }],
    })

    await expect(
      authenticateTeacher({ identifier: "teacher@example.com", password: "password123" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" })
  })

  it("refuses to issue a session for a suspended teacher", async () => {
    dbMocks.userFindUnique.mockResolvedValue({
      id: "user_1",
      role: "TEACHER",
      name: "张老师",
      status: "SUSPENDED",
      teacherProfile: { id: "tp_1" },
    })

    await expect(
      authenticateTeacher({ identifier: "teacher@example.com", password: "password123" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
  })
})
