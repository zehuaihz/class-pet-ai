/**
 * Best-effort client address for throttling.
 *
 * `X-Forwarded-For` is client-controlled unless a trusted proxy overwrites it, so the
 * leftmost entry is never trusted: the rightmost hop is the one the closest proxy
 * appended (Tailscale Serve, the shipped ingress, rewrites the header to the caller's
 * address). `X-Real-IP` is only a fallback because that proxy does not strip a
 * client-supplied value, so honouring it first would let a caller rotate its own bucket.
 *
 * Runtime-agnostic (pure string handling) so it can be shared by the Edge middleware
 * and Node route handlers.
 */
export function clientIpFromHeaders(get: (name: string) => string | null | undefined): string {
  const forwarded = get("x-forwarded-for")
  if (forwarded) {
    const hops = forwarded.split(",").map((hop) => hop.trim()).filter(Boolean)
    if (hops.length > 0) return hops[hops.length - 1]
  }
  const realIp = get("x-real-ip")?.trim()
  if (realIp) return realIp
  return "unknown"
}
