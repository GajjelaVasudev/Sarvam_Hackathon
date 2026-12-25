import { Router } from 'express';
import type { SarvamService } from '../modules/sarvam/sarvam.service.js';

export function createDiagnosticsRouter(sarvamService: SarvamService): Router {
  const router = Router();

  // Separate diagnostic route — does not expose API keys or sensitive headers.
  router.get('/sarvam', async (_req, res, next) => {
    try {
      const result = await sarvamService.checkConnectivity();
      const statusCode = result.ok ? 200 : 503;

      res.status(statusCode).json({
        success: result.ok,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
