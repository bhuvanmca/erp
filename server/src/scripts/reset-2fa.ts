/**
 * Turns off two-step verification for one account, for a super admin who has lost their phone
 * and has no other super admin to reset it from the portal. Run on the Pi:
 *   docker compose exec api node dist/scripts/reset-2fa.js someone@example.com
 */
import { prisma } from '../lib/prisma';
import { audit } from '../lib/audit';

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) {
    console.error('Usage: node dist/scripts/reset-2fa.js <email>');
    process.exit(1);
  }
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    console.error(`No account with email ${email}`);
    process.exit(1);
  }
  await prisma.user.update({ where: { id: user.id }, data: { totpSecret: null, totpEnabledAt: null, tokenVersion: { increment: 1 } } });
  audit(undefined, 'RESET_2FA', 'User', user.id, { via: 'command line' });
  console.log(`Two-step verification is off for ${email}. They can sign in with their password and set it up again.`);
  // Give the audit write a moment before disconnecting.
  await new Promise((r) => setTimeout(r, 500));
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
