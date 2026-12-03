// Shared server-only Groq helpers. This module is imported by the Vercel
// functions, never by the browser bundle.

export const GROQ_CHAT_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions'
export const GROQ_MODELS_ENDPOINT = 'https://api.groq.com/openai/v1/models'
export const GROQ_MODEL = 'openai/gpt-oss-120b'
export const GROQ_KEY_COOKIE = 'bf_groq_key'

const MIN_KEY_LENGTH = 20
const MAX_KEY_LENGTH = 300

/** Trim and accept only a plausible opaque API key. */
export function normalizeGroqKey(value) {
  if (typeof value !== 'string') return ''
  const key = value.trim()
  if (key.length < MIN_KEY_LENGTH || key.length > MAX_KEY_LENGTH) return ''
  if (!/^[\x21-\x7e]+$/.test(key)) return ''
  return key
}

export function jsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      return JSON.parse(req.body)
    } catch {
      return null
    }
  }
  return null
}

export function parseCookies(req) {
  const header = req && req.headers ? req.headers.cookie : ''
  const cookies = {}
  if (typeof header !== 'string' || !header) return cookies
  for (const part of header.split(';')) {
    const index = part.indexOf('=')
    if (index < 0) continue
    const name = part.slice(0, index).trim()
    if (!name) continue
    try {
      cookies[name] = decodeURIComponent(part.slice(index + 1).trim())
    } catch {
      cookies[name] = part.slice(index + 1).trim()
    }
  }
  return cookies
}

export function readCookie(req, name) {
  return parseCookies(req)[name] || ''
}

export function isSecureRequest(req) {
  if (process.env.VERCEL) return true
  const proto = String((req && req.headers && req.headers['x-forwarded-proto']) || '')
    .split(',')[0]
    .trim()
  return proto === 'https'
}

/**
 * The key is kept in a Secure, HttpOnly, SameSite=Strict session cookie scoped
 * to /api. Without Max-Age it ends when the browser session ends. It is never
 * written to Supabase, localStorage or any server-side store.
 */
export function buildKeyCookie(key, secure) {
  return `${GROQ_KEY_COOKIE}=${encodeURIComponent(key)}; Path=/api; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`
}

export function buildClearKeyCookie(secure) {
  return `${GROQ_KEY_COOKIE}=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0${secure ? '; Secure' : ''}`
}

/**
 * A session key saved from Settings wins over the optional server-wide
 * GROQ_API_KEY fallback, so a user can override the deployment key.
 */
export function getConfiguredKey(req) {
  const sessionKey = normalizeGroqKey(readCookie(req, GROQ_KEY_COOKIE))
  if (sessionKey) return { key: sessionKey, source: 'session' }
  const serverKey = normalizeGroqKey(process.env.GROQ_API_KEY)
  if (serverKey) return { key: serverKey, source: 'server' }
  return { key: '', source: null }
}

export function setNoStore(res) {
  res.setHeader('Cache-Control', 'no-store')
}

/** Basic CSRF guard for cookie-changing requests from the browser. */
export function requestIsSameOrigin(req) {
  const origin = req && req.headers ? req.headers.origin : ''
  if (!origin) return true
  const forwardedHost = String((req.headers && req.headers['x-forwarded-host']) || '')
    .split(',')[0]
    .trim()
  const host = forwardedHost || String((req.headers && req.headers.host) || '').trim()
  if (!host) return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

/** Fixed, key-free messages. Provider error text is never echoed. */
export function groqErrorMessage(status) {
  if (status === 401 || status === 403) {
    return 'Groq rejected this API key. Open Settings → AI configuration, check the key and test the connection.'
  }
  if (status === 404) {
    return `The Groq model "${GROQ_MODEL}" is not available for this API key.`
  }
  if (status === 429) {
    return 'Groq rate limit reached. Wait a moment and try again.'
  }
  if (status === 400 || status === 413) {
    return 'Groq rejected the request. Try a shorter month range.'
  }
  if (status >= 500) {
    return 'Groq is temporarily unavailable. Try again shortly.'
  }
  return `Groq request failed (HTTP ${status}).`
}

export function groqErrorCode(status) {
  if (status === 401 || status === 403) return 'invalid_key'
  if (status === 404) return 'model_unavailable'
  if (status === 429) return 'rate_limited'
  if (status === 400 || status === 413) return 'request_rejected'
  if (status >= 500) return 'unavailable'
  return 'groq_error'
}
