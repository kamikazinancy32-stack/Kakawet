/**
 * THE DRAW ENGINE.
 *
 * Guarantees:
 *  1. Runs on the server, automatically, at the scheduled time (no browser needed).
 *  2. Runs EXACTLY ONCE:
 *     • A worker must "claim" the job with an atomic conditional UPDATE. If two
 *       servers try at the same instant, the database lets only one succeed.
 *     • The event row is locked (SELECT ... FOR UPDATE) during the draw.
 *     • Unique constraints on assignments make a second set of assignments
 *       physically impossible to insert.
 *  3. All-or-nothing: assignments + status change happen in ONE transaction.
 *  4. Survives restarts: the job lives in the database. A job left RUNNING by
 *     a crashed server is reclaimed after a timeout and safely retried.
 *  5. Validates participants immediately before drawing.
 *
 * PRIVACY: nothing in this file logs or returns who was paired with whom.
 */
import { hostname } from 'node:os';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';
import { lockEvent } from './access.service.js';
import { audit } from './audit.service.js';
import { getGameModeStrategy } from './game-modes/index.js';
import { notifyGroupAdmins, notifyUsers } from './notification.service.js';

export const STALE_LOCK_MS = 5 * 60 * 1000;
export const MAX_ATTEMPTS = 5;
export const WORKER_ID = `${hostname()}:${process.pid}`;

type DrawOutcome =
  | { kind: 'DRAWN'; participantCount: number }
  | { kind: 'ALREADY_DONE' }
  | { kind: 'NOT_DUE'; drawAt: Date }
  | { kind: 'BLOCKED'; code: string; message: string };

export type DrawJobResult = 'SUCCEEDED' | 'BLOCKED' | 'FAILED' | 'SKIPPED' | 'RESCHEDULED';

/** Exponential back-off for unexpected failures: 1, 2, 4, 8 ... minutes. */
const retryDelayMs = (attempts: number) => Math.min(2 ** Math.max(attempts - 1, 0), 60) * 60_000;

export async function runDueDrawJobs(now: Date, workerId = WORKER_ID) {
  const staleBefore = new Date(now.getTime() - STALE_LOCK_MS);
  const due = await prisma.drawJob.findMany({
    where: {
      runAt: { lte: now },
      OR: [
        { status: 'PENDING' },
        { status: 'FAILED', attempts: { lt: MAX_ATTEMPTS } },
        { status: 'RUNNING', lockedAt: { lt: staleBefore } },
      ],
    },
    orderBy: { runAt: 'asc' },
    take: 50,
  });

  const results: DrawJobResult[] = [];
  for (const job of due) {
    if (job.status === 'FAILED' && now.getTime() - job.updatedAt.getTime() < retryDelayMs(job.attempts)) continue;
    results.push(await runDrawJob(job.id, now, workerId));
  }
  return results;
}

export async function runDrawJob(jobId: string, now: Date, workerId = WORKER_ID): Promise<DrawJobResult> {
  const staleBefore = new Date(now.getTime() - STALE_LOCK_MS);

  // STEP 1 - claim. Only one caller can flip this row to RUNNING.
  const claim = await prisma.drawJob.updateMany({
    where: {
      id: jobId,
      runAt: { lte: now },
      OR: [
        { status: 'PENDING' },
        { status: 'FAILED', attempts: { lt: MAX_ATTEMPTS } },
        { status: 'RUNNING', lockedAt: { lt: staleBefore } },
      ],
    },
    data: { status: 'RUNNING', lockedAt: now, lockedBy: workerId, attempts: { increment: 1 } },
  });
  if (claim.count === 0) return 'SKIPPED';

  const job = await prisma.drawJob.findUniqueOrThrow({ where: { id: jobId } });
  const eventId = job.eventId;

  try {
    // STEP 2 - draw inside a single transaction.
    const outcome = await prisma.$transaction(
      async (tx): Promise<DrawOutcome> => {
        await lockEvent(tx, eventId);
        const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } });

        const existing =
          (await tx.assignment.count({ where: { eventId } })) + (await tx.whiteElephantTurn.count({ where: { eventId } }));
        if (existing > 0 || event.status === 'DRAW_COMPLETED' || event.status === 'EXCHANGE_COMPLETED') {
          return { kind: 'ALREADY_DONE' };
        }
        if (event.status === 'DRAFT' || event.status === 'CANCELLED') {
          return { kind: 'BLOCKED', code: 'EVENT_NOT_ACTIVE', message: 'This event is not active.' };
        }
        if (event.drawAt > now) return { kind: 'NOT_DUE', drawAt: event.drawAt };

        // STEP 3 - validate eligibility right before drawing.
        const participants = await tx.eventParticipant.findMany({
          where: { eventId },
          select: { id: true },
          orderBy: { joinedAt: 'asc' },
        });
        const strategy = getGameModeStrategy(event.gameMode);
        const validation = strategy.validateParticipantCount(participants.length);
        if (!validation.ok) {
          await tx.event.update({
            where: { id: eventId },
            data: { status: 'REGISTRATION_CLOSED', drawBlockedReason: validation.message },
          });
          return { kind: 'BLOCKED', code: validation.code, message: validation.message };
        }

        // STEP 4 - generate + persist all results together.
        await strategy.executeDraw(tx, eventId, participants.map((p) => p.id));
        await tx.event.update({
          where: { id: eventId },
          data: { status: 'DRAW_COMPLETED', drawCompletedAt: now, drawBlockedReason: null },
        });
        return { kind: 'DRAWN', participantCount: participants.length };
      },
      { timeout: 60_000 },
    );

    return await finishJob(jobId, eventId, outcome);
  } catch (err) {
    // Unexpected failure: the transaction rolled back, so NO partial assignments exist.
    const message = err instanceof Error ? err.message.slice(0, 500) : 'Unknown error';
    logger.error({ err, eventId, jobId, attempt: job.attempts }, 'Draw job failed');
    await prisma.drawJob.update({
      where: { id: jobId },
      data: { status: 'FAILED', lastError: message, lockedAt: null, lockedBy: null },
    });
    if (job.attempts >= MAX_ATTEMPTS) {
      const event = await prisma.event.findUnique({ where: { id: eventId }, select: { groupId: true, name: true } });
      if (event) {
        await notifyGroupAdmins(event.groupId, {
          type: 'DRAW_FAILED',
          title: `Draw failed: ${event.name}`,
          body: 'The automatic draw could not be completed. Please contact support.',
          link: `/events/${eventId}`,
        });
      }
    }
    return 'FAILED';
  }
}

