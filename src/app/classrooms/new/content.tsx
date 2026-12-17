"use client"

import { FormEvent, useState } from "react"
import { AppShell } from "@/components/layout/AppShell"

export default function NewClassroomPage() {
  const [name, setName] = useState("")
  const [grade, setGrade] = useState("")
  const [schoolName, setSchoolName] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError(null)

    try {
      const response = await fetch("/api/v1/classrooms", {
        method: "POST",
        headers: { "content-type": "application/json" },
        // Empty optional fields are sent as null so the list can show its "未设置" placeholders.
        body: JSON.stringify({ name, grade: grade.trim() || null, schoolName: schoolName.trim() || null }),
      })

      const payload = await response.json()
      if (!response.ok) {
        setError(payload.error?.message ?? "创建失败")
        return
      }

      window.location.href = `/classrooms/${payload.data.id}/students`
    } catch {
      setError("创建失败，请重试")
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppShell>
      <section className="rise-in sticker mx-auto max-w-2xl p-6">
        <h1 className="font-display flex items-center gap-2 text-3xl font-bold text-ink"><span aria-hidden="true">🌱</span>创建班级</h1>
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <label className="block">
            <span className="text-sm font-semibold text-ink-soft">班级名</span>
            <input value={name} onChange={(event) => setName(event.target.value)} className="sticker-input mt-1 w-full" required />
          </label>
          <label className="block">
            <span className="text-sm font-semibold text-ink-soft">年级</span>
            <input value={grade} onChange={(event) => setGrade(event.target.value)} className="sticker-input mt-1 w-full" />
          </label>
          <label className="block">
            <span className="text-sm font-semibold text-ink-soft">学校</span>
            <input value={schoolName} onChange={(event) => setSchoolName(event.target.value)} className="sticker-input mt-1 w-full" />
          </label>
          {error ? <p className="text-sm font-semibold text-berry">{error}</p> : null}
          <button className="btn-tangerine disabled:opacity-40" disabled={saving}>{saving ? "保存中..." : "💾 保存"}</button>
        </form>
      </section>
    </AppShell>
  )
}
