import { z } from "zod"
import { AppError } from "@/server/utils/errors"

/**
 * Upper bound for every free-text field a teacher can write (names, reasons, descriptions,
 * notes, identifiers). Keeps rows small in lists and CSV exports and stops a single request
 * from storing megabytes of text.
 */
export const MAX_TEXT_LENGTH = 2000

/** Trimmed, non-empty text of at most MAX_TEXT_LENGTH characters. */
export const boundedText = z.string().trim().min(1).max(MAX_TEXT_LENGTH)

/** Text of at most MAX_TEXT_LENGTH characters that may also be absent, null or empty. */
export const boundedTextOptional = z.string().trim().max(MAX_TEXT_LENGTH).nullable().optional()

/** Coerce an ad-hoc body field to a trimmed string, rejecting longer values with 422. */
export function boundedString(value: unknown, field: string): string {
  const text = String(value ?? "").trim()
  if (text.length > MAX_TEXT_LENGTH) {
    throw new AppError("VALIDATION_ERROR", `${field} must be at most ${MAX_TEXT_LENGTH} characters`, 422)
  }
  return text
}

/**
 * Pass an optional body field through (undefined stays undefined so partial updates skip it,
 * null stays null), stringify other non-string values, and reject text over MAX_TEXT_LENGTH with 422.
 */
export function boundedOptionalString(value: unknown, field: string): string | null | undefined {
  if (value === undefined || value === null) return value
  const text = typeof value === "string" ? value : String(value)
  if (text.length > MAX_TEXT_LENGTH) {
    throw new AppError("VALIDATION_ERROR", `${field} must be at most ${MAX_TEXT_LENGTH} characters`, 422)
  }
  return text
}
