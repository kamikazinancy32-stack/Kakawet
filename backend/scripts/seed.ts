/**
 * Demo data for local development:  npm run db:seed
 *
 * Creates 4 users (password: kakawet-demo), a family group and a published
 * Secret Santa event whose registration closes in 10 minutes and whose draw runs
 * 15 minutes from now - so you can watch the scheduler do the draw.
 */
import { prisma } from '../src/lib/prisma.js';
import { hashPassword } from '../src/services/auth.service.js';

const PASSWORD = 'kakawet-demo';
const people = [
  { email: 'nancy@demo.kakawet', displayName: 'Nancy' },
  { email: 'jean@demo.kakawet', displayName: 'Jean' },
  { email: 'aline@demo.kakawet', displayName: 'Aline' },
  { email: 'eric@demo.kakawet', displayName: 'Eric' },
];

const existing = await prisma.user.findUnique({ where: { email: people[0]!.email } });
if (existing) {
  console.log('Demo data already exists. Sign in as nancy@demo.kakawet / kakawet-demo');
  process.exit(0);
}

const passwordHash = await hashPassword(PASSWORD);
const users = [];
for (const p of people) users.push(await prisma.user.create({ data: { ...p, passwordHash } }));

const group = await prisma.group.create({
  data: {
    name: 'The Demo Family',
    description: 'A sample group created by the seed script.',
    createdById: users[0]!.id,
    members: {
      create: users.map((u, i) => ({ userId: u.id, role: i === 0 ? ('ADMIN' as const) : ('MEMBER' as const) })),
    },
  },
});

const now = Date.now();
const minutes = (m: number) => new Date(now + m * 60_000);
const event = await prisma.event.create({
  data: {
    groupId: group.id,
    createdById: users[0]!.id,
    name: 'Demo Secret Santa',
    description: 'Watch the automatic draw happen 15 minutes after seeding.',
    gameMode: 'SECRET_SANTA',
    status: 'REGISTRATION_OPEN',
    timezone: 'UTC',
    registrationOpensAt: minutes(-60),
    registrationClosesAt: minutes(10),
    drawAt: minutes(15),
    exchangeAt: minutes(60 * 24 * 7),
    currency: 'USD',
    budgetMinCents: 1000,
    budgetMaxCents: 2500,
    publishedAt: new Date(),
    participants: { create: users.map((u) => ({ userId: u.id, wishlist: { create: {} } })) },
    drawJob: { create: { runAt: minutes(15) } },
  },
});

console.log('✅ Seeded demo data');
console.log(`   Sign in as any of: ${people.map((p) => p.email).join(', ')}`);
console.log(`   Password: ${PASSWORD}`);
console.log(`   Event "${event.name}" draws at ${event.drawAt.toISOString()}`);
await prisma.$disconnect();
