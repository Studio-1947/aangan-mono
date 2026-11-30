/**
 * One-off for the "one photo per person" change (lib/profilePhoto.ts, 2026-11-30): for every
 * business, fills whichever of the main owner's two photos is empty from the other.
 *
 *   npx tsx scripts/sync-profile-photos.ts            # dry run: counts only
 *   npx tsx scripts/sync-profile-photos.ts --apply    # writes
 *
 * Never overwrites a photo that is set. Owners with two different photos are only counted; they
 * become one the next time either is changed.
 */
import { eq } from 'drizzle-orm';
import { db, schema, pool } from '../src/db';
import { accountFollowsBusinessPhoto, businessFollowsAccountPhoto } from '../src/lib/profilePhoto';

async function main() {
  const apply = process.argv.includes('--apply');
  const rows = await db.select({ p: schema.providers, avatar: schema.users.avatar })
    .from(schema.providers).innerJoin(schema.users, eq(schema.users.id, schema.providers.userId));
  let toBusiness = 0, toAccount = 0, differ = 0;
  for (const { p, avatar } of rows) {
    const biz = String((p.extras as Record<string, unknown> | null)?.host_avatar || '');
    if (avatar && !biz) { toBusiness++; if (apply) await businessFollowsAccountPhoto(p.userId, avatar); }
    else if (biz && !avatar) { toAccount++; if (apply) await accountFollowsBusinessPhoto(p.userId, biz); }
    else if (biz && avatar && biz !== avatar) differ++;
  }
  console.log(`${apply ? 'Updated' : 'Would update'}: ${toBusiness} business photo(s) from the account, ${toAccount} account photo(s) from the business. Left alone (two different photos): ${differ}.`);
  await pool.end();
}

main().catch((e) => { console.error(e); process.exit(1); });
