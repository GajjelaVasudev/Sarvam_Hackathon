import crypto from 'node:crypto';
import type {
  BlockerCategory,
  ExecutionSession,
  ProgressEntry,
  SessionState,
} from './agent.schemas.js';
import { assertTransition } from './session.state-machine.js';

export interface CreateSessionInput {
  originalIntention: string;
  source: 'text' | 'voice';
  detectedLanguageCode?: string | null;
}

export interface AddProgressResult {
  session: ExecutionSession;
  duplicate: boolean;
}

/**
 * Storage-agnostic repository contract so SQLite can be swapped for PostgreSQL
 * without rewriting AgentService or route handlers.
 */
export interface SessionRepository {
  create(params: CreateSessionInput): ExecutionSession;
  get(id: string): ExecutionSession | null;
  list(): ExecutionSession[];
  require(id: string): ExecutionSession;
  transition(id: string, to: SessionState, expectedVersion?: number): ExecutionSession;
  update(
    id: string,
    patch: Partial<Omit<ExecutionSession, 'id' | 'createdAt' | 'version'>>,
    expectedVersion?: number,
  ): ExecutionSession;
  addProgress(id: string, entry: ProgressEntry, idempotencyKey?: string): AddProgressResult;
  recordBlockerCorrection(
    id: string,
    fromBlocker: BlockerCategory,
    toBlocker: BlockerCategory,
    note: string | null,
  ): ExecutionSession;
  close?(): void;
}

export class SessionNotFoundError extends Error {
  public readonly sessionId: string;

  constructor(sessionId: string) {
    super(`Session not found: ${sessionId}`);
    this.name = 'SessionNotFoundError';
    this.sessionId = sessionId;
  }
}

export class ConcurrentModificationError extends Error {
  public readonly sessionId: string;
  public readonly expectedVersion: number;
  public readonly actualVersion: number;

  constructor(sessionId: string, expectedVersion: number, actualVersion: number) {
    super(
      `Session ${sessionId} was modified concurrently (expected version ${expectedVersion}, actual ${actualVersion}).`,
    );
    this.name = 'ConcurrentModificationError';
    this.sessionId = sessionId;
    this.expectedVersion = expectedVersion;
    this.actualVersion = actualVersion;
  }
}

/**
 * In-memory implementation retained for lightweight unit tests.
 * Production and restart-persistence runs use SqliteSessionStore.
 */
export class InMemorySessionStore implements SessionRepository {
  private readonly sessions = new Map<string, ExecutionSession>();
  private readonly progressKeys = new Map<string, Set<string>>();

  create(params: CreateSessionInput): ExecutionSession {
    const now = new Date().toISOString();
    const session: ExecutionSession = {
      id: crypto.randomUUID(),
      state: 'CAPTURED',
      originalIntention: params.originalIntention,
      source: params.source,
      detectedLanguageCode: params.detectedLanguageCode ?? null,
      task: null,
      blocker: null,
      confidence: null,
      reason: null,
      clarificationNeeded: false,
      clarificationQuestion: null,
      clarificationAskedCount: 0,
      blockerCorrections: [],
      intervention: null,
      firstAction: null,
      completedWork: [],
      nextAction: null,
      parkReason: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    this.sessions.set(session.id, session);
    return session;
  }

  get(id: string): ExecutionSession | null {
    return this.sessions.get(id) ?? null;
  }

  list(): ExecutionSession[] {
    return Array.from(this.sessions.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
  }

  transition(id: string, to: SessionState, expectedVersion?: number): ExecutionSession {
    const session = this.require(id);
    if (expectedVersion !== undefined && session.version !== expectedVersion) {
      throw new ConcurrentModificationError(id, expectedVersion, session.version);
    }
    assertTransition(session.state, to);
    session.state = to;
    session.version += 1;
    session.updatedAt = new Date().toISOString();
    return session;
  }

  update(
    id: string,
    patch: Partial<Omit<ExecutionSession, 'id' | 'createdAt' | 'version'>>,
    expectedVersion?: number,
  ): ExecutionSession {
    const session = this.require(id);
    if (expectedVersion !== undefined && session.version !== expectedVersion) {
      throw new ConcurrentModificationError(id, expectedVersion, session.version);
    }
    Object.assign(session, patch, {
      version: session.version + 1,
      updatedAt: new Date().toISOString(),
    });
    return session;
  }

  addProgress(id: string, entry: ProgressEntry, idempotencyKey?: string): AddProgressResult {
    const session = this.require(id);
    if (idempotencyKey) {
      const seen = this.progressKeys.get(id) ?? new Set<string>();
      if (seen.has(idempotencyKey)) {
        return { session, duplicate: true };
      }
      seen.add(idempotencyKey);
      this.progressKeys.set(id, seen);
    } else {
      const normalized = entry.summary.trim().toLowerCase();
      const last = session.completedWork[session.completedWork.length - 1];
      if (last && last.summary.trim().toLowerCase() === normalized) {
        return { session, duplicate: true };
      }
    }

    session.completedWork.push(entry);
    session.version += 1;
    session.updatedAt = new Date().toISOString();
    return { session, duplicate: false };
  }

  recordBlockerCorrection(
    id: string,
    fromBlocker: BlockerCategory,
    toBlocker: BlockerCategory,
    note: string | null,
  ): ExecutionSession {
    const session = this.require(id);
    session.blockerCorrections.push({
      fromBlocker,
      toBlocker,
      note,
      correctedAt: new Date().toISOString(),
    });
    session.blocker = toBlocker;
    session.version += 1;
    session.updatedAt = new Date().toISOString();
    return session;
  }

  require(id: string): ExecutionSession {
    const session = this.sessions.get(id);
    if (!session) {
      throw new SessionNotFoundError(id);
    }
    return session;
  }
}
