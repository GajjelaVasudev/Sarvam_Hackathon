import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BLOCKER_CATEGORIES } from '../src/modules/agent/agent.schemas.js';
import { AgentService } from '../src/modules/agent/agent.service.js';
import {
  buildFallbackFirstAction,
  evaluateFirstAction,
  selectIntervention,
  shouldAskClarification,
} from '../src/modules/agent/intervention.policy.js';
import {
  assertTransition,
  InvalidStateTransitionError,
} from '../src/modules/agent/session.state-machine.js';
import { InMemorySessionStore } from '../src/modules/agent/session.store.js';
import { SarvamClient } from '../src/modules/sarvam/sarvam.client.js';
import { SarvamService } from '../src/modules/sarvam/sarvam.service.js';

function mockSarvamCompletion(content: string): Response {
  return new Response(
    JSON.stringify({
      id: 'mock-id',
      object: 'chat.completion',
      model: 'sarvam-105b',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 50, completion_tokens: 40, total_tokens: 90 },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

describe('Intervention policy & first-action guardrails', () => {
  it('maps every blocker category to a distinct deterministic intervention', () => {
    const strategies = new Set<string>();
    for (const blocker of BLOCKER_CATEGORIES) {
      const plan = selectIntervention(blocker);
      assert.ok(plan.strategy.length > 0);
      assert.ok(plan.label.length > 0);
      assert.equal(plan.allowSkipClarification, true);
      strategies.add(plan.strategy);

      const fallback = buildFallbackFirstAction(blocker, 'my lab report');
      assert.equal(evaluateFirstAction(fallback).valid, true, `Fallback invalid for ${blocker}: ${fallback}`);
    }
    assert.equal(strategies.size, BLOCKER_CATEGORIES.length);
  });

  it('rejects generic motivational phrases and vague actions', () => {
    assert.equal(evaluateFirstAction('You got this, believe in yourself!').valid, false);
    assert.equal(evaluateFirstAction('Study').valid, false);
    assert.equal(evaluateFirstAction('Maybe think about starting later').valid, false);
    assert.equal(
      evaluateFirstAction('Open the lab PDF and highlight the first equation.').valid,
      true,
    );
  });

  it('asks at most one clarification question per session', () => {
    assert.equal(
      shouldAskClarification({
        clarificationNeeded: true,
        clarificationQuestion: 'Which assignment are you working on?',
        clarificationAskedCount: 0,
        blocker: 'OTHER',
        confidence: null,
      }),
      true,
    );

    assert.equal(
      shouldAskClarification({
        clarificationNeeded: true,
        clarificationQuestion: 'Still unclear—what else?',
        clarificationAskedCount: 1,
        blocker: 'OTHER',
        confidence: 0.2,
      }),
      false,
    );
  });
});

describe('Execution state machine & AgentService session lifecycle', () => {
  it('rejects invalid state transitions', () => {
    assert.throws(
      () => assertTransition('CAPTURED', 'DONE'),
      (err: unknown) => err instanceof InvalidStateTransitionError,
    );
  });

  it('supports clarification, blocker correction, start, progress, park, resume, and complete', async () => {
    const sarvamService = new SarvamService(
      new SarvamClient({
        apiKey: 'sk_test_123456',
        fetchImpl: async () =>
          mockSarvamCompletion(
            JSON.stringify({
              task: 'Prepare slides',
              blocker: 'OTHER',
              confidence: 0.3,
              reason: 'User said they keep avoiding slides without saying why.',
              clarificationNeeded: true,
              clarificationQuestion: 'What part of the slides feels hardest to start?',
              suggestedFirstAction: null,
            }),
          ),
      }),
    );

    const agent = new AgentService(sarvamService, new InMemorySessionStore());

    // CAPTURED -> UNDERSTANDING -> CLARIFYING
    const created = await agent.createSession({
      intention: 'I keep avoiding my presentation slides.',
      source: 'text',
    });
    assert.equal(created.state, 'CLARIFYING');
    assert.equal(created.clarificationAskedCount, 1);

    // User corrects blocker directly -> ACTION_OFFERED with preserved correction history
    const corrected = agent.correctBlocker(
      created.id,
      'FEAR_PERFECTIONISM',
      'I worry the design looks ugly',
    );
    assert.equal(corrected.state, 'ACTION_OFFERED');
    assert.equal(corrected.blocker, 'FEAR_PERFECTIONISM');
    assert.equal(corrected.blockerCorrections.length, 1);
    assert.equal(corrected.blockerCorrections[0].fromBlocker, 'OTHER');
    assert.equal(corrected.blockerCorrections[0].toBlocker, 'FEAR_PERFECTIONISM');
    assert.equal(corrected.intervention?.strategy, 'UGLY_FIRST_DRAFT');

    // Start -> WORKING
    const working = agent.startWorking(created.id);
    assert.equal(working.state, 'WORKING');

    // Record progress -> CHECKING
    const checking = agent.recordProgress(
      created.id,
      'Created title slide and rough 3-bullet outline',
      'Add one rough sentence to slide 2',
    );
    assert.equal(checking.state, 'CHECKING');
    assert.equal(checking.completedWork.length, 1);
    assert.equal(checking.nextAction, 'Add one rough sentence to slide 2');

    // Park -> PARKED (preserves original intention & next action)
    const parked = agent.parkSession(created.id, 'Class starting in 5 minutes');
    assert.equal(parked.state, 'PARKED');
    assert.equal(parked.originalIntention, 'I keep avoiding my presentation slides.');
    assert.equal(parked.nextAction, 'Add one rough sentence to slide 2');

    // Resume -> ACTION_OFFERED
    const resumed = agent.resumeSession(created.id);
    assert.equal(resumed.state, 'ACTION_OFFERED');
    assert.equal(resumed.parkReason, null);
    assert.equal(resumed.completedWork.length, 1);

    // Start -> progress -> DONE
    agent.startWorking(created.id);
    agent.recordProgress(created.id, 'Drafted slide 2');
    const done = agent.completeSession(created.id, 'Finished rough deck');
    assert.equal(done.state, 'DONE');
    assert.equal(done.completedWork.length, 3);
    assert.equal(done.nextAction, null);
  });

  it('falls back to a safe deterministic action when Sarvam provider fails', async () => {
    const sarvamService = new SarvamService(
      new SarvamClient({
        apiKey: 'sk_test_123456',
        maxRetries: 0,
        fetchImpl: async () =>
          new Response(JSON.stringify({ error: { message: 'Temporary outage' } }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          }),
      }),
    );

    const agent = new AgentService(sarvamService, new InMemorySessionStore());
    const session = await agent.createSession({
      intention: 'I need to start my calculus homework.',
      source: 'text',
    });

    assert.equal(session.state, 'ACTION_OFFERED');
    assert.equal(session.blocker, 'OTHER');
    assert.equal(session.confidence, null);
    assert.equal(evaluateFirstAction(session.firstAction).valid, true);
  });
});
