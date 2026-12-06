/**
 * The most important tests: event rules, the scheduled draw, and assignment privacy.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { runDrawJob } from '../src/services/draw.service.js';
import {
  createGroup,
  createPublishedEvent,
  DAY,
  eventTimeline,
  HOUR,
  inviteAndJoin,
  registerClient,
  resetDb,
  setupEvent,
  tickAt,
  wall,
} from './helpers.js';

beforeEach(resetDb);

const AFTER_CLOSE = 1.5 * HOUR;
const AFTER_DRAW = 2 * HOUR + 60_000;

describe('event creation & validation', () => {
  it('validates dates, budgets and time zones', async () => {
    const admin = await registerClient();
    const group = await createGroup(admin);
    const base = { name: 'Xmas', gameMode: 'SECRET_SANTA', timezone: 'UTC', ...eventTimeline() };
    const url = `/api/groups/${group.id}/events`;

    const drawBeforeClose = await admin.post(url, { ...base, drawAt: wall(new Date(Date.now() + 30 * 60_000)) });
    expect(drawBeforeClose.status).toBe(400);
    expect(drawBeforeClose.body.error.code).toBe('INVALID_TIMELINE');

    const exchangeBeforeDraw = await admin.post(url, { ...base, exchangeAt: wall(new Date(Date.now() + 90 * 60_000)) });
    expect(exchangeBeforeDraw.body.error.code).toBe('INVALID_TIMELINE');

    const pastClose = await admin.post(url, {
      ...base,
      registrationOpensAt: wall(new Date(Date.now() - 3 * DAY)),
      registrationClosesAt: wall(new Date(Date.now() - 2 * DAY)),
    });
    expect(pastClose.body.error.code).toBe('INVALID_TIMELINE');

    const badBudget = await admin.post(url, { ...base, budgetMinCents: 5000, budgetMaxCents: 1000 });
    expect(badBudget.body.error.code).toBe('INVALID_BUDGET');

    const badZone = await admin.post(url, { ...base, timezone: 'Mars/Olympus' });
    expect(badZone.status).toBe(400);

    const ok = await admin.post(url, {
      ...base,
      timezone: 'Africa/Kigali',
      registrationOpensAt: '2099-12-01T08:00',
      registrationClosesAt: '2099-12-20T20:00',
      drawAt: '2099-12-24T18:00',
      exchangeAt: '2099-12-25T12:00',
    });
    expect(ok.status).toBe(201);
    expect(ok.body.event.drawAt).toBe('2099-12-24T16:00:00.000Z'); // Kigali is UTC+2
    expect(ok.body.event.wallTimes.drawAt).toBe('2099-12-24T18:00');
    expect(ok.body.event.status).toBe('DRAFT');
  });

  it('only admins create events; drafts are hidden from members', async () => {
    const admin = await registerClient();
    const member = await registerClient();
    const group = await createGroup(admin);
    await inviteAndJoin(admin, group.id, member);
    const body = { name: 'Xmas', gameMode: 'SECRET_SANTA', timezone: 'UTC', ...eventTimeline() };

    expect((await member.post(`/api/groups/${group.id}/events`, body)).status).toBe(403);
    const draft = (await admin.post(`/api/groups/${group.id}/events`, body)).body.event;
    expect((await member.get(`/api/events/${draft.id}`)).status).toBe(404);
    expect((await member.get(`/api/groups/${group.id}/events`)).body.events).toHaveLength(0);

    await admin.post(`/api/events/${draft.id}/publish`);
    expect((await member.get(`/api/events/${draft.id}`)).body.canJoin).toBe(true);
  });

  it('members join/leave during registration only', async () => {
    const { members, event } = await setupEvent({ memberCount: 1, adminJoins: false });
    const m = members[0]!;
    expect((await m.post(`/api/events/${event.id}/join`)).body.error.code).toBe('ALREADY_JOINED');
    expect((await m.post(`/api/events/${event.id}/leave`)).status).toBe(204);
    expect((await m.post(`/api/events/${event.id}/join`)).status).toBe(201);

    await tickAt(AFTER_CLOSE); // registration closes
    // Real clock is still inside the window, so force it closed in the DB as well:
    await prisma.event.update({ where: { id: event.id }, data: { registrationClosesAt: new Date(Date.now() - 1000) } });
    const late = await m.post(`/api/events/${event.id}/leave`);
    expect(late.status).toBe(400);
  });

  it('auto-enrol adds every member when published', async () => {
    const admin = await registerClient();
    const group = await createGroup(admin);
    for (let i = 0; i < 3; i++) await inviteAndJoin(admin, group.id, await registerClient());
    const event = await createPublishedEvent(admin, group.id, { autoEnrollMembers: true });
    expect((await admin.get(`/api/events/${event.id}/participants`)).body.participants).toHaveLength(4);
  });
});

describe('scheduled draw', () => {
  it('runs automatically at draw time and gives everyone exactly one valid assignment', async () => {
    const { admin, members, event } = await setupEvent({ memberCount: 5, adminJoins: true });
    const everyone = [admin, ...members];

    // Before the scheduled time: nothing happens, nobody can see an assignment.
    await tickAt(AFTER_CLOSE);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).status).toBe('SCHEDULED');
    const early = await members[0]!.get(`/api/events/${event.id}/my-assignment`);
    expect(early.body).toMatchObject({ assigned: false, picked: false, recipient: null });
    expect((await members[0]!.get(`/api/events/${event.id}/my-assignment/wishlist`)).body.error.code).toBe('NOT_DRAWN_YET');

    // At the scheduled time the scheduler draws - no browser involved.
    const result = await tickAt(AFTER_DRAW);
    expect(result.draws).toEqual(['SUCCEEDED']);

    const assignments = await prisma.assignment.findMany({ where: { eventId: event.id } });
    expect(assignments).toHaveLength(6);
    expect(new Set(assignments.map((a) => a.giverId)).size).toBe(6);
    expect(new Set(assignments.map((a) => a.recipientId)).size).toBe(6);
    for (const a of assignments) expect(a.giverId).not.toBe(a.recipientId);

    const names = new Set<string>();
    for (const c of everyone) {
      const mine = (await c.get(`/api/events/${event.id}/my-assignment`)).body;
      expect(mine.assigned).toBe(true);
      expect(mine.picked).toBe(true);
      expect(mine.recipient.displayName).not.toBe(c.user.displayName);
      names.add(mine.recipient.displayName);
    }
    expect(names.size).toBe(6); // every person is somebody's recipient

    // Everyone got an in-app notification.
    expect(await prisma.notification.count({ where: { type: 'DRAW_COMPLETED' } })).toBe(6);
  });

  it('never runs twice: repeated ticks, concurrent workers, and restarts are safe', async () => {
    const { event, members } = await setupEvent({ memberCount: 4, adminJoins: false });
    await tickAt(AFTER_CLOSE);
    const job = await prisma.drawJob.findUniqueOrThrow({ where: { eventId: event.id } });

    const now = new Date(Date.now() + AFTER_DRAW);
    // Two workers race for the same job at the same instant.
    const results = await Promise.all([runDrawJob(job.id, now, 'worker-a'), runDrawJob(job.id, now, 'worker-b')]);
    expect(results.sort()).toEqual(['SKIPPED', 'SUCCEEDED']);

    const before = await members[0]!.get(`/api/events/${event.id}/my-assignment`);
    // More ticks later (e.g. after a server restart) change nothing.
    await tickAt(AFTER_DRAW + HOUR);
    await tickAt(AFTER_DRAW + 2 * HOUR);
    expect(await prisma.assignment.count({ where: { eventId: event.id } })).toBe(4);
    const after = await members[0]!.get(`/api/events/${event.id}/my-assignment`);
    expect(after.body.recipient).toEqual(before.body.recipient); // result never changes
  });

  it('recovers a job left RUNNING by a crashed server', async () => {
    const { event } = await setupEvent({ memberCount: 2, adminJoins: false });
    await tickAt(AFTER_CLOSE);
    await prisma.drawJob.update({
      where: { eventId: event.id },
      data: { status: 'RUNNING', lockedAt: new Date(Date.now() - 10 * 60_000), lockedBy: 'dead-server' },
    });
    expect((await tickAt(AFTER_DRAW)).draws).toEqual(['SUCCEEDED']);
    expect(await prisma.assignment.count({ where: { eventId: event.id } })).toBe(2);
  });

  it('blocks the draw for an odd number of participants, until the organiser fixes it', async () => {
    const { admin, group, members, event } = await setupEvent({ memberCount: 3, adminJoins: false });
    await tickAt(AFTER_CLOSE);

    const detail = (await admin.get(`/api/events/${event.id}`)).body;
    expect(detail.event.status).toBe('REGISTRATION_CLOSED');
    expect(detail.event.drawBlockedReason).toBe(
      'There are currently 3 participants. An even number is required for this exchange. Please add or remove a participant before drawing.',
    );
    expect(detail.draw).toMatchObject({ isValid: false, code: 'ODD_PARTICIPANT_COUNT', participantCount: 3 });

    expect((await tickAt(AFTER_DRAW)).draws).toEqual(['BLOCKED']);
    expect(await prisma.assignment.count()).toBe(0);
    expect(await prisma.notification.count({ where: { type: 'DRAW_BLOCKED', userId: admin.user.id } })).toBeGreaterThan(0);

    // Members cannot fix it themselves; the organiser adds one more person.
    const late = await registerClient('Late Cousin');
    await inviteAndJoin(admin, group.id, late);
    expect((await members[0]!.post(`/api/events/${event.id}/participants`, { userId: late.user.id })).status).toBe(403);
    expect((await admin.post(`/api/events/${event.id}/participants`, { userId: late.user.id })).status).toBe(201);
    expect((await admin.get(`/api/events/${event.id}`)).body.event.status).toBe('SCHEDULED');

    expect((await tickAt(AFTER_DRAW + 60_000)).draws).toEqual(['SUCCEEDED']);
    expect(await prisma.assignment.count({ where: { eventId: event.id } })).toBe(4);
  });

  it('a cancelled event is never drawn', async () => {
    const { admin, event } = await setupEvent({ memberCount: 2, adminJoins: false });
    await admin.post(`/api/events/${event.id}/cancel`);
    expect((await tickAt(AFTER_DRAW)).draws).toEqual([]);
    expect(await prisma.assignment.count()).toBe(0);
  });

  it('the database itself rejects self-assignment and duplicate assignments', async () => {
    const { event } = await setupEvent({ memberCount: 2, adminJoins: false });
    const [p1, p2] = await prisma.eventParticipant.findMany({ where: { eventId: event.id } });
    await expect(
      prisma.assignment.create({ data: { eventId: event.id, giverId: p1!.id, recipientId: p1!.id } }),
    ).rejects.toThrow();
    await prisma.assignment.create({ data: { eventId: event.id, giverId: p1!.id, recipientId: p2!.id } });
    await expect(
      prisma.assignment.create({ data: { eventId: event.id, giverId: p1!.id, recipientId: p2!.id } }),
    ).rejects.toThrow();
  });
});

describe('assignment privacy', () => {
  it('a non-participating group admin cannot see any assignment', async () => {
    const { admin, event } = await setupEvent({ memberCount: 4, adminJoins: false });
    await tickAt(AFTER_CLOSE);
    await tickAt(AFTER_DRAW);

    const res = await admin.get(`/api/events/${event.id}/my-assignment`);
    expect(res.status).toBe(403);
    expect((await admin.get(`/api/events/${event.id}/my-assignment/wishlist`)).status).toBe(403);
  });

  it('responses that admins/members see never contain other people’s pairings', async () => {
    const { admin, members, event, group } = await setupEvent({ memberCount: 3, adminJoins: true });
    await tickAt(AFTER_CLOSE);
    await tickAt(AFTER_DRAW);

    const urls = [
      `/api/events/${event.id}`,
      `/api/events/${event.id}/participants`,
      `/api/groups/${group.id}/events`,
      `/api/groups/${group.id}/members`,
      '/api/dashboard',
      '/api/notifications',
    ];
    const assignmentIds = (await prisma.assignment.findMany()).map((a) => a.id);
    for (const url of urls) {
      const text = JSON.stringify((await admin.get(url)).body);
      expect(text).not.toMatch(/giverId|recipientId|"giver"/);
      for (const id of assignmentIds) expect(text).not.toContain(id);
    }

    // The dashboard shows only MY OWN assignment.
    expect((await admin.get('/api/dashboard')).body.assignments).toHaveLength(1);

    // "Picked" tells you that you were chosen - never by whom.
    const mine = (await members[0]!.get(`/api/events/${event.id}/my-assignment`)).body;
    expect(Object.keys(mine)).not.toContain('giver');
    expect(mine.picked).toBe(true);
  });

  it('there is no API route that lists assignments', async () => {
    const { admin, event } = await setupEvent({ memberCount: 2, adminJoins: true });
    for (const url of [`/api/events/${event.id}/assignments`, `/api/admin/assignments`, `/api/events/${event.id}/draw`]) {
      expect((await admin.get(url)).status).toBe(404);
    }
  });

  it('a managed profile’s manager cannot see the child’s assignment', async () => {
    const admin = await registerClient('Parent');
    const group = await createGroup(admin);
    const { username, accessCode } = (await admin.post(`/api/groups/${group.id}/managed-profiles`, { displayName: 'Child' })).body;
    const sibling = await registerClient('Sibling');
    await inviteAndJoin(admin, group.id, sibling);
    const { Client } = await import('./helpers.js');
    const child = await new Client().init();
    await child.post('/api/auth/login', { identifier: username, password: accessCode });
    await child.post('/api/auth/set-password', { newPassword: 'child-private-pw' });

    const event = await createPublishedEvent(admin, group.id);
    await child.post(`/api/events/${event.id}/join`);
    await sibling.post(`/api/events/${event.id}/join`);
    await tickAt(AFTER_CLOSE);
    await tickAt(AFTER_DRAW);

    expect((await child.get(`/api/events/${event.id}/my-assignment`)).body.recipient.displayName).toBe('Sibling');
    expect((await admin.get(`/api/events/${event.id}/my-assignment`)).status).toBe(403);
  });
});

describe('wishlists & gift progress', () => {
  it('CRUD + reorder on my own wishlist', async () => {
    const { members, event } = await setupEvent({ memberCount: 2, adminJoins: false });
    const m = members[0]!;
    const url = `/api/events/${event.id}/wishlist`;

    const a = (await m.post(`${url}/items`, { name: 'Book', priceCents: 1500, url: 'https://example.com/book' })).body.item;
    const b = (await m.post(`${url}/items`, { name: 'Scarf', description: 'Blue, please' })).body.item;
    expect((await m.post(`${url}/items`, { name: 'Bad link', url: 'javascript:alert(1)' })).status).toBe(400);

    expect((await m.patch(`${url}/items/${a.id}`, { name: 'Hardcover book' })).body.item.name).toBe('Hardcover book');
    const reordered = (await m.put(`${url}/order`, { itemIds: [b.id, a.id] })).body;
    expect(reordered.items.map((i: { name: string }) => i.name)).toEqual(['Scarf', 'Hardcover book']);
    expect((await m.put(`${url}/order`, { itemIds: [a.id] })).status).toBe(400);

    expect((await m.delete(`${url}/items/${b.id}`)).status).toBe(204);
    expect((await m.get(url)).body.items).toHaveLength(1);

    // another member cannot touch my items
    const other = members[1]!;
    expect((await other.patch(`${url}/items/${a.id}`, { name: 'Hacked' })).status).toBe(404);
    expect((await other.delete(`${url}/items/${a.id}`)).status).toBe(404);
  });

  it('wishlists lock at the deadline', async () => {
    const { members, event } = await setupEvent({ memberCount: 2, adminJoins: false });
    await prisma.event.update({ where: { id: event.id }, data: { wishlistDeadline: new Date(Date.now() - 1000) } });
    const res = await members[0]!.post(`/api/events/${event.id}/wishlist/items`, { name: 'Too late' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('WISHLIST_LOCKED');
  });

  it("only the giver sees the recipient's wishlist; progress is private", async () => {
    const { members, event } = await setupEvent({ memberCount: 4, adminJoins: false });
    for (const m of members) {
      await m.post(`/api/events/${event.id}/wishlist/items`, { name: `Gift for ${m.user.displayName}` });
    }
    await tickAt(AFTER_CLOSE);
    await tickAt(AFTER_DRAW);

    for (const m of members) {
      const mine = (await m.get(`/api/events/${event.id}/my-assignment`)).body;
      const wl = (await m.get(`/api/events/${event.id}/my-assignment/wishlist`)).body;
      expect(wl.recipient.displayName).toBe(mine.recipient.displayName);
      expect(wl.items).toEqual([expect.objectContaining({ name: `Gift for ${mine.recipient.displayName}` })]);
    }

    const giver = members[0]!;
    const progress = await giver.put(`/api/events/${event.id}/my-assignment/progress`, { status: 'GIFT_PURCHASED', note: 'Bought it!' });
    expect(progress.body.progress.status).toBe('GIFT_PURCHASED');

    // Nobody else's responses contain the giver's note.
    for (const other of members.slice(1)) {
      for (const url of [`/api/events/${event.id}/my-assignment`, '/api/me/assignments', '/api/dashboard']) {
        expect(JSON.stringify((await other.get(url)).body)).not.toContain('Bought it!');
      }
    }
    const list = (await giver.get('/api/me/assignments')).body.assignments;
    expect(list[0].progress.status).toBe('GIFT_PURCHASED');
  });
});

describe('white elephant', () => {
  it('allows odd counts and draws a public turn order instead of assignments', async () => {
    const { members, event } = await setupEvent({ memberCount: 3, adminJoins: false, extra: { gameMode: 'WHITE_ELEPHANT' } });
    await tickAt(AFTER_CLOSE);
    expect((await tickAt(AFTER_DRAW)).draws).toEqual(['SUCCEEDED']);
    expect(await prisma.assignment.count()).toBe(0);
    const turns = (await members[0]!.get(`/api/events/${event.id}/turn-order`)).body.turns;
    expect(turns.map((t: { position: number }) => t.position)).toEqual([1, 2, 3]);
    expect(turns.filter((t: { isMe: boolean }) => t.isMe)).toHaveLength(1);
  });
});

describe('exchange completion', () => {
  it('marks the exchange completed after the exchange date', async () => {
    const { event } = await setupEvent({ memberCount: 2, adminJoins: false });
    await tickAt(AFTER_CLOSE);
    await tickAt(AFTER_DRAW);
    await tickAt(4 * DAY);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).status).toBe('EXCHANGE_COMPLETED');
  });
});
