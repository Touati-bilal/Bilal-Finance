/**
 * Groq AI configuration.
 *
 * The API key is supplied by the user in Settings and kept in a Secure,
 * HttpOnly session cookie scoped to /api, or in the optional server-side
 * GROQ_API_KEY fallback. It is never part of the frontend bundle.
 */
export const AI_PROVIDER = 'Groq'
export const GROQ_MODEL = 'openai/gpt-oss-120b'
export const GROQ_MODEL_LABEL = 'GPT-OSS 120B'
export const AI_ENDPOINT = '/api/analyze'
export const AI_KEY_ENDPOINT = '/api/groq-key'

export const AI_MODELS = [{ id: GROQ_MODEL, label: `${GROQ_MODEL_LABEL} · ${AI_PROVIDER}` }]

export function isSupportedModel(model: string | undefined | null): boolean {
  return model === GROQ_MODEL
}
