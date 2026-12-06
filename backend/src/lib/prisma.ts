/**
 * A single shared Prisma client for the whole process.
 * Prisma 7 talks to PostgreSQL through a "driver adapter" (here: node-postgres).
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { env } from '../config/env.js';

const adapter = new PrismaPg({ connectionString: env.DATABASE_URL });

export const prisma = new PrismaClient({ adapter });

/** The type of the `tx` object inside `prisma.$transaction(async (tx) => ...)`. */
export type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
/** Either the main client or a transaction client - services accept both. */
export type Db = typeof prisma | Tx;
