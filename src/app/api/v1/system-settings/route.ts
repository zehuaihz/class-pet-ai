import { NextRequest } from "next/server"
import { boundedString } from "@/server/utils/validation"
import { requireTeacher, requireUser } from "@/server/auth/session"
import { getSystemName, setSystemName } from "@/server/services/system-setting.service"
import { jsonError, jsonOk } from "@/server/utils/api"

export async function GET() {
  try {
    // The display name is non-sensitive and rendered by every role's shell, not just teachers'.
    await requireUser()
    return jsonOk({ name: await getSystemName() })
  } catch (error) {
    return jsonError(error)
  }
}

export async function PUT(request: NextRequest) {
  try {
    await requireTeacher()
    const body = await request.json()
    return jsonOk({ name: await setSystemName(boundedString(body.name, "name")) })
  } catch (error) {
    return jsonError(error)
  }
}
