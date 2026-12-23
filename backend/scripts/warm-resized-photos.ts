/**
 * Makes the smaller copies (lib/resizedPhotos.ts) of every photo already in the public bucket, so
 * nobody waits for the first resize. New uploads do this on their own; run this once after the
 * release that added it, or after importing spots.
 *
 *   npx tsx scripts/warm-resized-photos.ts            # dry run: counts only
 *   npx tsx scripts/warm-resized-photos.ts --apply    # makes and stores the missing copies
 *
 * Only adds files under `resized/`. Originals and the database are never touched, and running it
 * again only fills what is missing.
 */
import { MINIO_BUCKET } from '../src/config';
import { listBucketKeys } from '../src/lib/s3';
import { isPhotoKey, makeResized, resizedKey, WARM_WIDTHS } from '../src/lib/resizedPhotos';

async function main() {
  const apply = process.argv.includes('--apply');
  const keys = await listBucketKeys(MINIO_BUCKET);
  const have = new Set(keys);
  const photos = keys.filter(isPhotoKey);
  const missing = photos.flatMap((key) => WARM_WIDTHS.filter((w) => !have.has(resizedKey(w, key))).map((width) => ({ key, width })));
  console.log(`${photos.length} photo(s), ${missing.length} missing cop${missing.length === 1 ? 'y' : 'ies'}.`);
  if (!apply) return console.log('Dry run. Add --apply to make them.');
  let made = 0, failed = 0;
  const next = async (): Promise<void> => {
    for (let job = missing.shift(); job; job = missing.shift()) {
      try {
        if (await makeResized(job.key, job.width, { ahead: true })) made++;
        else failed++;
      } catch (err: any) {
        failed++;
        console.warn(`  skipped ${job.key} at ${job.width}: ${err?.message || err}`);
      }
      if ((made + failed) % 100 === 0) console.log(`  ${made + failed} done`);
    }
  };
  await Promise.all([next(), next()]);
  console.log(`Made ${made}, skipped ${failed} (a skipped photo is still served as its original).`);
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
