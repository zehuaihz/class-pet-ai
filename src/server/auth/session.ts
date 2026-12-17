import { cookies } from "next/headers"
import { createHmac, timingSafeEqual } from "node:crypto"
import { UserRole } from "@prisma/client"
import { prisma } from "@/server/db/prisma"
import { AppError } from "@/server/utils/errors"

export interface CurrentUser {
  id: string
  role: UserRole
  name: string
  status: string
  sessionVersion: number
  teacherProfileId?: string
  studentId?: string
  studentStatus?: string
  childStudentIds?: string[]
}

const SESSION_COOKIE = "class_pet_user_session"
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30

type SessionPayload = {
  userId: string
  v: number
  exp: number
}

const WEAK_SECRETS = new Set(["change-me", "changeme", "secret", ""])
// The placeholder shipped in .env.example / docker-compose.yml is long enough to pass the
// length check, so any unfinished "replace-with-..." value is rejected explicitly.
const PLACEHOLDER_SECRET_PREFIX = "replace-with"

function getSessionSecret() {
  const secret = process.env.SESSION_SECRET
  const isPlaceholder = secret !== undefined && secret.trim().toLowerCase().startsWith(PLACEHOLDER_SECRET_PREFIX)
  if (!secret || WEAK_SECRETS.has(secret) || isPlaceholder || secret.length < 32) {
    throw new AppError("INTERNAL_ERROR", "SESSION_SECRET must be a strong random value of at least 32 characters")
  }
  return secret
}

function encodeSession(payload: SessionPayload) {
  return Buffer.from(JSON.stringify(payload)).toString("base64url")
}

function decodeSession(encoded: string): SessionPayload | null {
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as unknown
    if (typeof parsed !== "object" || parsed === null) return null
    const payload = parsed as Record<string, unknown>
    if (typeof payload.userId !== "string" || typeof payload.exp !== "number" || typeof payload.v !== "number") return null
    return { userId: payload.userId, v: payload.v, exp: payload.exp }
  } catch {
    return null
  }
}

function sign(value: string) {
  return createHmac("sha256", getSessionSecret()).update(value).digest("base64url")
}

function verifyToken(token: string): SessionPayload | null {
  const [payloadPart, signature] = token.split(".")
  if (!payloadPart || !signature) return null
  const expected = sign(payloadPart)
  const left = Buffer.from(signature)
  const right = Buffer.from(expected)
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null
  const payload = decodeSession(payloadPart)
  if (!payload || payload.exp < Math.floor(Date.now() / 1000)) return null
  return payload
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const cookieStore = await cookies()
  const token = cookieStore.get(SESSION_COOKIE)?.value
  if (!token) return null

  const session = verifyToken(token)
  if (!session) return null

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    include: {
      teacherProfile: true,
      studentAccount: { select: { id: true, status: true } },
      children: { select: { studentId: true } },
    },
  })
  if (!user) return null
  if (user.status !== "ACTIVE") return null
  if (user.sessionVersion !== session.v) return null

  return {
    id: user.id,
    role: user.role,
    name: user.name,
    status: user.status,
    sessionVersion: user.sessionVersion,
    teacherProfileId: user.teacherProfile?.id,
    studentId: user.studentAccount?.id,
    studentStatus: user.studentAccount?.status,
    childStudentIds: user.children.map((link) => link.studentId),
  }
}

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser()
  if (!user) throw new AppError("UNAUTHORIZED", "Login required")
  return user
}

export async function requireTeacher() {
  const user = await requireUser()
  if (user.role !== UserRole.TEACHER || !user.teacherProfileId) {
    throw new AppError("FORBIDDEN", "Teacher role required")
  }
  return user as CurrentUser & { teacherProfileId: string }
}

export async function requireStudent() {
  const user = await requireUser()
  if (user.role !== UserRole.STUDENT || !user.studentId) {
    throw new AppError("FORBIDDEN", "Student role required")
  }
  // Soft-deleting a student keeps the login; the student's own status must still gate access.
  if (user.studentStatus !== "ACTIVE") {
    throw new AppError("FORBIDDEN", "Student account is not active")
  }
  return user as CurrentUser & { studentId: string }
}

export async function requireParent() {
  const user = await requireUser()
  if (user.role !== UserRole.PARENT) {
    throw new AppError("FORBIDDEN", "Parent role required")
  }
  return user as CurrentUser & { childStudentIds: string[] }
}

export async function requireAdmin() {
  const user = await requireUser()
  if (user.role !== UserRole.ADMIN) {
    throw new AppError("FORBIDDEN", "Admin role required")
  }
  return user
}

export function createSessionToken(userId: string, sessionVersion: number) {
  const payload = encodeSession({
    userId,
    v: sessionVersion,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  })
  return `${payload}.${sign(payload)}`
}

/**
 * Whether the browser is talking to us over TLS.
 *
 * The `Secure` attribute is a directive to the browser, so it must reflect the
 * protocol the browser actually used. Keying it off `NODE_ENV` alone breaks
 * every login on an HTTP-only deployment (the browser silently drops the
 * cookie), which is why the request is consulted first.
 */
export function isSecureRequest(request?: Request): boolean {
  const forwardedProto = request?.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase()
  if (forwardedProto) return forwardedProto === "https"
  if (request) {
    try {
      return new URL(request.url).protocol === "https:"
    } catch {
      // Fall through to the environment default below.
    }
  }
  return process.env.NODE_ENV === "production"
}

export function setSessionCookie(token: string, secure = isSecureRequest()) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}; Max-Age=${SESSION_TTL_SECONDS}`
}

export function clearSessionCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
}
