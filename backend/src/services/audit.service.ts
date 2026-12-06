/**
 * Audit log: an append-only record of important actions (who removed whom,
 * when a draw ran...). It helps answer "what happened?" without ever storing
 * secret information such as assignment pairs.
 */
import { prisma, type Db } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';

export interface AuditEntry {
  actorId?: string | null;
  action: string;
  groupId?: string | null;
  eventId?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
}

export async function audit(entry: AuditEntry, db: Db = prisma) {
  try {
    await db.auditLog.create({ data: { ...entry, metadata: entry.metadata ?? undefined } });
  } catch (err) {
    // Auditing must never break the user's action.
    logger.warn({ err, action: entry.action }, 'Failed to write audit log');
  }
}
