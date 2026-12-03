// Server-side Groq proxy. The key comes from the user's HttpOnly session cookie
// set in Settings, or from the optional GROQ_API_KEY deployment fallback. It is
// never sent to, stored in, or readable by the browser as frontend code.
import {
  GROQ_CHAT_ENDPOINT,
  GROQ_MODEL,
  getConfiguredKey,
  groqErrorCode,
  groqErrorMessage,
  jsonBody,
  setNoStore,
} from '../server/groq.js'

const MAX_PROMPT_CHARS = 120_000

export default async function handler(req, res) {
  setNoStore(res)

  if (req.method === 'GET') {
    const { source } = getConfiguredKey(req)
    return res.status(200).json({
      configured: Boolean(source),
      source,
      provider: 'Groq',
      model: GROQ_MODEL,
    })
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST')
    return res.status(405).json({ error: 'Method not allowed.' })
  }

  const { key: apiKey } = getConfiguredKey(req)
  if (!apiKey) {
    return res.status(503).json({
      error: 'No Groq API key is configured. Add one in Settings → AI configuration.',
      code: 'not_configured',
    })
  }

  const body = jsonBody(req)
  const prompt = body && typeof body.prompt === 'string' ? body.prompt.trim() : ''
  if (!prompt) return res.status(400).json({ error: 'A non-empty prompt is required.' })
  if (prompt.length > MAX_PROMPT_CHARS) {
    return res.status(413).json({ error: 'The financial data is too large for one analysis. Try a smaller month range.' })
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 55_000)

  try {
    const response = await fetch(GROQ_CHAT_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: [
          {
            role: 'system',
            content:
              'You are an honest, direct personal-finance analyst. Follow the user instructions exactly and return only the requested Markdown report.',
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.2,
        max_completion_tokens: 4096,
        stream: false,
      }),
      signal: controller.signal,
    })

    const payload = await response.json().catch(() => null)
    if (!response.ok) {
      // Never log the provider's raw error body: it is not needed and could
      // contain request context. Status alone is enough for diagnostics.
      console.error('Groq request failed', response.status)
      return res.status(response.status).json({
        error: groqErrorMessage(response.status),
        code: groqErrorCode(response.status),
      })
    }

    const text =
      payload &&
      typeof payload === 'object' &&
      Array.isArray(payload.choices) &&
      payload.choices[0] &&
      payload.choices[0].message &&
      typeof payload.choices[0].message.content === 'string'
        ? payload.choices[0].message.content.trim()
        : ''

    if (!text) return res.status(502).json({ error: 'Groq returned an empty response. Try again.' })

    return res.status(200).json({
      text,
      provider: 'Groq',
      model: typeof payload.model === 'string' ? payload.model : GROQ_MODEL,
    })
  } catch (error) {
    if (error && error.name === 'AbortError') {
      return res.status(504).json({ error: 'Groq took too long to respond. Try again.' })
    }
    console.error('Groq proxy error', error && error.name ? error.name : 'unknown')
    return res.status(502).json({ error: 'Could not reach Groq. Check your connection and try again.' })
  } finally {
    clearTimeout(timeout)
  }
}
