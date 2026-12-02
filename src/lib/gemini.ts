/**
 * Gemini model catalogue.
 *
 * Bilal Finance only talks to Google's Generative Language API. Keeping the
 * model ids in one module means the seed data, cloud sync, settings UI and the
 * request code can never drift apart or fall back to a non-Gemini provider.
 */
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash'

export const GEMINI_MODELS = [
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (recommended)' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (deeper analysis)' },
  { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite (cheapest)' },
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
] as const

/** Accepts `gemini-…` ids with an optional `models/` prefix. */
export function isGeminiModel(model: string): boolean {
  return /^gemini-[a-z0-9][a-z0-9._-]*$/i.test(model.trim().replace(/^models\//i, ''))
}

/** Strips the optional `models/` prefix used by the REST API. */
export function normalizeGeminiModelId(model: string): string {
  return model.trim().replace(/^models\//i, '')
}

/**
 * Repairs a stored model name that is not a Gemini model. This is used when
 * loading old local data or cloud settings, never to silently swap a model
 * during an analysis request.
 */
export function repairGeminiModel(model: string | undefined | null): string {
  return isGeminiModel(model ?? '') ? normalizeGeminiModelId(model ?? '') : DEFAULT_GEMINI_MODEL
}
