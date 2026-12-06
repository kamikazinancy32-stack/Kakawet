/**
 * Promotes an existing account to PLATFORM administrator.
 *   npm run make-admin -- someone@example.com
 * (There is deliberately no API endpoint for this.)
 */
import { prisma } from '../src/lib/prisma.js';

const email = process.argv[2]?.toLowerCase();
if (!email) {
  console.error('Usage: npm run make-admin -- <email>');
  process.exit(1);
}
const user = await prisma.user.findUnique({ where: { email } });
if (!user) {
  console.error(`No user with email ${email}. Register first.`);
  process.exit(1);
}
await prisma.user.update({ where: { id: user.id }, data: { platformRole: 'PLATFORM_ADMIN' } });
console.log(`✅ ${email} is now a platform administrator.`);
await prisma.$disconnect();
