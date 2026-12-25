import { z } from 'zod';

export const SAARAS_MODES = ['transcribe', 'translate', 'verbatim', 'translit', 'codemix'] as const;
export const saarasModeSchema = z.enum(SAARAS_MODES);
export type SaarasMode = z.infer<typeof saarasModeSchema>;

export const SAARAS_SUPPORTED_MIME_TYPES = [
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/aac',
  'audio/flac',
  'audio/ogg',
  'audio/opus',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/webm',
  'audio/aiff',
  'audio/amr',
  'audio/x-ms-wma',
] as const;

export const SAARAS_MAX_DURATION_SECONDS = 30;

export const saarasTranscribeJsonSchema = z.object({
  audioBase64: z.string().trim().min(1, 'audioBase64 is required'),
  mimeType: z.string().trim().min(3).default('audio/wav'),
  filename: z.string().trim().min(1).max(120).default('audio.wav'),
  languageCode: z.string().trim().min(2).max(20).optional(),
  mode: saarasModeSchema.optional().default('transcribe'),
  durationSeconds: z.number().positive().max(SAARAS_MAX_DURATION_SECONDS).optional(),
});

export type SaarasTranscribeJsonRequest = z.infer<typeof saarasTranscribeJsonSchema>;

export interface SaarasTranscribeInput {
  audioBuffer: Buffer;
  mimeType: string;
  filename?: string;
  languageCode?: string;
  mode?: SaarasMode;
  durationSeconds?: number;
}

export interface SaarasTranscriptionResult {
  requestId: string | null;
  transcript: string;
  languageCode: string | null;
  languageProbability: number | null;
  model: string;
  mode: SaarasMode;
  latencyMs: number;
}

export interface SaarasClientOptions {
  apiKey: string;
  baseUrl?: string;
  defaultModel?: string;
  maxAudioBytes?: number;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  fetchImpl?: typeof fetch;
}
