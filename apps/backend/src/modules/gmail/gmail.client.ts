import { GmailError } from './gmail.errors.js';
import type {
  GmailAttachmentMeta,
  GmailMessageDetail,
  GmailMessageSummary,
} from './gmail.types.js';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

interface GmailHeader {
  name: string;
  value: string;
}

interface GmailPart {
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: GmailPart[];
}

interface GmailRawMessage {
  id: string;
  threadId?: string;
  snippet?: string;
  labelIds?: string[];
  payload?: GmailPart;
}

export interface GmailClientOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function encodeBase64Url(input: string): string {
  return Buffer.from(input, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function decodeBase64Url(data: string): string {
  const padded = data.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(padded, 'base64').toString('utf8');
}

function buildMimeRaw(to: string, subject: string, body: string): string {
  // Prevent header injection by stripping CR/LF from header fields
  const safeTo = to.replace(/[\r\n]/g, ' ').trim();
  const safeSubject = subject.replace(/[\r\n]/g, ' ').trim();
  const mime = [
    `To: ${safeTo}`,
    `Subject: ${safeSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    body,
  ].join('\r\n');
  return encodeBase64Url(mime);
}

function getHeader(headers: GmailHeader[] | undefined, name: string): string {
  const lower = name.toLowerCase();
  return headers?.find((h) => h.name.toLowerCase() === lower)?.value ?? '';
}

function extractAttachments(part: GmailPart | undefined, acc: GmailAttachmentMeta[] = []): GmailAttachmentMeta[] {
  if (!part) return acc;
  if (part.filename && part.filename.trim().length > 0) {
    acc.push({
      filename: part.filename,
      mimeType: part.mimeType ?? 'application/octet-stream',
      size: part.body?.size ?? 0,
    });
  }
  if (part.parts) {
    for (const child of part.parts) {
      extractAttachments(child, acc);
    }
  }
  return acc;
}

function extractBodyText(part: GmailPart | undefined): string {
  if (!part) return '';
  if (part.mimeType === 'text/plain' && part.body?.data) {
    return decodeBase64Url(part.body.data);
  }
  if (part.parts) {
    for (const child of part.parts) {
      const text = extractBodyText(child);
      if (text) return text;
    }
  }
  if (part.mimeType === 'text/html' && part.body?.data) {
    return decodeBase64Url(part.body.data)
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  if (part.body?.data) {
    return decodeBase64Url(part.body.data);
  }
  return '';
}

export class GmailClient {
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: GmailClientOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? 15000;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  async searchMessages(
    accessToken: string,
    query: string,
    maxResults = 5,
  ): Promise<GmailMessageSummary[]> {
    const params = new URLSearchParams({
      q: query,
      maxResults: String(Math.min(Math.max(maxResults, 1), 10)),
    });

    const listData = await this.requestJson<{ messages?: Array<{ id: string }> }>(
      accessToken,
      `/messages?${params.toString()}`,
    );

    const ids = (listData.messages ?? []).map((m) => m.id);
    if (ids.length === 0) return [];

    const summaries: GmailMessageSummary[] = [];
    for (const id of ids) {
      const raw = await this.requestJson<GmailRawMessage>(
        accessToken,
        `/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
      );
      summaries.push(this.mapSummary(raw));
    }
    return summaries;
  }

  async getMessage(accessToken: string, messageId: string): Promise<GmailMessageDetail> {
    const raw = await this.requestJson<GmailRawMessage>(
      accessToken,
      `/messages/${encodeURIComponent(messageId)}?format=full`,
    );
    const summary = this.mapSummary(raw);
    const bodyText = extractBodyText(raw.payload) || summary.snippet;
    return {
      ...summary,
      bodyText: bodyText.slice(0, 12000),
    };
  }

  async createDraft(
    accessToken: string,
    params: { to: string; subject: string; body: string },
  ): Promise<{ draftId: string; messageId: string | null }> {
    const data = await this.requestJson<{ id: string; message?: { id?: string } }>(
      accessToken,
      '/drafts',
      {
        method: 'POST',
        body: JSON.stringify({
          message: {
            raw: buildMimeRaw(params.to, params.subject, params.body),
          },
        }),
      },
    );
    return {
      draftId: data.id,
      messageId: data.message?.id ?? null,
    };
  }

