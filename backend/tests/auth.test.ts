import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { Client, PASSWORD, registerClient, resetDb } from './helpers.js';

beforeEach(resetDb);

describe('health check', () => {
  it('reports healthy when the database is reachable', async () => {
    const res = await new Client().get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

describe('registration & login', () => {
  it('registers, sets an HTTP-only session cookie, and never returns the password hash', async () => {
    const client = await new Client().init();
    const res = await client.post('/api/auth/register', {
      email: 'Nancy@Example.com',
      password: PASSWORD,
      displayName: 'Nancy',
    });
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('nancy@example.com'); // normalised
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|argon2/);
    const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('kk_session='));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);

    const stored = await prisma.user.findUniqueOrThrow({ where: { email: 'nancy@example.com' } });
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
    // the session token itself is not stored - only its hash
    const token = cookie!.split(';')[0]!.split('=')[1]!;
    expect(await prisma.session.count({ where: { tokenHash: token } })).toBe(0);
  });

  it('rejects duplicate emails and weak passwords', async () => {
    const a = await new Client().init();
    await a.post('/api/auth/register', { email: 'x@example.com', password: PASSWORD, displayName: 'X' });
    const dup = await a.post('/api/auth/register', { email: 'X@example.com', password: PASSWORD, displayName: 'X2' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_TAKEN');

    const weak = await a.post('/api/auth/register', { email: 'y@example.com', password: 'short', displayName: 'Y' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('logs in with correct credentials only', async () => {
    const user = await registerClient('Login Tester');
    const email = user.user.email!;

    const bad = await (await new Client().init()).post('/api/auth/login', { identifier: email, password: 'wrong-password' });
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('INVALID_CREDENTIALS');

    const unknown = await (await new Client().init()).post('/api/auth/login', { identifier: 'nobody@example.com', password: PASSWORD });
    expect(unknown.status).toBe(401);

    const client = await new Client().init();
    const ok = await client.post('/api/auth/login', { identifier: email.toUpperCase(), password: PASSWORD });
    expect(ok.status).toBe(200);
    expect((await client.get('/api/auth/me')).body.user.id).toBe(user.user.id);
  });

  it('logout destroys the session server-side', async () => {
    const client = await registerClient();
    expect((await client.get('/api/auth/me')).status).toBe(200);
    expect((await client.post('/api/auth/logout')).status).toBe(204);
    expect((await client.get('/api/auth/me')).status).toBe(401);
    expect(await prisma.session.count()).toBe(0);
  });

  it('data persists across logins', async () => {
    const client = await registerClient('Persistent');
    await client.post('/api/groups', { name: 'My Persistent Group' });
    await client.post('/api/auth/logout');
    const again = await new Client().init();
    await again.post('/api/auth/login', { identifier: client.user.email!, password: PASSWORD });
    const groups = await again.get('/api/groups');
    expect(groups.body.groups.map((g: { name: string }) => g.name)).toEqual(['My Persistent Group']);
  });

  it('suspended users cannot sign in', async () => {
    const client = await registerClient();
    await prisma.user.update({ where: { id: client.user.id }, data: { status: 'SUSPENDED' } });
    expect((await client.get('/api/auth/me')).status).toBe(401);
    const res = await (await new Client().init()).post('/api/auth/login', { identifier: client.user.email!, password: PASSWORD });
    expect(res.status).toBe(403);
  });

  it('changing the password signs out other sessions', async () => {
    const a = await registerClient();
    const b = await new Client().init();
    await b.post('/api/auth/login', { identifier: a.user.email!, password: PASSWORD });
    const res = await a.post('/api/users/me/password', { currentPassword: PASSWORD, newPassword: 'a-brand-new-password' });
    expect(res.status).toBe(204);
    expect((await a.get('/api/auth/me')).status).toBe(200);
    expect((await b.get('/api/auth/me')).status).toBe(401);
  });
});

describe('request protection', () => {
  it('requires authentication for private routes', async () => {
    const anon = await new Client().init();
    for (const url of ['/api/groups', '/api/dashboard', '/api/notifications', '/api/me/assignments']) {
      expect((await anon.get(url)).status).toBe(401);
    }
  });

  it('rejects state-changing requests without the CSRF header', async () => {
    const client = await registerClient();
    const res = await client.agent.post('/api/groups').send({ name: 'No CSRF' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_TOKEN_INVALID');
  });

  it('platform admin routes are closed to normal users', async () => {
    const client = await registerClient();
    expect((await client.get('/api/admin/stats')).status).toBe(403);
    await prisma.user.update({ where: { id: client.user.id }, data: { platformRole: 'PLATFORM_ADMIN' } });
    const stats = await client.get('/api/admin/stats');
    expect(stats.status).toBe(200);
    expect(stats.body.users).toBe(1);
  });
});
