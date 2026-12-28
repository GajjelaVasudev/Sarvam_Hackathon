import dotenv from 'dotenv';
import { z } from 'zod';

// Load apps/backend/.env first; dotenv will not override already-set env vars.
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().trim().min(1).default('0.0.0.0'),
  CORS_ORIGIN: z.string().trim().min(1).default('*'),
  AI_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10000).default(60),
  AI_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3600000).default(60000),

  // Shared Sarvam AI credential (kept exclusively on the backend)
  SARVAM_API_KEY: z.string().trim().optional().default(''),
  SARVAM_API_BASE_URL: z
    .string()
    .trim()
    .url()
    .default('https://api.sarvam.ai/v2')
    .transform((url) => url.replace(/\/+$/, '')),
  SARVAM_REST_BASE_URL: z
    .string()
    .trim()
    .url()
    .default('https://api.sarvam.ai')
    .transform((url) => url.replace(/\/+$/, '')),
  SARVAM_MODEL: z.string().trim().min(1).default('sarvam-105b'),
  SARVAM_TIMEOUT_MS: z.coerce.number().int().min(500).max(120000).default(20000),
  SARVAM_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),

  // Saaras (Speech-to-Text)
  SAARAS_MODEL: z.string().trim().min(1).default('saaras:v4'),
  SAARAS_MAX_AUDIO_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .max(25 * 1024 * 1024)
    .default(5 * 1024 * 1024),

  // Database (SQLite MVP: persistent local path in dev; writable ephemeral /tmp path in production when unset)
  SQLITE_DB_PATH: z.string().trim().min(1).optional(),

  // Google OAuth 2.0 & Gmail API (optional at boot; required when connecting Gmail)
  GOOGLE_OAUTH_CLIENT_ID: z.string().trim().optional().default(''),
  GOOGLE_OAUTH_CLIENT_SECRET: z.string().trim().optional().default(''),
  GOOGLE_OAUTH_REDIRECT_URL: z.string().trim().optional().default(''),
  TOKEN_ENCRYPTION_KEY: z.string().trim().optional().default(''),
  GMAIL_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(15000),

  // Google Calendar OAuth (separate redirect URI & timeout; shares client ID/secret/encryption key)
  GOOGLE_CALENDAR_REDIRECT_URL: z.string().trim().optional().default(''),
  CALENDAR_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(15000),

  // Bulbul (Text-to-Speech)
  BULBUL_MODEL: z.string().trim().min(1).default('bulbul:v3'),
  BULBUL_DEFAULT_SPEAKER: z.string().trim().min(1).default('shubh'),
  BULBUL_DEFAULT_LANGUAGE: z.string().trim().min(1).default('en-IN'),
});

export type AppConfig = Omit<z.infer<typeof envSchema>, 'SQLITE_DB_PATH'> & {
  SQLITE_DB_PATH: string;
};

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join('.') || 'env'}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  const dbPath =
    parsed.data.SQLITE_DB_PATH ??
    (parsed.data.NODE_ENV === 'production'
      ? '/tmp/unstuck/companion.sqlite'
      : './data/companion.sqlite');
  return {
    ...parsed.data,
    SQLITE_DB_PATH: dbPath,
  };
}

export const config = loadConfig();
