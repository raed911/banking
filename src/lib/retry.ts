/**
 * Runs `fn` up to `tries` times, waiting a little longer after each failure.
 * For reads that can fail for a moment (database or network hiccup), e.g. when a push makes every device ask at once.
 */
export async function withRetry<T>(fn: () => Promise<T>, tries = 3, delayMs = 300): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (attempt >= tries) throw e;
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt));
    }
  }
}
