import { AI_KEY_ENDPOINT } from './groq'

/**
 * Clears the browser-session Groq key on sign-in and sign-out so it can never
 * carry across accounts. Deliberately dependency-free and failure-tolerant:
 * authentication must continue even if the request fails.
 */
export async function clearGroqSessionKey(): Promise<void> {
  try {
    await fetch(AI_KEY_ENDPOINT, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
  } catch {
    /* Sign-out must continue even if the key cookie cannot be cleared. */
  }
}
