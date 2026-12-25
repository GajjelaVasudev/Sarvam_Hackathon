import dotenv from 'dotenv';
import { z } from 'zod';

// Load apps/backend/.env first; dotenv will not override already-set env vars.
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CORS_ORIGIN: z.string().trim().min(1).default('*'),

  // Optional at boot so /health and non-AI tests can run without credentials;
  // SarvamClient throws a classified MISSING_API_KEY error when called without one.
  SARVAM_API_KEY: z.string().trim().optional().default(''),
  SARVAM_API_BASE_URL: z
    .string()
    .trim()
    .url()
    .default('https://api.sarvam.ai/v2')
    .transform((url) => url.replace(/\/+$/, '')),
  SARVAM_MODEL: z.string().trim().min(1).default('sarvam-105b'),
  SARVAM_TIMEOUT_MS: z.coerce.number().int().min(500).max(120000).default(20000),
  SARVAM_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join('.') || 'env'}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return parsed.data;
}

export const config = loadConfig();
