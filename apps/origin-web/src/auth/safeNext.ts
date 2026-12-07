// Where signing in actually takes you. This was '/app.html' — a static page that
// mounts no JS module at all, so a successful sign-in landed on a page with nothing
// account-aware on it and looked like it had failed. The admin portal is the real
// destination for the owner: accounts, review requests, support queue, audit log.
const DEFAULT_NEXT = '/admin'

// The destination /auth forwards to: a path on `origin`, returned relative
// (pathname + search + hash), or DEFAULT_NEXT. The value is parsed with the same URL
// parser the browser navigates with. Rejected: another origin, a scheme other than
// http(s), a backslash or control character anywhere in the value, a parsed path that
// begins with '//', and the sign-in page itself, including the percent-encoded and
// extra-slash spellings the host also serves it for (tested on the path decoded once,
// case-sensitive; the returned path is never decoded).
export function safeNext(raw: string | null, origin: string): string {
  if (!raw || /[\\\p{Cc}]/u.test(raw)) return DEFAULT_NEXT
  let url: URL
  try { url = new URL(raw, origin) } catch { return DEFAULT_NEXT }
  if (url.origin !== origin || !/^https?:$/.test(url.protocol)) return DEFAULT_NEXT
  let path = url.pathname
  try { path = decodeURIComponent(path) } catch { /* a stray '%' cannot spell /auth */ }
  if (url.pathname.startsWith('//') || /^\/auth(\/*|\.html)$/.test(path)) return DEFAULT_NEXT
  return url.pathname + url.search + url.hash
}
