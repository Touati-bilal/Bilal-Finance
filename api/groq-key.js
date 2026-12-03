// Manages the Groq key for the current browser session.
//
// Security model: the key arrives in a same-origin HTTPS POST, is stored only
// in a Secure, HttpOnly, SameSite=Strict session cookie scoped to /api, and is
// used by the server to call Groq. It is never returned to JavaScript, written
// to Supabase, localStorage, URLs or logs, and no server-side copy is kept.
import {
  GROQ_MODEL,
  GROQ_MODELS_ENDPOINT,
  buildClearKeyCookie,
  buildKeyCookie,
  getConfiguredKey,
  groqErrorCode,
  groqErrorMessage,
  isSecureRequest,
  jsonBody,
  normalizeGroqKey,
  requestIsSameOrigin,
  setNoStore,
} from '../server/groq.js'

export default async function handler(req, res) {
  setNoStore(res)

  if (!requestIsSameOrigin(req)) {
    return res.status(403).json({ error: 'This request was rejected because it came from another origin.' })
  }

  if (req.method === 'GET') {
    const { source } = getConfiguredKey(req)
    return res.status(200).json({
      configured: Boolean(source),
      source,
      provider: 'Groq',
      model: GROQ_MODEL,
    })
  }

  const secure = isSecureRequest(req)

  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', buildClearKeyCookie(secure))
    const serverKey = normalizeGroqKey(process.env.GROQ_API_KEY)
    return res.status(200).json({
      configured: Boolean(serverKey),
      source: serverKey ? 'server' : null,
      provider: 'Groq',
      model: GROQ_MODEL,
    })
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, DELETE')
    return res.status(405).json({ error: 'Method not allowed.' })
  }

  const body = jsonBody(req)

  if (body && body.action === 'test') {
    return testConnection(req, res)
  }

  const apiKey = normalizeGroqKey(body && body.apiKey)
  if (!apiKey) {
    return res.status(400).json({
      error: 'Enter a valid Groq API key (20–300 printable characters).',
      code: 'invalid_format',
    })
  }

  res.setHeader('Set-Cookie', buildKeyCookie(apiKey, secure))
  return res.status(200).json({
    configured: true,
    source: 'session',
    provider: 'Groq',
    model: GROQ_MODEL,
  })
}

async function testConnection(req, res) {
  const { key, source } = getConfiguredKey(req)
  if (!key) {
    return res.status(400).json({
      error: 'No Groq API key is saved. Enter and save a key first.',
      code: 'not_configured',
    })
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20_000)

  try {
    // Listing models validates the key without spending completion tokens.
    const response = await fetch(GROQ_MODELS_ENDPOINT, {
      method: 'GET',
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: controller.signal,
    })

    if (!response.ok) {
      return res.status(response.status).json({
        ok: false,
        error: groqErrorMessage(response.status),
        code: groqErrorCode(response.status),
      })
    }

    const payload = await response.json().catch(() => null)
    const models =
      payload && typeof payload === 'object' && Array.isArray(payload.data)
        ? payload.data
            .map((item) => (item && typeof item === 'object' && typeof item.id === 'string' ? item.id : ''))
            .filter(Boolean)
        : []

    if (models.length > 0 && !models.includes(GROQ_MODEL)) {
      return res.status(404).json({
        ok: false,
        error: `This key cannot access the fixed model "${GROQ_MODEL}".`,
        code: 'model_unavailable',
      })
    }

    return res.status(200).json({
      ok: true,
      connected: true,
      provider: 'Groq',
      model: GROQ_MODEL,
      source,
    })
  } catch (error) {
    if (error && error.name === 'AbortError') {
      return res.status(504).json({
        ok: false,
        error: 'Groq took too long to respond. Check your connection and try again.',
        code: 'timeout',
      })
    }
    return res.status(502).json({
      ok: false,
      error: 'Could not reach Groq. Check your connection and try again.',
      code: 'connection_failed',
    })
  } finally {
    clearTimeout(timeout)
  }
}
