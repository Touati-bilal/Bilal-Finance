/**
 * Groq AI configuration.
 *
 * The API key lives only in the Vercel server environment (`GROQ_API_KEY`) and
 * is used exclusively by the `/api/analyze` serverless function. Nothing in the
 * client bundle can read it.
 */
export const AI_PROVIDER = 'Groq'
export const GROQ_MODEL = 'openai/gpt-oss-120b'
export const GROQ_MODEL_LABEL = 'GPT-OSS 120B'
export const AI_ENDPOINT = '/api/analyze'

export const AI_MODELS = [{ id: GROQ_MODEL, label: `${GROQ_MODEL_LABEL} · ${AI_PROVIDER}` }]

export function isSupportedModel(model: string | undefined | null): boolean {
  return model === GROQ_MODEL
}
