import { describe, expect, it } from "vitest"
import { formatAppClockTime, formatAppDate } from "@/lib/time"

describe("app-timezone date helpers", () => {
  it("returns the Asia/Shanghai calendar date instead of the UTC one", () => {
    // 07:30 on Dec 17 in Shanghai is still Dec 16 in UTC.
    expect(formatAppDate("2026-12-16T23:30:00.000Z")).toBe("2026-12-17")
    expect("2026-12-16T23:30:00.000Z".slice(0, 10)).toBe("2026-12-16") // the old (wrong) approach, for contrast
  })

  it("accepts Date objects and formats the clock without a 24:00 hour", () => {
    expect(formatAppDate(new Date("2026-12-16T16:00:00.000Z"))).toBe("2026-12-17") // midnight Shanghai
    expect(formatAppClockTime(new Date("2026-12-16T16:00:00.000Z"))).toBe("00:00:00")
  })
})
