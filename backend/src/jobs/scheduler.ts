/**
 * Background scheduler.
 *
 * Every SCHEDULER_INTERVAL_SECONDS it runs one "tick":
 *   1. close registration for events whose closing time passed
 *   2. run draws that are due (database-backed jobs, see draw.service.ts)
 *   3. mark exchanges completed once their date passed
 *   4. delete expired sessions
 *
 * Because ALL state lives in PostgreSQL, a restart loses nothing: the next tick
 * simply finds whatever is due. Running several servers is also safe - the draw
 * job claim is atomic.
 */
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { runDueDrawJobs, WORKER_ID } from '../services/draw.service.js';
import { closeDueRegistrations, completeDueExchanges } from '../services/lifecycle.service.js';

export async function runSchedulerTick(now = new Date(), workerId = WORKER_ID) {
  const closed = await closeDueRegistrations(now);
  const draws = await runDueDrawJobs(now, workerId);
  const completed = await completeDueExchanges(now);
  const { count: expiredSessions } = await prisma.session.deleteMany({ where: { expiresAt: { lt: now } } });
  return { closed, draws, completed, expiredSessions };
}

let timer: NodeJS.Timeout | null = null;
let running = false;

export function startScheduler() {
  if (timer) return;
  const tick = async () => {
    if (running) return; // never overlap ticks within one process
    running = true;
    try {
      const result = await runSchedulerTick();
      if (result.closed || result.draws.length || result.completed) logger.info(result, 'Scheduler tick');
    } catch (err) {
      logger.error({ err }, 'Scheduler tick failed');
    } finally {
      running = false;
    }
  };
  timer = setInterval(tick, env.SCHEDULER_INTERVAL_SECONDS * 1000);
  void tick(); // catch up immediately on startup (e.g. draws missed while the server was down)
  logger.info(`Scheduler started (every ${env.SCHEDULER_INTERVAL_SECONDS}s)`);
}

export function stopScheduler() {
  if (timer) clearInterval(timer);
  timer = null;
}
