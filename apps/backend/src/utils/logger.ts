export type LogLevel = 'info' | 'warn' | 'error';

const REDACTED_KEYS = new Set([
  'api-subscription-key',
  'authorization',
  'apikey',
  'api_key',
  'sarvam_api_key',
  'secret',
  'password',
  'token',
  'access_token',
  'refresh_token',
  'access_token_enc',
  'refresh_token_enc',
  'client_secret',
  'google_oauth_client_secret',
  'token_encryption_key',
]);

export function sanitizeForLog(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    // Mask Sarvam-style secret keys (sk_...) if accidentally embedded
    return value.replace(/sk_[A-Za-z0-9_\-]{6,}/g, 'sk_[REDACTED]');
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(sanitizeForLog);

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (REDACTED_KEYS.has(k.toLowerCase())) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = sanitizeForLog(v);
    }
  }
  return out;
}

function writeLog(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
  const entry: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    level,
    message: sanitizeForLog(message),
  };
  if (meta && Object.keys(meta).length > 0) {
    entry.meta = sanitizeForLog(meta);
  }
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (message: string, meta?: Record<string, unknown>) => writeLog('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => writeLog('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => writeLog('error', message, meta),
};
