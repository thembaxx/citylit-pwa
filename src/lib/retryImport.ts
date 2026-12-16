const TRANSIENT_IMPORT_PATTERNS = [
  'failed to fetch dynamically imported module',
  'error loading dynamically imported module',
  'importing a module script failed',
  'chunkloaderror',
  'loading chunk',
  'load failed',
  'networkerror',
];

export function isTransientImportError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return TRANSIENT_IMPORT_PATTERNS.some((pattern) => msg.includes(pattern));
}

/**
 * Retry dynamic module imports on transient fetch/Vite dev-optimizer errors so
 * background preloads and lazy panels survive brief dev-server restarts or
 * network blips without spurious console failures.
 */
export async function retryImport<T>(
  loader: () => Promise<T>,
  options: { retries?: number; baseDelayMs?: number } = {}
): Promise<T> {
  const retries = options.retries ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 200;

  let attempt = 0;
  for (;;) {
    try {
      return await loader();
    } catch (err) {
      if (attempt >= retries || !isTransientImportError(err)) {
        throw err;
      }
      const delay = baseDelayMs * Math.pow(2, attempt);
      attempt += 1;
      await new Promise<void>((resolve) => {
        setTimeout(resolve, delay);
      });
    }
  }
}
