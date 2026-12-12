import fs from 'node:fs';
import path from 'node:path';
import { TimelineSchema, computeTotalFrames } from '../src/schema/timeline';

const timelinePath = path.resolve(__dirname, '../src/data/timeline.json');
if (!fs.existsSync(timelinePath)) {
  console.error(`[ERROR] Missing timeline file: ${timelinePath}`);
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(timelinePath, 'utf-8'));
const parsed = TimelineSchema.safeParse(raw);

if (!parsed.success) {
  console.error('[ERROR] timeline.json validation failed:');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.') || 'root'}: ${issue.message}`);
  }
  process.exit(1);
}

const totalFrames = computeTotalFrames(parsed.data);
const totalSec = (totalFrames / parsed.data.fps).toFixed(2);
console.log(
  `[OK] timeline.json is valid | theme=${parsed.data.theme}, scenes=${parsed.data.scenes.length}, ` +
    `duration=${totalSec}s (${totalFrames} frames @ ${parsed.data.fps}fps)`
);
