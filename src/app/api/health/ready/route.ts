import { NextResponse } from "next/server"
import { prisma } from "@/server/db/prisma"

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`
    return NextResponse.json({ status: "ready", checks: { database: "ok" } })
  } catch (error) {
    // The probe is unauthenticated: log the detail server-side and keep the internal message
    // (which can contain the database host/port) out of the response body.
    console.error("[health/ready] database check failed:", error)
    return NextResponse.json(
      { status: "unavailable", checks: { database: "fail", error: "Database unavailable" } },
      { status: 503 },
    )
  }
}
