import { beforeEach, describe, expect, it, vi } from "vitest"
import { Prisma } from "@prisma/client"

const mocks = vi.hoisted(() => ({
  requireTeacher: vi.fn(),
  assertTeacherOwnsClassroom: vi.fn(),
  studentFindFirst: vi.fn(),
  provisionAccount: vi.fn(),
}))

vi.mock("@/server/auth/session", () => ({
  requireTeacher: mocks.requireTeacher,
}))

vi.mock("@/server/services/classroom.service", () => ({
  assertTeacherOwnsClassroom: mocks.assertTeacherOwnsClassroom,
}))

vi.mock("@/server/db/prisma", () => ({
  prisma: { student: { findFirst: mocks.studentFindFirst } },
}))

vi.mock("@/server/services/auth.service", () => ({
  provisionAccount: mocks.provisionAccount,
}))

import { POST } from "@/app/api/v1/classrooms/[classroomId]/accounts/students/route"

const context = { params: Promise.resolve({ classroomId: "class_1" }) }
const provision = (body: unknown) =>
  POST(new Request("http://test.local", { method: "POST", body: JSON.stringify(body) }) as never, context)

const payload = { studentId: "student_1", identifier: "student@example.com", password: "secret-123", role: "STUDENT" }

describe("B31 student/parent account provisioning errors", () => {
  beforeEach(() => {
    mocks.requireTeacher.mockResolvedValue({ teacherProfileId: "teacher_1" })
    mocks.assertTeacherOwnsClassroom.mockResolvedValue({})
  })

  it("returns 404 when the student is not in this classroom", async () => {
    mocks.studentFindFirst.mockResolvedValue(null)

    const response = await provision(payload)

    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({ success: false, error: { code: "NOT_FOUND" } })
    expect(mocks.provisionAccount).not.toHaveBeenCalled()
  })

  it("returns 409 when the identifier is already taken", async () => {
    mocks.studentFindFirst.mockResolvedValue({ id: "student_1", name: "小明" })
    mocks.provisionAccount.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("Unique", { code: "P2002", clientVersion: "6.14.0" }))

    const response = await provision(payload)

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ success: false, error: { code: "CONFLICT" } })
  })

  it("returns the new user id on success", async () => {
    mocks.studentFindFirst.mockResolvedValue({ id: "student_1", name: "小明" })
    mocks.provisionAccount.mockResolvedValue({ id: "user_new" })

    const response = await provision(payload)

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ data: { userId: "user_new" } })
  })
})
