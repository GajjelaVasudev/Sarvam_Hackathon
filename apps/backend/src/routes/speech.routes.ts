import { Router } from 'express';
import { validateBody } from '../middleware/validate.js';
import type { AgentService } from '../modules/agent/agent.service.js';
import {
  bulbulSynthesizeRequestSchema,
  type BulbulSynthesizeRequest,
} from '../modules/bulbul/bulbul.types.js';
import type { BulbulService } from '../modules/bulbul/bulbul.service.js';
import {
  saarasTranscribeJsonSchema,
  type SaarasTranscribeJsonRequest,
} from '../modules/saaras/saaras.types.js';
import type { SaarasService } from '../modules/saaras/saaras.service.js';
import { SarvamError } from '../modules/sarvam/sarvam.errors.js';

const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

function decodeBase64Audio(audioBase64: string): Buffer {
  // Strip optional data URI prefix (e.g. data:audio/wav;base64,...)
  const cleaned = audioBase64
    .replace(/^data:[^;]+;base64,/i, '')
    .replace(/\s+/g, '')
    .trim();

  if (!cleaned) {
    throw new SarvamError({
      code: 'BAD_REQUEST',
      message: 'Audio payload is empty.',
      httpStatus: 400,
      retryable: false,
    });
  }

  if (cleaned.length % 4 !== 0 || !BASE64_PATTERN.test(cleaned)) {
    throw new SarvamError({
      code: 'BAD_REQUEST',
      message: 'Audio payload must be valid base64.',
      httpStatus: 400,
      retryable: false,
    });
  }

  const buffer = Buffer.from(cleaned, 'base64');
  if (buffer.byteLength === 0) {
    throw new SarvamError({
      code: 'BAD_REQUEST',
      message: 'Audio payload could not be decoded from base64.',
      httpStatus: 400,
      retryable: false,
    });
  }
  return buffer;
}

export function createSpeechRouter(deps: {
  saarasService: SaarasService;
  bulbulService: BulbulService;
  agentService: AgentService;
}): Router {
  const router = Router();

  // Saaras: transcribe voice input to text
  router.post(
    '/transcribe',
    validateBody(saarasTranscribeJsonSchema),
    async (req, res, next) => {
      try {
        const body = req.body as SaarasTranscribeJsonRequest;
        const audioBuffer = decodeBase64Audio(body.audioBase64);
        const transcription = await deps.saarasService.transcribeAudio({
          audioBuffer,
          mimeType: body.mimeType,
          filename: body.filename,
          languageCode: body.languageCode,
          mode: body.mode,
          durationSeconds: body.durationSeconds,
        });

        res.status(200).json({
          success: true,
          data: transcription,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  // SPEAK -> UNDERSTAND: Saaras transcription fed straight into the agent pipeline
  router.post(
    '/understand',
    validateBody(saarasTranscribeJsonSchema),
    async (req, res, next) => {
      try {
        const body = req.body as SaarasTranscribeJsonRequest;
        const audioBuffer = decodeBase64Audio(body.audioBase64);
        const transcription = await deps.saarasService.transcribeAudio({
          audioBuffer,
          mimeType: body.mimeType,
          filename: body.filename,
          languageCode: body.languageCode,
          mode: body.mode,
          durationSeconds: body.durationSeconds,
        });

        const session = await deps.agentService.createSession({
          intention: transcription.transcript,
          source: 'voice',
          detectedLanguageCode: transcription.languageCode,
          autoUnderstand: true,
        });

        res.status(200).json({
          success: true,
          data: {
            transcription,
            session,
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  // Bulbul: synthesize requested speech from text
  router.post(
    '/synthesize',
    validateBody(bulbulSynthesizeRequestSchema),
    async (req, res, next) => {
      try {
        const body = req.body as BulbulSynthesizeRequest;
        const audio = await deps.bulbulService.synthesizeSpeech(body);

        res.status(200).json({
          success: true,
          data: audio,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
