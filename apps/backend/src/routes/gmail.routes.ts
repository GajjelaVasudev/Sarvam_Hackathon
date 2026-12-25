import { Router } from 'express';
import { validateBody } from '../middleware/validate.js';
import type { GmailService } from '../modules/gmail/gmail.service.js';
import {
  createDraftSchema,
  searchEmailsSchema,
  sendApprovedDraftSchema,
  updateDraftSchema,
  type CreateDraftRequest,
  type SearchEmailsRequest,
  type SendApprovedDraftRequest,
  type UpdateDraftRequest,
} from '../modules/gmail/gmail.types.js';

export function createGmailRouter(gmailService: GmailService): Router {
  const router = Router();

  router.get('/status', (_req, res) => {
    res.status(200).json({
      success: true,
      data: gmailService.getStatus(),
    });
  });

  router.get('/auth/url', (_req, res, next) => {
    try {
      const auth = gmailService.getAuthUrl();
      res.status(200).json({
        success: true,
        data: auth,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/auth/callback', async (req, res, next) => {
    try {
      const code = typeof req.query.code === 'string' ? req.query.code : '';
      const state = typeof req.query.state === 'string' ? req.query.state : '';
      const status = await gmailService.handleCallback(code, state);

      res.status(200).json({
        success: true,
        data: status,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/disconnect', async (_req, res, next) => {
    try {
      await gmailService.disconnect();
      res.status(200).json({
        success: true,
        data: gmailService.getStatus(),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/emails/search', validateBody(searchEmailsSchema), async (req, res, next) => {
    try {
      const { query, maxResults } = req.body as SearchEmailsRequest;
      const emails = await gmailService.searchEmails(query, maxResults);
      res.status(200).json({
        success: true,
        data: emails,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/emails/:id', async (req, res, next) => {
    try {
      const email = await gmailService.getEmail(req.params.id);
      res.status(200).json({
        success: true,
        data: email,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/emails/:id/understand', async (req, res, next) => {
    try {
      const extracted = await gmailService.understandEmail(req.params.id);
      res.status(200).json({
        success: true,
        data: extracted,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/drafts', validateBody(createDraftSchema), async (req, res, next) => {
    try {
      const draft = await gmailService.createDraft(req.body as CreateDraftRequest);
      res.status(201).json({
        success: true,
        data: draft,
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/drafts/:id', validateBody(updateDraftSchema), async (req, res, next) => {
    try {
      const draft = await gmailService.updateDraft(req.params.id, req.body as UpdateDraftRequest);
      res.status(200).json({
        success: true,
        data: draft,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/drafts/:id/approve', (req, res, next) => {
    try {
      const draft = gmailService.approveDraft(req.params.id);
      res.status(200).json({
        success: true,
        data: draft,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/drafts/:id/reconcile', async (req, res, next) => {
    try {
      const result = await gmailService.reconcileDraft(req.params.id);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/drafts/:id/send',
    validateBody(sendApprovedDraftSchema),
    async (req, res, next) => {
      try {
        const result = await gmailService.sendApprovedDraft(
          req.params.id,
          req.body as SendApprovedDraftRequest,
        );
        res.status(200).json({
          success: true,
          data: result,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
