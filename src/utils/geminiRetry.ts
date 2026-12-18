export const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_GEMINI_MODELS = ['gemini-3.5-flash-lite'] as const;

export interface GeminiRetryOptions {
  primaryModel?: string;
  fallbackModels?: readonly string[];
  /** Delay schedule in ms between attempts (length determines retries per model). */
  retryDelaysMs?: number[];
  sleep?: (ms: number) => Promise<void>;
}

export interface GeminiRetryResult<T> {
  result: T;
  modelUsed: string;
  attempts: number;
  usedFallback: boolean;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Extracts HTTP status code from @google/genai errors or plain error messages.
 */
export function extractGeminiErrorStatus(err: unknown): number | undefined {
  if (err && typeof err === 'object') {
    const obj = err as { status?: unknown; code?: unknown; statusCode?: unknown; error?: { code?: unknown } };
    for (const candidate of [obj.status, obj.code, obj.statusCode, obj.error?.code]) {
      if (typeof candidate === 'number' && Number.isFinite(candidate)) {
        return candidate;
      }
    }
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const match = msg.match(/\b(429|500|502|503|504)\b/);
  if (match) return Number(match[1]);
  return undefined;
}

/**
 * Identifies transient Gemini API overload / rate-limit / high-demand errors
 * that should trigger automatic retry + fallback to a lighter Gemini model.
 */
export function isRetryableGeminiError(err: unknown): boolean {
  const status = extractGeminiErrorStatus(err);
  if (status && [429, 500, 502, 503, 504].includes(status)) {
    return true;
  }
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  return (
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('temporarily') ||
    msg.includes('deadline exceeded') ||
    msg.includes('fetch failed')
  );
}

/**
 * Maps raw Gemini SDK errors into a clean Indonesian message and proper HTTP status code.
 */
export function formatFriendlyGeminiError(err: unknown): { status: number; message: string } {
  const status = extractGeminiErrorStatus(err);
  if (status === 503 || isRetryableGeminiError(err)) {
    return {
      status: status === 429 ? 429 : 503,
      message:
        'Server AI Gemini sedang mengalami lonjakan permintaan sementara (503). Sistem sudah mencoba ulang otomatis dan beralih ke model cadangan — silakan klik tombol AI sekali lagi dalam beberapa detik.',
    };
  }
  if (status === 401 || status === 403) {
    return {
      status,
      message: 'Konfigurasi kunci API Gemini belum aktif atau tidak memiliki izin. Hubungi administrator sistem.',
    };
  }
  const raw = err instanceof Error ? err.message : 'Gagal menghubungi layanan AI Gemini.';
  // Strip noisy JSON payloads if present
  const clean = raw.length > 220 ? `${raw.slice(0, 220)}...` : raw;
  return {
    status: status && status >= 400 && status < 600 ? status : 500,
    message: clean,
  };
}

/**
 * Runs a Gemini API call with automatic exponential backoff retry on transient 503/429
 * and seamless fallback from `gemini-4-hydrogen` to `gemini-3.5-flash-lite`.
 * Never fabricates fake AI output — rethrows the last error if all models fail.
 */
export async function executeGeminiWithRetryAndFallback<T>(
  runner: (model: string) => Promise<T>,
  options: GeminiRetryOptions = {}
): Promise<GeminiRetryResult<T>> {
  const primaryModel = options.primaryModel || PRIMARY_GEMINI_MODEL;
  const fallbackModels = options.fallbackModels ?? FALLBACK_GEMINI_MODELS;
  const retryDelaysMs = options.retryDelaysMs ?? [800, 1600];
  const sleep = options.sleep ?? defaultSleep;

  const modelChain = [primaryModel, ...fallbackModels.filter((m) => m !== primaryModel)];
  let totalAttempts = 0;
  let lastError: unknown;

  for (let mIdx = 0; mIdx < modelChain.length; mIdx += 1) {
    const model = modelChain[mIdx];
    const maxAttemptsForModel = mIdx === 0 ? retryDelaysMs.length + 1 : 2;

    for (let attempt = 0; attempt < maxAttemptsForModel; attempt += 1) {
      totalAttempts += 1;
      try {
        const result = await runner(model);
        return {
          result,
          modelUsed: model,
          attempts: totalAttempts,
          usedFallback: mIdx > 0,
        };
      } catch (err) {
        lastError = err;
        if (!isRetryableGeminiError(err)) {
          throw err;
        }
        const isLastAttemptForModel = attempt === maxAttemptsForModel - 1;
        const isLastModel = mIdx === modelChain.length - 1;
        if (isLastAttemptForModel && isLastModel) {
          throw err;
        }
        const delayMs = retryDelaysMs[Math.min(attempt, retryDelaysMs.length - 1)] ?? 1000;
        if (delayMs > 0) {
          await sleep(delayMs);
        }
      }
    }
  }

  throw lastError ?? new Error('Gagal menjalankan permintaan Gemini AI.');
}
