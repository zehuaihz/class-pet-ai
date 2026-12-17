import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  requireTeacher: vi.fn(),
  assertTeacherOwnsClassroom: vi.fn(),
  pointRuleCreate: vi.fn(),
}))

vi.mock("@/server/auth/session", () => ({ requireTeacher: mocks.requireTeacher }))
vi.mock("@/server/services/classroom.service", () => ({ assertTeacherOwnsClassroom: mocks.assertTeacherOwnsClassroom }))
vi.mock("@/server/db/prisma", () => ({
  prisma: { pointRule: { create: mocks.pointRuleCreate } },
}))

import { POST as createRule } from "@/app/api/v1/classrooms/[classroomId]/point-rules/route"
import { boundedOptionalString, boundedString, MAX_TEXT_LENGTH } from "@/server/utils/validation"
import { AppError } from "@/server/utils/errors"

const context = { params: Promise.resolve({ classroomId: "class_1" }) }
const post = (body: unknown) =>
  new Request("http://test.local", { method: "POST", body: JSON.stringify(body) }) as never

describe("teacher free-text fields are bounded to 2000 characters", () => {
  beforeEach(() => {
    mocks.requireTeacher.mockResolvedValue({ teacherProfileId: "teacher_1" })
    mocks.assertTeacherOwnsClassroom.mockResolvedValue(undefined)
    mocks.pointRuleCreate.mockReset()
  })

  it("exports the shared limit", () => {
    expect(MAX_TEXT_LENGTH).toBe(2000)
  })

  it("boundedString trims, accepts the limit and rejects one character more with a 422 AppError", () => {
    expect(boundedString("  ok  ", "name")).toBe("ok")
    expect(boundedString("x".repeat(2000), "name")).toHaveLength(2000)
    expect(() => boundedString("x".repeat(2001), "name")).toThrow(AppError)
    try {
      boundedString("x".repeat(2001), "name")
    } catch (error) {
      expect((error as AppError).status).toBe(422)
      expect((error as AppError).message).toContain("name must be at most 2000 characters")
    }
  })

  it("boundedOptionalString keeps absent fields absent and only checks strings", () => {
    expect(boundedOptionalString(undefined, "grade")).toBeUndefined()
    expect(boundedOptionalString(null, "grade")).toBeNull()
    expect(boundedOptionalString(42, "grade")).toBe("42")
    expect(() => boundedOptionalString("x".repeat(2001), "grade")).toThrow(AppError)
  })

  it("point rule creation returns 422 instead of storing an over-long name or category", async () => {
    const tooLongName = await createRule(post({ name: "x".repeat(2001), pointDelta: 1 }), context)
    expect(tooLongName.status).toBe(422)

    const tooLongCategory = await createRule(post({ name: "作业优秀", pointDelta: 1, category: "y".repeat(2001) }), context)
    expect(tooLongCategory.status).toBe(422)
    expect(mocks.pointRuleCreate).not.toHaveBeenCalled()

    mocks.pointRuleCreate.mockResolvedValue({ id: "rule_1" })
    const ok = await createRule(post({ name: "作业优秀", pointDelta: 1, category: "学习" }), context)
    expect(ok.status).toBe(200)
  })
})
