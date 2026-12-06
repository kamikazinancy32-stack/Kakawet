import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { Client, createGroup, inviteAndJoin, registerClient, resetDb } from './helpers.js';

beforeEach(resetDb);

describe('groups', () => {
  it('creator becomes the group administrator', async () => {
    const admin = await registerClient();
    const res = await admin.post('/api/groups', { name: 'The Kamikazi Family', description: 'Family gifts' });
    expect(res.status).toBe(201);
    expect(res.body.group).toMatchObject({ name: 'The Kamikazi Family', myRole: 'ADMIN', memberCount: 1 });
  });

  it('validates group input', async () => {
    const admin = await registerClient();
    const res = await admin.post('/api/groups', { name: 'x' });
    expect(res.status).toBe(400);
  });

  it('groups are isolated: outsiders get 404 for everything', async () => {
    const familyAdmin = await registerClient();
    const outsider = await registerClient();
    const family = await createGroup(familyAdmin);
    await createGroup(outsider, 'Office Friends');

    for (const url of [`/api/groups/${family.id}`, `/api/groups/${family.id}/members`, `/api/groups/${family.id}/events`]) {
      expect((await outsider.get(url)).status).toBe(404);
    }
    expect((await outsider.post(`/api/groups/${family.id}/invitations`, {})).status).toBe(404);
    const mine = await outsider.get('/api/groups');
    expect(mine.body.groups).toHaveLength(1);
    expect(mine.body.groups[0].name).toBe('Office Friends');
  });

  it('only admins can manage the group', async () => {
    const admin = await registerClient();
    const member = await registerClient();
    const group = await createGroup(admin);
    await inviteAndJoin(admin, group.id, member);

    expect((await member.patch(`/api/groups/${group.id}`, { name: 'Hijacked' })).status).toBe(403);
    expect((await member.post(`/api/groups/${group.id}/invitations`, {})).status).toBe(403);
    expect((await member.post(`/api/groups/${group.id}/archive`)).status).toBe(403);
    expect((await member.post(`/api/groups/${group.id}/managed-profiles`, { displayName: 'Kid' })).status).toBe(403);
  });

  it('admin can remove members, but the last admin is protected', async () => {
    const admin = await registerClient();
    const member = await registerClient();
    const group = await createGroup(admin);
    await inviteAndJoin(admin, group.id, member);

    const members = (await admin.get(`/api/groups/${group.id}/members`)).body.members;
    const memberRow = members.find((m: { userId: string }) => m.userId === member.user.id);
    expect((await admin.delete(`/api/groups/${group.id}/members/${memberRow.membershipId}`)).status).toBe(204);
    expect((await member.get(`/api/groups/${group.id}`)).status).toBe(404);

    const leave = await admin.post(`/api/groups/${group.id}/leave`);
    expect(leave.status).toBe(400);
    expect(leave.body.error.code).toBe('LAST_ADMIN');
  });

  it('archived groups are read-only', async () => {
    const admin = await registerClient();
    const group = await createGroup(admin);
    await admin.post(`/api/groups/${group.id}/archive`);
    const res = await admin.post(`/api/groups/${group.id}/invitations`, {});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('GROUP_ARCHIVED');
  });
});

