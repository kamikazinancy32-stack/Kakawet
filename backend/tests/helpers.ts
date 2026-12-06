/**
 * Test helpers: a logged-in HTTP client that behaves like the Angular app
 * (keeps cookies, sends the CSRF header), plus factories for common setups.
 */
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { runSchedulerTick } from '../src/jobs/scheduler.js';

export const app = createApp();

export async function resetDb() {
  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  // DELETE (not TRUNCATE): TRUNCATE creates brand-new data files every time, which is
  // very slow on Windows when antivirus scans each new file. Foreign-key checks are
  // switched off just for this transaction so table order doesn't matter.
  await prisma.$transaction([
    prisma.$executeRawUnsafe('SET LOCAL session_replication_role = replica'),
    ...tables.map((t) => prisma.$executeRawUnsafe(`DELETE FROM "public"."${t.tablename}"`)),
  ]);
}

export class Client {
  readonly agent: ReturnType<typeof request.agent>;
  private csrf = '';
  user!: { id: string; displayName: string; email: string | null; username: string | null };

  constructor() {
    this.agent = request.agent(app);
  }

  async init() {
    const res = await this.agent.get('/api/health');
    const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    const xsrf = cookies.find((c) => c.startsWith('XSRF-TOKEN='));
    if (xsrf) this.csrf = decodeURIComponent(xsrf.split(';')[0]!.split('=')[1]!);
    return this;
  }

  get(url: string) {
    return this.agent.get(url);
  }
  post(url: string, body: object = {}) {
    return this.agent.post(url).set('X-XSRF-TOKEN', this.csrf).send(body);
  }
  put(url: string, body: object = {}) {
    return this.agent.put(url).set('X-XSRF-TOKEN', this.csrf).send(body);
  }
  patch(url: string, body: object = {}) {
    return this.agent.patch(url).set('X-XSRF-TOKEN', this.csrf).send(body);
  }
  delete(url: string) {
    return this.agent.delete(url).set('X-XSRF-TOKEN', this.csrf);
  }
}

let counter = 0;
export const PASSWORD = 'correct-horse-battery';

export async function registerClient(displayName?: string): Promise<Client> {
  counter += 1;
  const name = displayName ?? `User ${counter}`;
  const client = await new Client().init();
  const res = await client.post('/api/auth/register', {
    email: `user${counter}-${Date.now()}@example.com`,
    password: PASSWORD,
    displayName: name,
  });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  client.user = res.body.user;
  return client;
}

/** Formats a Date as a UTC wall-clock string, matching events created with timezone "UTC". */
export const wall = (d: Date) => d.toISOString().slice(0, 16);
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export async function createGroup(admin: Client, name = 'The Test Family', extra: object = {}) {
  const res = await admin.post('/api/groups', { name, ...extra });
  if (res.status !== 201) throw new Error(`createGroup failed: ${JSON.stringify(res.body)}`);
  return res.body.group as { id: string; name: string };
}

export async function inviteAndJoin(admin: Client, groupId: string, member: Client) {
  const inv = await admin.post(`/api/groups/${groupId}/invitations`, {});
  const res = await member.post('/api/invitations/accept', { token: inv.body.token });
  if (res.status !== 200) throw new Error(`join failed: ${JSON.stringify(res.body)}`);
}

/** Registration open NOW, closes in 1h, draw in 2h, exchange in 3 days. */
export function eventTimeline(base = new Date()) {
  return {
    registrationOpensAt: wall(new Date(base.getTime() - HOUR)),
    registrationClosesAt: wall(new Date(base.getTime() + HOUR)),
    drawAt: wall(new Date(base.getTime() + 2 * HOUR)),
    exchangeAt: wall(new Date(base.getTime() + 3 * DAY)),
  };
}

export async function createPublishedEvent(admin: Client, groupId: string, extra: object = {}) {
  const res = await admin.post(`/api/groups/${groupId}/events`, {
    name: 'Holiday Exchange',
    gameMode: 'SECRET_SANTA',
    timezone: 'UTC',
    currency: 'USD',
    budgetMinCents: 1000,
    budgetMaxCents: 3000,
    ...eventTimeline(),
    ...extra,
  });
  if (res.status !== 201) throw new Error(`createEvent failed: ${JSON.stringify(res.body)}`);
  const pub = await admin.post(`/api/events/${res.body.event.id}/publish`);
  if (pub.status !== 200) throw new Error(`publish failed: ${JSON.stringify(pub.body)}`);
  return pub.body.event as { id: string; drawAt: string; registrationClosesAt: string };
}

/**
 * A group with an admin plus `memberCount` members, and a published event.
 * `adminJoins` decides whether the admin is also a participant.
 */
export async function setupEvent(options: { memberCount: number; adminJoins: boolean; extra?: object }) {
  const admin = await registerClient('Admin Parent');
  const group = await createGroup(admin);
  const members: Client[] = [];
  for (let i = 0; i < options.memberCount; i++) {
    const m = await registerClient(`Member ${i + 1}`);
    await inviteAndJoin(admin, group.id, m);
    members.push(m);
  }
  const event = await createPublishedEvent(admin, group.id, options.extra);
  for (const m of members) {
    const r = await m.post(`/api/events/${event.id}/join`);
    if (r.status !== 201) throw new Error(`join event failed: ${JSON.stringify(r.body)}`);
  }
  if (options.adminJoins) await admin.post(`/api/events/${event.id}/join`);
  return { admin, group, members, event };
}

/** Simulates time passing: runs the scheduler as if it were `ms` from now. */
export function tickAt(ms: number) {
  return runSchedulerTick(new Date(Date.now() + ms), 'test-worker');
}
