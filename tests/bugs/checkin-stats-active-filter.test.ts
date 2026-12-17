import { beforeEach, describe, expect, it, vi } from "vitest"

const statsMocks = vi.hoisted(() => ({
  checkinRecordCount: vi.fn(),
  studentCount: vi.fn(),
  checkinTaskFindMany: vi.fn(),
}))

vi.mock("@/server/db/prisma", () => ({
  prisma: {
    checkinRecord: { count: statsMocks.checkinRecordCount },
    student: { count: statsMocks.studentCount },
    checkinTask: { findMany: statsMocks.checkinTaskFindMany },
  },
}))

vi.mock("@/server/services/classroom.service", () => ({
  assertTeacherOwnsClassroom: vi.fn().mockResolvedValue(undefined),
}))

import { getClassroomCheckinStats } from "@/server/services/checkin-stats.service"

describe("check-in statistics exclude soft-deleted students", () => {
  beforeEach(() => {
    statsMocks.checkinTaskFindMany.mockResolvedValue([{ id: "task_1" }])
    statsMocks.checkinRecordCount.mockResolvedValue(0)
    statsMocks.studentCount.mockResolvedValue(5)
  })

  it("filters every record count and the student total by status ACTIVE", async () => {
    await getClassroomCheckinStats("teacher_1", "classroom_1")

    expect(statsMocks.checkinRecordCount).toHaveBeenCalledTimes(5)
    for (const call of statsMocks.checkinRecordCount.mock.calls) {
      expect(call[0].where).toMatchObject({ taskId: "task_1", student: { status: "ACTIVE" } })
    }
    expect(statsMocks.studentCount).toHaveBeenCalledWith({ where: { classroomId: "classroom_1", status: "ACTIVE" } })
  })

  it("counts approved check-ins as completed", async () => {
    // Query order: COMPLETED, APPROVED, PENDING, REJECTED, MISSED
    statsMocks.checkinRecordCount
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0)

    const [stats] = await getClassroomCheckinStats("teacher_1", "classroom_1")

    expect(stats).toMatchObject({ completedCount: 5, approvedCount: 2, totalStudents: 5, completionRate: 1 })
  })
})
