import { env } from '../config/env';

/**
 * Scores how likely an uploaded ID card is AI-generated.
 * Returns 0-100, or null when the check could not run. A null score does not block sign-up:
 * every account still needs admin approval, and the admin panel shows that the check was skipped.
 */
export interface AiImageChecker {
  score(image: Buffer, mimeType: string): Promise<number | null>;
}

/** Development/test only: always returns a fixed score. Refused in production by env validation. */
export function mockAiImageChecker(fixedScore = 0): AiImageChecker {
  return { score: async () => fixedScore };
}

/** Sightengine "genai" model: https://sightengine.com/docs/ai-generated-image-detection */
export function sightengineChecker(apiUser: string, apiSecret: string): AiImageChecker {
  return {
    async score(image, mimeType) {
      try {
        const form = new FormData();
        form.append('media', new Blob([new Uint8Array(image)], { type: mimeType }), 'id-card');
        form.append('models', 'genai');
        form.append('api_user', apiUser);
        form.append('api_secret', apiSecret);

        const res = await fetch('https://api.sightengine.com/1.0/check.json', {
          method: 'POST',
          body: form,
          signal: AbortSignal.timeout(15_000),
        });
        const body = (await res.json()) as {
          status?: string;
          type?: { ai_generated?: number };
          error?: { message?: string };
        };
        const p = body.type?.ai_generated;
        if (!res.ok || body.status !== 'success' || typeof p !== 'number') {
          console.warn('[aiImageCheck] Sightengine error:', body.error?.message ?? res.status);
          return null;
        }
        return Math.round(p * 100);
      } catch (err) {
        console.warn('[aiImageCheck] Sightengine request failed:', (err as Error).message);
        return null;
      }
    },
  };
}

// The checker the app uses, chosen by AI_CHECK_PROVIDER.
export function defaultAiImageChecker(): AiImageChecker {
  if (env.AI_CHECK_PROVIDER === 'sightengine') {
    return sightengineChecker(env.SIGHTENGINE_API_USER!, env.SIGHTENGINE_API_SECRET!);
  }
  return mockAiImageChecker(env.MOCK_AI_SCORE);
}
