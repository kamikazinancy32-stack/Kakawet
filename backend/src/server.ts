/**
 * Entry point: starts the HTTP server and the background scheduler.
 */
import { createApp } from './app.js';
import { env } from './config/env.js';
import { startScheduler, stopScheduler } from './jobs/scheduler.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';

const app = createApp();
const server = app.listen(env.PORT, () => {
  logger.info(`Kakawet API listening on http://localhost:${env.PORT}/api`);
  if (env.SCHEDULER_ENABLED) startScheduler();
});

async function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down...`);
  stopScheduler();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
