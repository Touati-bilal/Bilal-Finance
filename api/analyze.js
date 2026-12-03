// Server-side Groq proxy. The API key is read from the Vercel environment and
// is never sent to, stored in, or readable by the browser.
const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions'
const GROQ_MODEL = 'openai/gpt-oss-120b'
const MAX_PROMPT_CHARS = 120_000

function jsonBody(req) {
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

function errorMessage(status, details) {
  const message = typeof details === 'string' ? details : ''
  if (status === 401 || status === 403) {
    return 'Groq rejected the server API key. Check GROQ_API_KEY in Vercel and redeploy.'
  }
  if (status === 404) {
    return `The Groq model "${GROQ_MODEL}" is not available for this API key.`
  }
  if (status === 429) {
    return 'Groq rate limit reached. Wait a moment and try again.'
  }
  if (status === 400 || status === 413) {
    return message || 'Groq rejected the request. Try a shorter month range.'
  }
  if (status >= 500) {
    return 'Groq is temporarily unavailable. Try again shortly.'
  }
  return message || `Groq request failed (HTTP ${status}).`
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json({
      configured: Boolean(process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim()),
      provider: 'Groq',
      model: GROQ_MODEL,
    })
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST')
    return res.status(405).json({ error: 'Method not allowed.' })
  }

  const apiKey = (process.env.GROQ_API_KEY || '').trim()
  if (!apiKey) {
    return res.status(503).json({
      error:
        'GROQ_API_KEY is not configured on the server. Add it in Vercel → Project Settings → Environment Variables, then redeploy.',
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
    const response = await fetch(GROQ_ENDPOINT, {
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
      const details =
        payload && typeof payload === 'object' && payload.error && typeof payload.error.message === 'string'
          ? payload.error.message
          : ''
      console.error('Groq request failed', response.status, details)
      return res.status(response.status).json({ error: errorMessage(response.status, details) })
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
    console.error('Groq proxy error', error)
    return res.status(502).json({ error: 'Could not reach Groq. Check your connection and try again.' })
  } finally {
    clearTimeout(timeout)
  }
}
