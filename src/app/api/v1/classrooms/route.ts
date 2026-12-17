import { NextRequest } from "next/server"
import { boundedOptionalString, boundedString } from "@/server/utils/validation"
import { requireTeacher } from "@/server/auth/session"
import { prisma } from "@/server/db/prisma"
import { createInviteCode } from "@/server/services/classroom.service"
import { jsonError, jsonOk } from "@/server/utils/api"
import { AppError } from "@/server/utils/errors"

export async function GET() {
  try {
    const teacher = await requireTeacher()
    const classrooms = await prisma.classroom.findMany({
      where: { teacherId: teacher.teacherProfileId },
      include: {
        _count: { select: { students: true } },
        students: { select: { _count: { select: { studentPets: true } } } },
      },
      orderBy: { createdAt: "desc" },
    })

    return jsonOk({
      items: classrooms.map((classroom) => ({
        id: classroom.id,
        name: classroom.name,
        grade: classroom.grade,
        schoolName: classroom.schoolName,
        studentCount: classroom._count.students,
        petCount: classroom.students.reduce((sum, student) => sum + student._count.studentPets, 0),
      })),
    })
  } catch (error) {
    return jsonError(error)
  }
}

export async function POST(request: NextRequest) {
  try {
    const teacher = await requireTeacher()
    const body = await request.json()
    const name = boundedString(body.name, "name")

    if (!name) throw new AppError("VALIDATION_ERROR", "classroom name required", 422)

    const classroom = await prisma.classroom.create({
      data: {
        teacherId: teacher.teacherProfileId,
        name,
        grade: boundedOptionalString(body.grade, "grade") ?? null,
        schoolName: boundedOptionalString(body.schoolName, "schoolName") ?? null,
        inviteCode: createInviteCode(),
      },
    })

    return jsonOk(classroom)
  } catch (error) {
    return jsonError(error)
  }
}
