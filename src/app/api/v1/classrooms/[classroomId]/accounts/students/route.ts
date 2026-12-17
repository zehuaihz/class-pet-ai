import { NextRequest } from "next/server"
import { boundedText } from "@/server/utils/validation"
import { z } from "zod"
import { Prisma, UserRole } from "@prisma/client"
import { requireTeacher } from "@/server/auth/session"
import { prisma } from "@/server/db/prisma"
import { assertTeacherOwnsClassroom } from "@/server/services/classroom.service"
import { provisionAccount } from "@/server/services/auth.service"
import { jsonError, jsonOk } from "@/server/utils/api"
import { AppError } from "@/server/utils/errors"

const provisionSchema = z.object({
  studentId: z.string().min(1),
  identifier: boundedText,
  // Same rule as the service (at least 8 non-space characters) so a rejected password never leaves an orphan user.
  password: z.string().refine((value) => value.trim().length >= 8, "Password must be at least 8 characters"),
  role: z.enum([UserRole.STUDENT, UserRole.PARENT]),
})

export async function POST(request: NextRequest, context: { params: Promise<{ classroomId: string }> }) {
  try {
    const teacher = await requireTeacher()
    const { classroomId } = await context.params
    await assertTeacherOwnsClassroom(teacher.teacherProfileId, classroomId)
    const input = provisionSchema.parse(await request.json())

    const student = await prisma.student.findFirst({ where: { id: input.studentId, classroomId } })
    if (!student) throw new AppError("NOT_FOUND", "学生不存在", 404)

    try {
      const user = await provisionAccount({
        role: input.role,
        name: input.role === UserRole.PARENT ? `${student.name}家长` : student.name,
        email: input.identifier,
        password: input.password,
        studentId: student.id,
      })
      return jsonOk({ userId: user.id })
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new AppError("CONFLICT", "该账号已存在", 409)
      }
      throw error
    }
  } catch (error) {
    return jsonError(error)
  }
}
