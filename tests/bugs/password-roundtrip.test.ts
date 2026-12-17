import { beforeEach, describe, expect, it, vi } from "vitest"
import { UserRole } from "@prisma/client"

const mocks = vi.hoisted(() => ({
  credentialCreate: vi.fn(),
  credentialDeleteMany: vi.fn(),
  userFindFirst: vi.fn(),
}))

vi.mock("@/server/db/prisma", () => ({
  prisma: {
    passwordCredential: { create: mocks.credentialCreate, deleteMany: mocks.credentialDeleteMany },
    user: { findFirst: mocks.userFindFirst },
  },
}))

import { authenticateWithCredentials, setUserPassword } from "@/server/services/auth.service"

const padded = { identifier: "student@example.com", password: "  padded-pass-123  ", role: UserRole.STUDENT }

function storedUser(credentials: unknown) {
  return { id: "user_1", role: "STUDENT", status: "ACTIVE", credentials: [credentials], teacherProfile: null, studentAccount: { id: "student_1" }, children: [] }
}

describe("B19 password round-trip", () => {
  beforeEach(() => {
    mocks.credentialDeleteMany.mockResolvedValue({ count: 0 })
    mocks.credentialCreate.mockImplementation(async ({ data }: { data: { passwordHash: string; passwordSalt: string } }) => data)
  })

  it("lets a password stored with surrounding spaces log in verbatim", async () => {
    const stored = await setUserPassword("user_1", "  padded-pass-123  ")
    mocks.userFindFirst.mockResolvedValue(storedUser(stored))

    await expect(authenticateWithCredentials(padded)).resolves.toMatchObject({ id: "user_1" })
  })

  it("still rejects a wrong password", async () => {
    const stored = await setUserPassword("user_1", "correct-pass-123")
    mocks.userFindFirst.mockResolvedValue(storedUser(stored))

    await expect(authenticateWithCredentials({ ...padded, password: "wrong-pass-123" })).rejects.toMatchObject({ code: "UNAUTHORIZED" })
  })
})
