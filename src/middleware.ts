import { NextResponse, type NextRequest } from "next/server"
import { checkRateLimit } from "@/server/security/rate-limit.service"
import { clientIpFromHeaders } from "@/server/security/client-ip"

const DEFAULT_LOGIN_RATE_LIMIT = 5
const MAX_LOGIN_RATE_LIMIT = 1_000
const LOGIN_RATE_WINDOW_MS = 15 * 60_000
// Paid AI calls are throttled per client so one account cannot run up unbounded provider spend.
const AI_DRAFT_RATE_LIMIT = 30

/**
 * Fails closed: an unset, non-numeric, or absurd `LOGIN_RATE_LIMIT_MAX` falls
 * back to the production default instead of disabling the throttle. The
 * authenticated E2E suites raise it only for the server they spawn.
 */
function loginRateLimit(): number {
  const parsed = Number.parseInt(process.env.LOGIN_RATE_LIMIT_MAX ?? "", 10)
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_LOGIN_RATE_LIMIT
  return Math.min(parsed, MAX_LOGIN_RATE_LIMIT)
}

function clientIp(request: NextRequest): string {
  return clientIpFromHeaders((name) => request.headers.get(name))
}

function tooManyAttempts(retryAfterMs: number) {
  return NextResponse.json(
    // Standard error envelope (data/meta null) plus the wait time so clients can tell the user.
    { success: false, data: null, error: { code: "RATE_LIMIT", message: "Too many login attempts" }, meta: null },
    { status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil(retryAfterMs / 1000))) } },
  )
}

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname
  if (path === "/api/v1/ai/comment-draft" && request.method === "POST") {
    const ai = checkRateLimit(`ai:draft:${clientIp(request)}`, AI_DRAFT_RATE_LIMIT, LOGIN_RATE_WINDOW_MS)
    if (!ai.allowed) return tooManyAttempts(ai.retryAfterMs)
    return NextResponse.next()
  }
  if (path !== "/api/v1/auth/login" || request.method !== "POST") return NextResponse.next()

  const limit = loginRateLimit()
  const ipResult = checkRateLimit(`login:ip:${clientIp(request)}`, limit, LOGIN_RATE_WINDOW_MS)
  if (!ipResult.allowed) return tooManyAttempts(ipResult.retryAfterMs)

  // A per-account ceiling keeps IP rotation from granting unlimited guesses against a
  // single account. It is deliberately loose (10x the per-IP limit): middleware cannot see
  // the authentication outcome, so a tight per-account limit here would let anyone lock a
  // known account out by sending wrong passwords for it. Fine-grained back-off on failed
  // attempts lives in the login route, which does know the outcome.
  // The identifier is hashed so the in-memory key never holds a raw email or phone number.
  const identifier = await readIdentifier(request)
  if (identifier) {
    const identifierResult = checkRateLimit(`login:id:${identifier}`, limit * 10, LOGIN_RATE_WINDOW_MS)
    if (!identifierResult.allowed) return tooManyAttempts(identifierResult.retryAfterMs)
  }

  return NextResponse.next()
}

async function readIdentifier(request: NextRequest): Promise<string | null> {
  try {
    const body = (await request.clone().json()) as { identifier?: unknown }
    const identifier = typeof body?.identifier === "string" ? body.identifier.trim().toLowerCase() : ""
    if (!identifier) return null
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identifier))
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")
  } catch {
    return null
  }
}

export const config = {
  matcher: ["/api/v1/auth/login", "/api/v1/ai/comment-draft"],
}