describe('invitations', () => {
  it('creates a link and code shown once; only hashes are stored', async () => {
    const admin = await registerClient();
    const group = await createGroup(admin);
    const res = await admin.post(`/api/groups/${group.id}/invitations`, { label: 'Cousins', expiresInDays: 7 });
    expect(res.status).toBe(201);
    expect(res.body.link).toBe(`http://localhost:4200/join/${res.body.token}`);
    expect(res.body.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    const stored = await prisma.invitation.findUniqueOrThrow({ where: { id: res.body.invitation.id } });
    expect(stored.tokenHash).not.toBe(res.body.token);
    expect(JSON.stringify(stored)).not.toContain(res.body.token);

    const list = await admin.get(`/api/groups/${group.id}/invitations`);
    expect(JSON.stringify(list.body)).not.toContain(res.body.token);
    expect(list.body.invitations[0].state).toBe('ACTIVE');
  });

  it('joins with the link token or the typed code (case-insensitive)', async () => {
    const admin = await registerClient();
    const group = await createGroup(admin, 'The Kamikazi Family');
    const inv = (await admin.post(`/api/groups/${group.id}/invitations`, {})).body;

    const anon = await new Client().init();
    const preview = await anon.get(`/api/invitations/preview?token=${inv.token}`);
    expect(preview.status).toBe(200);
    expect(preview.body.group.name).toBe('The Kamikazi Family');

    const a = await registerClient();
    expect((await a.post('/api/invitations/accept', { token: inv.token })).body).toMatchObject({ groupId: group.id, status: 'ACTIVE' });

    const b = await registerClient();
    const typed = inv.code.toLowerCase().replace('-', ' ');
    expect((await b.post('/api/invitations/accept', { code: typed })).body.status).toBe('ACTIVE');
    expect((await admin.get(`/api/groups/${group.id}`)).body.group.memberCount).toBe(3);

    // accepting again is harmless
    expect((await a.post('/api/invitations/accept', { token: inv.token })).body.alreadyMember).toBe(true);
  });

  it('rejects revoked, expired and used-up invitations', async () => {
    const admin = await registerClient();
    const group = await createGroup(admin);

    const revoked = (await admin.post(`/api/groups/${group.id}/invitations`, {})).body;
    await admin.delete(`/api/groups/${group.id}/invitations/${revoked.invitation.id}`);
    const u1 = await registerClient();
    const r1 = await u1.post('/api/invitations/accept', { token: revoked.token });
    expect(r1.status).toBe(404);
    expect(r1.body.error.code).toBe('INVITATION_INVALID');

    const expiring = (await admin.post(`/api/groups/${group.id}/invitations`, { expiresInDays: 1 })).body;
    await prisma.invitation.update({ where: { id: expiring.invitation.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await u1.post('/api/invitations/accept', { token: expiring.token })).status).toBe(404);

    const single = (await admin.post(`/api/groups/${group.id}/invitations`, { maxUses: 1 })).body;
    expect((await u1.post('/api/invitations/accept', { token: single.token })).status).toBe(200);
    const u2 = await registerClient();
    expect((await u2.post('/api/invitations/accept', { token: single.token })).status).toBe(404);

    expect((await u2.post('/api/invitations/accept', { token: 'x'.repeat(43) })).status).toBe(404);
  });

  it('supports admin approval when the group requires it', async () => {
    const admin = await registerClient();
    const group = await createGroup(admin, 'Approval Group', { requireApproval: true });
    const member = await registerClient();
    const inv = (await admin.post(`/api/groups/${group.id}/invitations`, {})).body;
    expect((await member.post('/api/invitations/accept', { token: inv.token })).body.status).toBe('PENDING');

    // pending members cannot see the group yet
    expect((await member.get(`/api/groups/${group.id}`)).status).toBe(404);

    const members = (await admin.get(`/api/groups/${group.id}/members`)).body.members;
    const pending = members.find((m: { status: string }) => m.status === 'PENDING');
    expect((await admin.post(`/api/groups/${group.id}/members/${pending.membershipId}/approve`)).status).toBe(204);
    expect((await member.get(`/api/groups/${group.id}`)).status).toBe(200);
  });
});

describe('managed profiles', () => {
  it('admin creates a profile; the child must replace the one-time code with a private password', async () => {
    const admin = await registerClient();
    const group = await createGroup(admin);
    const created = await admin.post(`/api/groups/${group.id}/managed-profiles`, { displayName: 'Amani' });
    expect(created.status).toBe(201);
    const { username, accessCode } = created.body;
    expect(username).toMatch(/^amani-/);

    const child = await new Client().init();
    const login = await child.post('/api/auth/login', { identifier: username, password: accessCode });
    expect(login.status).toBe(200);
    expect(login.body.user.mustSetPassword).toBe(true);

    // can't use the app until a private password is chosen
    const blocked = await child.get('/api/groups');
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('PASSWORD_SETUP_REQUIRED');

    expect((await child.post('/api/auth/set-password', { newPassword: 'amani-secret-pw' })).status).toBe(200);
    expect((await child.get('/api/groups')).body.groups[0].id).toBe(group.id);

    // the admin's copy of the access code no longer works
    const adminTry = await (await new Client().init()).post('/api/auth/login', { identifier: username, password: accessCode });
    expect(adminTry.status).toBe(401);
  });

  it('resetting the code signs the profile out everywhere', async () => {
    const admin = await registerClient();
    const group = await createGroup(admin);
    const { username, accessCode, userId } = (await admin.post(`/api/groups/${group.id}/managed-profiles`, { displayName: 'Kid' })).body;
    const child = await new Client().init();
    await child.post('/api/auth/login', { identifier: username, password: accessCode });
    await child.post('/api/auth/set-password', { newPassword: 'kid-password-1' });

    const reset = await admin.post(`/api/groups/${group.id}/managed-profiles/${userId}/reset-code`);
    expect(reset.status).toBe(200);
    expect(reset.body.accessCode).not.toBe(accessCode);
    expect((await child.get('/api/auth/me')).status).toBe(401);
  });

  it('managed profiles cannot be made admins', async () => {
    const admin = await registerClient();
    const group = await createGroup(admin);
    const { userId } = (await admin.post(`/api/groups/${group.id}/managed-profiles`, { displayName: 'Kid' })).body;
    const members = (await admin.get(`/api/groups/${group.id}/members`)).body.members;
    const kid = members.find((m: { userId: string }) => m.userId === userId);
    expect(kid.isManaged).toBe(true);
    const res = await admin.patch(`/api/groups/${group.id}/members/${kid.membershipId}`, { role: 'ADMIN' });
    expect(res.status).toBe(400);
  });
});
