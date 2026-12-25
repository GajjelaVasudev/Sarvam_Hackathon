import { Router } from 'express';
import { validateBody } from '../middleware/validate.js';
import { SarvamError } from '../modules/sarvam/sarvam.errors.js';
import {
  confirmTaskDraftSchema,
  understandTaskTextSchema,
  understandTaskVoiceSchema,
  type ConfirmTaskDraftRequest,
  type TaskUnderstandingService,
  type UnderstandTaskTextRequest,
  type UnderstandTaskVoiceRequest,
} from '../modules/tasks/task-understanding.service.js';

const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

function decodeAudioBase64(raw: string): Buffer {
  const cleaned = raw
    .replace(/^data:[^;]+;base64,/i, '')
    .replace(/\s+/g, '')
    .trim();

  if (!cleaned || cleaned.length % 4 !== 0 || !BASE64_PATTERN.test(cleaned)) {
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
      message: 'Audio payload is empty.',
      httpStatus: 400,
      retryable: false,
    });
  }
  return buffer;
}

export function createTaskUnderstandingRouter(service: TaskUnderstandingService): Router {
  const router = Router();

  router.post(
    '/understand',
    validateBody(understandTaskTextSchema),
    async (req, res, next) => {
      try {
        const body = req.body as UnderstandTaskTextRequest;
        const result = await service.understandText({
          text: body.text,
          timezone: body.timezone,
        });
        res.status(200).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/understand/voice',
    validateBody(understandTaskVoiceSchema),
    async (req, res, next) => {
      try {
        const body = req.body as UnderstandTaskVoiceRequest;
        const audioBuffer = decodeAudioBase64(body.audioBase64);
        const result = await service.understandVoice({
          audioBuffer,
          mimeType: body.mimeType,
          filename: body.filename,
          languageCode: body.languageCode,
          mode: body.mode,
          durationSeconds: body.durationSeconds,
          timezone: body.timezone,
        });
        res.status(200).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/confirm',
    validateBody(confirmTaskDraftSchema),
    (req, res, next) => {
      try {
        const body = req.body as ConfirmTaskDraftRequest;
        const result = service.confirmDraft(body);
        res.status(result.replayed ? 200 : 201).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