async function finishJob(jobId: string, eventId: string, outcome: DrawOutcome): Promise<DrawJobResult> {
  switch (outcome.kind) {
    case 'DRAWN':
    case 'ALREADY_DONE': {
      await prisma.drawJob.update({
        where: { id: jobId },
        data: { status: 'SUCCEEDED', completedAt: new Date(), lastError: null, lockedAt: null, lockedBy: null },
      });
      if (outcome.kind === 'DRAWN') await announceDraw(eventId, outcome.participantCount);
      return 'SUCCEEDED';
    }
    case 'NOT_DUE': {
      await prisma.drawJob.update({
        where: { id: jobId },
        data: { status: 'PENDING', runAt: outcome.drawAt, lockedAt: null, lockedBy: null, attempts: { decrement: 1 } },
      });
      return 'RESCHEDULED';
    }
    case 'BLOCKED': {
      await prisma.drawJob.update({
        where: { id: jobId },
        data: { status: 'BLOCKED', lastError: outcome.message, lockedAt: null, lockedBy: null },
      });
      const event = await prisma.event.findUniqueOrThrow({ where: { id: eventId }, select: { groupId: true, name: true } });
      await notifyGroupAdmins(
        event.groupId,
        { type: 'DRAW_BLOCKED', title: `Draw on hold: ${event.name}`, body: outcome.message, link: `/events/${eventId}` },
        { email: true },
      );
      logger.warn({ eventId, code: outcome.code }, 'Draw blocked');
      return 'BLOCKED';
    }
  }
}

async function announceDraw(eventId: string, participantCount: number) {
  const event = await prisma.event.findUniqueOrThrow({
    where: { id: eventId },
    select: { name: true, groupId: true, gameMode: true, participants: { select: { userId: true } } },
  });
  logger.info({ eventId, participantCount }, 'Draw completed');
  await audit({ action: 'DRAW_COMPLETED', groupId: event.groupId, eventId, metadata: { participantCount } });
  const isSecretSanta = event.gameMode === 'SECRET_SANTA';
  await notifyUsers(
    event.participants.map((p) => p.userId),
    {
      type: 'DRAW_COMPLETED',
      title: `The draw for ${event.name} is done! 🎁`,
      body: isSecretSanta
        ? 'Your secret assignment is ready. Open Kakawet to reveal who you are gifting - keep it a secret!'
        : 'The turn order is ready. Open Kakawet to see when it is your turn.',
      link: isSecretSanta ? `/events/${eventId}/reveal` : `/events/${eventId}`,
    },
    { email: true },
  );
}

/** Public, non-secret readiness info for the event page. */
export async function getDrawReadiness(eventId: string) {
  const event = await prisma.event.findUniqueOrThrow({
    where: { id: eventId },
    include: { drawJob: { select: { status: true } }, _count: { select: { participants: true } } },
  });
  const count = event._count.participants;
  const validation = getGameModeStrategy(event.gameMode).validateParticipantCount(count);
  return {
    participantCount: count,
    isValid: validation.ok,
    message: validation.ok ? null : validation.message,
    code: validation.ok ? null : validation.code,
    jobStatus: event.drawJob?.status ?? null,
    blockedReason: event.drawBlockedReason,
  };
}
