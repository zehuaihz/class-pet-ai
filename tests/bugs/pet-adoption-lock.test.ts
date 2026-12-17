import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  assertTeacherOwnsClassroom: vi.fn(),
  studentFindFirst: vi.fn(),
  studentFindMany: vi.fn(),
  petSpeciesFindMany: vi.fn(),
  transaction: vi.fn(),
  txQueryRaw: vi.fn(),
  txStudentPetFindFirst: vi.fn(),
  txStudentPetCreate: vi.fn(),
}))

vi.mock("@/server/services/classroom.service", () => ({
  assertTeacherOwnsClassroom: mocks.assertTeacherOwnsClassroom,
}))

vi.mock("@/server/db/prisma", () => ({
  prisma: {
    student: { findFirst: mocks.studentFindFirst, findMany: mocks.studentFindMany },
    petSpecies: { findMany: mocks.petSpeciesFindMany },
    $transaction: mocks.transaction,
  },
}))

import { adoptNextPet, assignRandomPet } from "@/server/services/student-pet.service"

const species = [{ key: "cat-orange", name: "橘猫" }, { key: "dog-golden", name: "金毛" }]
const tx = {
  $queryRaw: mocks.txQueryRaw,
  petLevelConfig: { findMany: async () => [] },
  studentPet: { findFirst: mocks.txStudentPetFindFirst, create: mocks.txStudentPetCreate },
}

function lockSql() {
  const call = mocks.txQueryRaw.mock.calls[0]
  return call ? call[0].join("?") : ""
}

describe("B32 one growing pet per student under concurrent calls", () => {
  beforeEach(() => {
    mocks.assertTeacherOwnsClassroom.mockResolvedValue({})
    mocks.petSpeciesFindMany.mockResolvedValue(species)
    mocks.transaction.mockImplementation(async (callback: (client: typeof tx) => unknown) => callback(tx))
    mocks.txQueryRaw.mockResolvedValue([{ id: "student_1" }])
    mocks.txStudentPetFindFirst.mockResolvedValue(null)
    mocks.txStudentPetCreate.mockImplementation(async ({ data }: { data: { studentId: string } }) => ({ id: `pet_${data.studentId}`, ...data }))
  })

  it("adoptNextPet locks the student row before checking for a growing pet", async () => {
    mocks.studentFindFirst.mockResolvedValue({ id: "student_1", classroomId: "class_1" })

    await adoptNextPet("teacher_1", "class_1", "student_1")

    expect(lockSql()).toMatch(/FROM "Student" WHERE "id" = \? FOR UPDATE/)
    expect(mocks.txQueryRaw.mock.invocationCallOrder[0]).toBeLessThan(mocks.txStudentPetFindFirst.mock.invocationCallOrder[0])
  })

  it("assignRandomPet serialises each assignment behind the same student lock", async () => {
    mocks.studentFindMany.mockResolvedValue([{ id: "student_1" }, { id: "student_2" }])

    await assignRandomPet("teacher_1", "class_1", ["student_1", "student_2"])

    expect(mocks.transaction).toHaveBeenCalledTimes(2)
    expect(mocks.txQueryRaw).toHaveBeenCalledTimes(2)
    for (const call of mocks.txQueryRaw.mock.calls) expect(call[0].join("?")).toMatch(/FOR UPDATE/)
  })
})
