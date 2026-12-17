import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  requireTeacher: vi.fn(),
  assertTeacherOwnsClassroom: vi.fn(),
  getClassroomDashboard: vi.fn(),
}))

vi.mock("@/server/auth/session", () => ({ requireTeacher: mocks.requireTeacher }))
vi.mock("@/server/services/classroom.service", () => ({ assertTeacherOwnsClassroom: mocks.assertTeacherOwnsClassroom }))
vi.mock("@/server/services/dashboard.service", () => ({ getClassroomDashboard: mocks.getClassroomDashboard }))

import { GET } from "@/app/api/v1/classrooms/[classroomId]/screen/route"

describe("B25 classroom screen points", () => {
  beforeEach(() => {
    mocks.requireTeacher.mockResolvedValue({ teacherProfileId: "teacher_1" })
    mocks.assertTeacherOwnsClassroom.mockResolvedValue({ name: "三年级2班" })
  })

  it("exposes awarded points separately from the net balance", async () => {
    mocks.getClassroomDashboard.mockResolvedValue({ today: { pointCount: 10, awardedPointCount: 15 }, pet: null, topStudents: [], recentTransactions: [], activeTasks: [] })

    const response = await GET(new Request("http://test.local") as never, { params: Promise.resolve({ classroomId: "class_1" }) })
    const payload = await response.json()

    expect(payload.data.todayPointCount).toBe(10)
    expect(payload.data.todayAwardedPointCount).toBe(15)
  })
})
