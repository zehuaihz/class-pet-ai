import { UserRole } from "@prisma/client"
import { timingSafeEqual } from "node:crypto"
import { z } from "zod"
import { prisma } from "@/server/db/prisma"
import { hashPassword, verifyPassword } from "@/server/auth/password"
import { AppError } from "@/server/utils/errors"

// Passwords are compared verbatim (no trimming): they are stored exactly as set, and
// leading/trailing spaces may be intentional.
const loginSchema = z.object({
  identifier: z.string().trim().min(1),
  password: z.string().min(1),
})

export type LoginInput = z.infer<typeof loginSchema>

function getTeacherCredentials() {
  const email = process.env.TEACHER_LOGIN_EMAIL
  const password = process.env.TEACHER_LOGIN_PASSWORD
  if (!email || !password) throw new AppError("INTERNAL_ERROR", "Teacher login credentials not configured")
  return { email, password }
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

export async function authenticateTeacher(input: unknown) {
  const { identifier, password } = loginSchema.parse(input)
  const credentials = getTeacherCredentials()

  if (!safeEqual(identifier, credentials.email) || !safeEqual(password, credentials.password)) {
    // Fallback: teacher accounts provisioned by an admin log in with their
    // database credentials instead of the env bootstrap account.
    const dbUser = await prisma.user.findFirst({
      where: {
        email: { equals: identifier, mode: "insensitive" },
        role: UserRole.TEACHER,
        status: "ACTIVE",
      },
      include: { credentials: true, teacherProfile: true },
    })
    if (dbUser && dbUser.credentials.length > 0) {
      const matched = dbUser.credentials.find((credential) => verifyPassword(password, credential))
      if (matched && !matched.requireReset) return dbUser
    }
    throw new AppError("UNAUTHORIZED", "Invalid credentials")
  }

  let user = await prisma.user.findUnique({
    where: { email: credentials.email },
    include: { teacherProfile: true, credentials: true },
  })

  if (!user) {
    user = await prisma.user.create({
      data: {
        email: credentials.email,
        name: "张老师",
        role: UserRole.TEACHER,
        credentials: { create: { ...hashPassword(credentials.password) } },
      },
      include: { teacherProfile: true, credentials: true },
    })
  }

  if (user.role !== UserRole.TEACHER) throw new AppError("FORBIDDEN", "Teacher account required")
  // Mirror the credential path: a suspended account must not receive a session.
  if (user.status !== "ACTIVE") throw new AppError("FORBIDDEN", "Account is not active")

  // The env password is only a bootstrap secret: once the account has a stored credential
  // (created on first login, replaced by "change password"), that credential is authoritative
  // and the env password no longer grants access.
  if ((user.credentials ?? []).length > 0) {
    const matched = user.credentials.find((credential) => verifyPassword(password, credential))
    if (!matched || matched.requireReset) throw new AppError("UNAUTHORIZED", "Invalid credentials")
  }

  if (!user.teacherProfile) {
    const teacherProfile = await prisma.teacherProfile.create({ data: { userId: user.id, schoolName: "测试小学" } })
    user = { ...user, teacherProfile }
  }

  return user
}

const credentialLoginSchema = z.object({
  identifier: z.string().trim().min(1),
  password: z.string().min(1),
  role: z.nativeEnum(UserRole),
})

export async function authenticateWithCredentials(input: unknown) {
  const { identifier, password, role } = credentialLoginSchema.parse(input)
  if (role === UserRole.TEACHER) return authenticateTeacher({ identifier, password })

  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: identifier }, { phone: identifier }],
      role,
      status: "ACTIVE",
    },
    include: { credentials: true, studentAccount: true, children: { select: { studentId: true } } },
  })

  if (!user || user.credentials.length === 0) throw new AppError("UNAUTHORIZED", "Invalid credentials")
  const matched = user.credentials.find((credential) => verifyPassword(password, credential))
  if (!matched) throw new AppError("UNAUTHORIZED", "Invalid credentials")
  if (matched.requireReset) throw new AppError("FORBIDDEN", "Password reset required")

  return user
}

export async function setUserPassword(userId: string, password: string) {
  if (password.trim().length < 8) throw new AppError("VALIDATION_ERROR", "Password must be at least 8 characters", 422)
  const { passwordHash, passwordSalt } = hashPassword(password)
  await prisma.passwordCredential.deleteMany({ where: { userId } })
  return prisma.passwordCredential.create({ data: { userId, passwordHash, passwordSalt, requireReset: false } })
}

export async function provisionAccount(input: {
  role: UserRole
  name: string
  email?: string | null
  phone?: string | null
  password: string
  studentId?: string | null
}) {
  // Validate before writing anything: a rejected password must not leave an orphan user behind
  // (it would occupy the identifier and make every retry fail with "账号已存在").
  if (input.password.trim().length < 8) throw new AppError("VALIDATION_ERROR", "Password must be at least 8 characters", 422)
  const { passwordHash, passwordSalt } = hashPassword(input.password)

  // User, credential and student/parent link are created atomically.
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { role: input.role, name: input.name, email: input.email ?? null, phone: input.phone ?? null },
    })
    await tx.passwordCredential.create({ data: { userId: user.id, passwordHash, passwordSalt, requireReset: false } })
    if (input.role === UserRole.PARENT && input.studentId) {
      await tx.parentStudent.create({ data: { parentId: user.id, studentId: input.studentId } })
    }
    if (input.role === UserRole.STUDENT && input.studentId) {
      await tx.student.update({ where: { id: input.studentId }, data: { userId: user.id } })
    }
    return user
  })
}
