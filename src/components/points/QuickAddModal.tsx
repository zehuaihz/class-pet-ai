"use client"

import { useEffect, useRef, useState } from "react"

interface DefaultRule {
  id: string
  name: string
  pointDelta: number
}

interface StudentTarget {
  id: string
  name: string
  totalPoints: number
}

interface QuickAddModalProps {
  open: boolean
  student: StudentTarget | null
  defaultRules: DefaultRule[]
  /** Optional roster: when given, the dialog lets the teacher pick the target instead of always using `student`. */
  students?: StudentTarget[]
  onSubmit: (input: { studentId: string; delta: number; reason: string; ruleId?: string; idempotencyKey: string }) => Promise<void>
  onOpenChange: (open: boolean) => void
}

// crypto.randomUUID() is only available in secure contexts (HTTPS/localhost).
// The production deployment is plain HTTP, so fall back to getRandomValues.
function createIdempotencyKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
}

export function QuickAddModal({ open, student, defaultRules, students, onSubmit, onOpenChange }: QuickAddModalProps) {
  const [delta, setDelta] = useState(1)
  const [reason, setReason] = useState("")
  const [ruleId, setRuleId] = useState<string | undefined>()
  const [idempotencyKey, setIdempotencyKey] = useState<string>(createIdempotencyKey)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [targetId, setTargetId] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (open) {
      // Every opening starts from a clean slate: the previous student's amount, reason and
      // rule must never carry over into the next award.
      setDelta(1)
      setReason("")
      setRuleId(undefined)
      setError(null)
      setTargetId(student?.id ?? null)
      previousFocusRef.current = document.activeElement as HTMLElement | null
      dialogRef.current?.focus()
    } else {
      previousFocusRef.current?.focus()
    }
  }, [open, student?.id])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onOpenChange(false)
    }
    if (open) window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [open, onOpenChange])

  if (!open || !student) return null

  const target = students?.find((entry) => entry.id === targetId) ?? student

  async function handleSubmit() {
    if (!reason.trim() || submitting || delta === 0) return
    setSubmitting(true)
    setError(null)
    try {
      await onSubmit({
        studentId: target.id,
        delta,
        reason: reason.trim(),
        ruleId,
        idempotencyKey,
      })
      onOpenChange(false)
      setIdempotencyKey(createIdempotencyKey())
    } catch (err) {
      // Surface the failure inside the dialog; the page-level banner is hidden behind the overlay.
      setError(err instanceof Error ? err.message : "加分失败，请重试")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4" onMouseDown={() => onOpenChange(false)}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-add-title"
        tabIndex={-1}
        className="animate-pop-in w-full max-w-md rounded-sticker-lg border-2 border-ink bg-paper p-6 shadow-sticker-lg outline-none"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="quick-add-title" className="font-display text-xl font-bold text-ink">✨ 给 {target.name} 加分</h2>
        <div className="mt-4 space-y-4">
          {error ? <div className="rounded-xl border-2 border-berry/40 bg-berry-soft p-3 text-sm font-semibold text-berry">{error}</div> : null}
          {students && students.length > 1 ? (
            <label className="block">
              <span className="text-sm font-semibold text-ink">加分对象</span>
              <select
                aria-label="加分对象"
                value={target.id}
                onChange={(event) => setTargetId(event.target.value)}
                disabled={submitting}
                className="sticker-input mt-1 w-full cursor-pointer disabled:opacity-50"
              >
                {students.map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.name}</option>
                ))}
              </select>
            </label>
          ) : null}
          <div>
            <label className="text-sm font-semibold text-ink">分值</label>
            <div className="mt-1 flex items-center gap-2">
              {/* Unclamped on purpose: a deduction rule may be stepped below zero, zero itself is not submittable. */}
              <button type="button" className="btn-outline !px-3 !py-1.5" onClick={() => setDelta((value) => value - 1)}>−</button>
              <span className={`font-display w-10 text-center text-xl font-bold ${delta < 0 ? "text-berry" : "text-forest"}`}>{delta}</span>
              <button type="button" className="btn-outline !px-3 !py-1.5" onClick={() => setDelta((value) => value + 1)}>＋</button>
            </div>
          </div>
          <div>
            <label className="text-sm font-semibold text-ink">常用原因</label>
            <div className="mt-2 flex flex-wrap gap-2">
              {defaultRules.map((rule) => (
                <button key={rule.id} type="button" className="rounded-full border-2 border-ink bg-white px-3 py-1 text-sm font-medium text-ink transition hover:bg-butter" onClick={() => {
                  setReason(rule.name)
                  setDelta(rule.pointDelta)
                  setRuleId(rule.id)
                }}>{rule.name}</button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="text-sm font-semibold text-ink">自定义原因</span>
            <textarea value={reason} onChange={(event) => { setReason(event.target.value); setRuleId(undefined) }} className="sticker-input mt-1 w-full" rows={3} />
          </label>
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" className="btn-outline" onClick={() => onOpenChange(false)}>取消</button>
          <button type="button" disabled={submitting || delta === 0 || !reason.trim()} className="btn-tangerine disabled:opacity-40" onClick={handleSubmit}>
            {submitting ? "提交中..." : "确认加分"}
          </button>
        </div>
      </div>
    </div>
  )
}
