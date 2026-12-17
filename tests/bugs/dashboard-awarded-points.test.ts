import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  studentFindMany: vi.fn(),
  studentCount: vi.fn(),
  studentPetFindMany: vi.fn(),
  pointTransactionFindMany: vi.fn(),
  checkinTaskFindMany: vi.fn(),
  checkinRecordCount: vi.fn(),
}))

vi.mock("@/server/db/prisma", () => ({
  prisma: {
    student: { findMany: mocks.studentFindMany, count: mocks.studentCount },
    studentPet: { findMany: mocks.studentPetFindMany },
    pointTransaction: { findMany: mocks.pointTransactionFindMany },
    checkinTask: { findMany: mocks.checkinTaskFindMany },
    checkinRecord: { count: mocks.checkinRecordCount },
  },
}))

vi.mock("@/server/services/pet-level-config.service", () => ({
  getClassroomThresholds: async () => [0, 10, 30, 60],
}))

import { getClassroomDashboard } from "@/server/services/dashboard.service"

describe("B25 dashboard today points", () => {
  beforeEach(() => {
    mocks.studentPetFindMany.mockResolvedValue([])
    mocks.studentFindMany.mockResolvedValue([])
    mocks.studentCount.mockResolvedValue(5)
    mocks.checkinTaskFindMany.mockResolvedValue([])
    mocks.checkinRecordCount.mockResolvedValue(0)
  })

  it("reports points actually awarded today separately from the net balance", async () => {
    // First call: recent transactions. Second call: all of today's rows.
    mocks.pointTransactionFindMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { delta: 5, source: "MANUAL" },
        { delta: -3, source: "MANUAL" },
        { delta: -2, source: "ROLLBACK" },
        { delta: 10, source: "CHECKIN" },
      ])

    const dashboard = await getClassroomDashboard("classroom_1")

    expect(dashboard.today.pointCount).toBe(10) // net balance change: 5 - 3 - 2 + 10
    expect(dashboard.today.awardedPointCount).toBe(15) // only genuine positive awards: 5 + 10
  })
})
