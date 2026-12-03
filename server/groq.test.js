import { afterEach, describe, expect, it } from 'vitest'
import {
  GROQ_KEY_COOKIE,
  buildClearKeyCookie,
  buildKeyCookie,
  getConfiguredKey,
  groqErrorCode,
  normalizeGroqKey,
  readCookie,
  requestIsSameOrigin,
} from './groq.js'

const originalServerKey = process.env.GROQ_API_KEY
const sessionKey = 'gsk_session_test_key_1234567890'
const serverKey = 'gsk_server_fallback_key_1234567890'

afterEach(() => {
  if (originalServerKey === undefined) delete process.env.GROQ_API_KEY
  else process.env.GROQ_API_KEY = originalServerKey
})

describe('Groq key validation', () => {
  it('trims a plausible key', () => {
    expect(normalizeGroqKey(`  ${sessionKey}  `)).toBe(sessionKey)
  })

  it('rejects empty, short, over-long, spaced and non-printable values', () => {
    expect(normalizeGroqKey('')).toBe('')
    expect(normalizeGroqKey('short')).toBe('')
    expect(normalizeGroqKey('x'.repeat(301))).toBe('')
    expect(normalizeGroqKey('gsk_key with space 1234567890')).toBe('')
    expect(normalizeGroqKey('gsk_key\twith_tab_1234567890')).toBe('')
    expect(normalizeGroqKey(undefined)).toBe('')
  })
})

describe('Groq session cookie', () => {
  it('builds a scoped, HttpOnly, strict, secure session cookie', () => {
    const cookie = buildKeyCookie(sessionKey, true)
    expect(cookie).toContain(`${GROQ_KEY_COOKIE}=${encodeURIComponent(sessionKey)}`)
    expect(cookie).toContain('Path=/api')
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Strict')
    expect(cookie).toContain('Secure')
    expect(cookie).not.toContain('Max-Age')
  })

  it('omits Secure only for local HTTP development', () => {
    expect(buildKeyCookie(sessionKey, false)).not.toContain('; Secure')
  })

  it('expires the cookie when clearing', () => {
    expect(buildClearKeyCookie(true)).toContain('Max-Age=0')
    expect(buildClearKeyCookie(true)).toContain('Max-Age=0; Secure')
  })

  it('reads and decodes the cookie without exposing it elsewhere', () => {
    const req = { headers: { cookie: `other=1; ${GROQ_KEY_COOKIE}=${encodeURIComponent(sessionKey)}` } }
    expect(readCookie(req, GROQ_KEY_COOKIE)).toBe(sessionKey)
    expect(readCookie({ headers: {} }, GROQ_KEY_COOKIE)).toBe('')
  })
})

describe('active key selection', () => {
  it('prefers a valid session key over the server fallback', () => {
    process.env.GROQ_API_KEY = serverKey
    const req = { headers: { cookie: `${GROQ_KEY_COOKIE}=${encodeURIComponent(sessionKey)}` } }
    expect(getConfiguredKey(req)).toEqual({ key: sessionKey, source: 'session' })
  })

  it('falls back to the server key when no session key exists', () => {
    process.env.GROQ_API_KEY = serverKey
    expect(getConfiguredKey({ headers: {} })).toEqual({ key: serverKey, source: 'server' })
  })

  it('reports no key when neither source is configured', () => {
    delete process.env.GROQ_API_KEY
    expect(getConfiguredKey({ headers: {} })).toEqual({ key: '', source: null })
  })

  it('ignores a malformed session cookie instead of sending it to Groq', () => {
    delete process.env.GROQ_API_KEY
    const req = { headers: { cookie: `${GROQ_KEY_COOKIE}=short` } }
    expect(getConfiguredKey(req)).toEqual({ key: '', source: null })
  })
})

describe('same-origin guard', () => {
  it('accepts matching origins and requests without an Origin header', () => {
    expect(requestIsSameOrigin({ headers: { origin: 'https://example.com', host: 'example.com' } })).toBe(true)
    expect(requestIsSameOrigin({ headers: { host: 'example.com' } })).toBe(true)
  })

  it('rejects a different origin', () => {
    expect(requestIsSameOrigin({ headers: { origin: 'https://evil.test', host: 'example.com' } })).toBe(false)
  })
})

describe('Groq error mapping', () => {
  it('maps auth failures to an invalid-key code without echoing a key', () => {
    expect(groqErrorCode(401)).toBe('invalid_key')
    expect(groqErrorCode(403)).toBe('invalid_key')
    expect(groqErrorCode(429)).toBe('rate_limited')
  })
})
