import { spawn } from "node:child_process"
import { describe, expect, it } from "vitest"

/**
 * B02: `npm run worker` runs `tsx src/workers/ai.worker.ts` in an ESM package.
 * The entry file must not rely on CommonJS globals (`require.main`).
 * The database URL below is deliberately unreachable: nothing connects, the
 * worker is expected to keep polling and swallow the connection errors.
 */
describe("B02 AI worker entry (ESM)", () => {
  it("starts polling instead of crashing on a CommonJS entry check", async () => {
    const child = spawn(process.execPath, ["--import", "tsx", "src/workers/ai.worker.ts"], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: "postgresql://nouser:nopass@127.0.0.1:1/nope",
        SESSION_SECRET: "probe-only-not-a-real-secret-xxxxxxxxxxxx",
      },
      stdio: ["ignore", "pipe", "pipe"],
    })

    let output = ""
    child.stdout.on("data", (chunk) => {
      output += String(chunk)
    })
    child.stderr.on("data", (chunk) => {
      output += String(chunk)
    })

    const exitCode = await new Promise<number | null>((resolve) => {
      child.on("exit", (code) => resolve(code))
      setTimeout(() => resolve(null), 4_000)
    })
    child.kill("SIGKILL")

    expect(output).not.toMatch(/require is not defined/)
    expect(exitCode, `worker exited early with code ${exitCode}\n${output}`).toBeNull()
  }, 20_000)
})