  async updateDraft(
    accessToken: string,
    draftId: string,
    params: { to: string; subject: string; body: string },
  ): Promise<{ draftId: string; messageId: string | null }> {
    const data = await this.requestJson<{ id: string; message?: { id?: string } }>(
      accessToken,
      `/drafts/${encodeURIComponent(draftId)}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          id: draftId,
          message: {
            raw: buildMimeRaw(params.to, params.subject, params.body),
          },
        }),
      },
    );
    return {
      draftId: data.id,
      messageId: data.message?.id ?? null,
    };
  }

  async getDraft(
    accessToken: string,
    draftId: string,
  ): Promise<{ draftId: string; messageId: string | null }> {
    const data = await this.requestJson<{ id: string; message?: { id?: string } }>(
      accessToken,
      `/drafts/${encodeURIComponent(draftId)}?format=minimal`,
    );
    return {
      draftId: data.id,
      messageId: data.message?.id ?? null,
    };
  }

  async sendDraft(
    accessToken: string,
    draftId: string,
  ): Promise<{ messageId: string; threadId: string | null }> {
    const data = await this.requestJson<{ id: string; threadId?: string }>(
      accessToken,
      '/drafts/send',
      {
        method: 'POST',
        body: JSON.stringify({ id: draftId }),
      },
    );
    return {
      messageId: data.id,
      threadId: data.threadId ?? null,
    };
  }

  async verifySentMessage(
    accessToken: string,
    messageId: string,
  ): Promise<{ verified: boolean; labelIds: string[] }> {
    const raw = await this.requestJson<GmailRawMessage>(
      accessToken,
      `/messages/${encodeURIComponent(messageId)}?format=minimal`,
    );
    const labelIds = raw.labelIds ?? [];
    return {
      verified: labelIds.includes('SENT'),
      labelIds,
    };
  }

  private mapSummary(raw: GmailRawMessage): GmailMessageSummary {
    const headers = raw.payload?.headers;
    return {
      id: raw.id,
      threadId: raw.threadId ?? null,
      subject: getHeader(headers, 'Subject') || '(No subject)',
      sender: getHeader(headers, 'From') || '(Unknown sender)',
      date: getHeader(headers, 'Date') || null,
      snippet: raw.snippet ?? '',
      labelIds: raw.labelIds ?? [],
      attachments: extractAttachments(raw.payload),
    };
  }

  private async requestJson<T>(
    accessToken: string,
    endpointPath: string,
    init: RequestInit = {},
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchImpl(`${GMAIL_API_BASE}${endpointPath}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          ...(init.headers ?? {}),
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        const msg = errPayload.error?.message;

        if (response.status === 401 || response.status === 403) {
          throw new GmailError({
            code: 'GMAIL_AUTH_ERROR',
            message: msg || 'Gmail authorization failed or insufficient permissions.',
            httpStatus: 401,
            providerStatus: response.status,
          });
        }
        if (response.status === 404) {
          throw new GmailError({
            code: endpointPath.includes('/drafts') ? 'DRAFT_NOT_FOUND' : 'EMAIL_NOT_FOUND',
            message: msg || 'Requested Gmail resource was not found.',
            httpStatus: 404,
            providerStatus: 404,
          });
        }
        if (response.status === 429) {
          throw new GmailError({
            code: 'GMAIL_RATE_LIMIT',
            message: msg || 'Gmail API rate limit exceeded.',
            httpStatus: 429,
            providerStatus: 429,
          });
        }
        throw new GmailError({
          code: 'GMAIL_PROVIDER_ERROR',
          message: msg || `Gmail API error (HTTP ${response.status}).`,
          httpStatus: 502,
          providerStatus: response.status,
        });
      }

      return (await response.json()) as T;
    } catch (err) {
      if (err instanceof GmailError) throw err;
      const isAbort = err instanceof Error && err.name === 'AbortError';
      throw new GmailError({
        code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
        message: isAbort
          ? 'Gmail API request timed out.'
          : 'Network error while reaching Gmail API.',
        httpStatus: isAbort ? 504 : 502,
        cause: err,
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
