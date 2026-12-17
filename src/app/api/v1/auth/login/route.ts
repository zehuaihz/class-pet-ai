import { createHash } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { authenticateTeacher, authenticateWithCredentials } from "@/server/services/auth.service"
import { createSessionToken, isSecureRequest, setSessionCookie } from "@/server/auth/session"
import { recordFailure, remainingFailureWaitMs, resetRateLimit } from "@/server/security/rate-limit.service"
import { clientIpFromHeaders } from "@/server/security/client-ip"
import { AppError } from "@/server/utils/errors"
import { jsonError } from "@/server/utils/api"
import { fail, ok } from "@/server/utils/response-envelope"

// Per-account back-off on FAILED attempts. The middleware only sees requests, so its
// per-account bucket counts every attempt and is kept loose; here the real brute-force
// protection lives: only wrong passwords count, a success clears the history, and the wait
// grows with consecutive failures instead of locking the account for a fixed window.
// The bucket is keyed by account AND client address: a third party sending wrong passwords
// from elsewhere only slows down its own address and cannot keep a legitimate user out,
// while the middleware's per-account ceiling still bounds distributed guessing.
// The key is a digest so its size is bounded.
const ACCOUNT_FAILURE_WINDOW_MS = 15 * 60_000

function accountBucket(identifier: string, ip: string) {
  return `login:account:${createHash("sha256").update(`${identifier}|${ip}`).digest("hex")}`
}

function tooManyAttempts(retryAfterMs: number) {
  return NextResponse.json(fail("RATE_LIMIT", "Too many login attempts"), {
    status: 429,
    headers: { "Retry-After": String(Math.max(1, Math.ceil(retryAfterMs / 1000))) },
  })
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const identifier = typeof body?.identifier === "string" ? body.identifier.trim().toLowerCase() : ""
    const bucket = identifier ? accountBucket(identifier, clientIpFromHeaders((name) => request.headers.get(name))) : null
    if (bucket) {
      const waitMs = remainingFailureWaitMs(bucket)
      if (waitMs > 0) return tooManyAttempts(waitMs)
    }

    try {
      const user = body?.role ? await authenticateWithCredentials(body) : await authenticateTeacher(body)
      if (bucket) resetRateLimit(bucket)
      const token = createSessionToken(user.id, user.sessionVersion ?? 0)

      return NextResponse.json(
        ok({
          user: { id: user.id, role: user.role, name: user.name },
          session: { expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() },
        }),
        { headers: { "Set-Cookie": setSessionCookie(token, isSecureRequest(request)) } },
      )
    } catch (error) {
      if (bucket && error instanceof AppError && error.status === 401) {
        recordFailure(bucket, ACCOUNT_FAILURE_WINDOW_MS)
      }
      throw error
    }
  } catch (error) {
    return jsonError(error)
  }
}
