import { z } from 'zod';

export const BULBUL_SUPPORTED_LANGUAGES = [
  'hi-IN',
  'bn-IN',
  'gu-IN',
  'kn-IN',
  'ml-IN',
  'mr-IN',
  'or-IN',
  'pa-IN',
  'ta-IN',
  'te-IN',
  'en-IN',
] as const;

export const bulbulLanguageSchema = z.enum(BULBUL_SUPPORTED_LANGUAGES);
export type BulbulLanguage = z.infer<typeof bulbulLanguageSchema>;

export const BULBUL_AUDIO_CODECS = [
  'wav',
  'mp3',
  'linear16',
  'mulaw',
  'alaw',
  'opus',
  'aac',
  'flac',
] as const;

export const bulbulCodecSchema = z.enum(BULBUL_AUDIO_CODECS);
export type BulbulAudioCodec = z.infer<typeof bulbulCodecSchema>;

export const BULBUL_SAMPLE_RATES = [8000, 16000, 22050, 24000, 32000, 44100, 48000] as const;
export const BULBUL_MAX_TEXT_LENGTH = 2500;

export const bulbulSynthesizeRequestSchema = z.object({
  text: z
    .string({ required_error: 'text is required' })
    .trim()
    .min(1, 'text must not be empty')
    .max(BULBUL_MAX_TEXT_LENGTH, `text must not exceed ${BULBUL_MAX_TEXT_LENGTH} characters`),
  targetLanguageCode: bulbulLanguageSchema.optional(),
  speaker: z.string().trim().min(1).max(80).optional(),
  codec: bulbulCodecSchema.optional().default('mp3'),
  sampleRate: z
    .number()
    .int()
    .refine((r) => (BULBUL_SAMPLE_RATES as readonly number[]).includes(r), {
      message: `sampleRate must be one of: ${BULBUL_SAMPLE_RATES.join(', ')}`,
    })
    .optional()
    .default(22050),
});

export type BulbulSynthesizeRequest = z.infer<typeof bulbulSynthesizeRequestSchema>;

export interface BulbulSynthesisResult {
  requestId: string | null;
  audioBase64: string;
  codec: BulbulAudioCodec;
  contentType: string;
  sampleRate: number;
  languageCode: string;
  speaker: string;
  model: string;
  latencyMs: number;
}

export interface BulbulClientOptions {
  apiKey: string;
  baseUrl?: string;
  defaultModel?: string;
  defaultSpeaker?: string;
  defaultLanguage?: string;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  fetchImpl?: typeof fetch;
}

export const CODEC_CONTENT_TYPE: Record<BulbulAudioCodec, string> = {
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  linear16: 'audio/pcm',
  mulaw: 'audio/basic',
  alaw: 'audio/basic',
  opus: 'audio/opus',
  aac: 'audio/aac',
  flac: 'audio/flac',
};
