// Fully unattended overnight batch: runs the Qwen3+Gemma asset loop for every
// asset in QUEUE, one at a time, no live Claude checkpoints. Each asset runs
// to convergence (Gemma score >= threshold) or a step cap, whichever first,
// then we move on. Nothing here touches real game source - results just land
// in tools/asset-loop/runs/ and an index for the morning review pass.
import { spawnSync } from 'node:child_process';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const QUEUE = [
  'room_er',
  'room_or',
  'room_icu',
  'room_exam',
  'room_waiting',
  'room_pharmacy',
  'room_lab',
  'room_office',
  'room_hallway',
  'room_reception',
  'room_staffroom',
  'room_imaging',
  'device_monitor',
  'device_ventilator',
  'device_imagingmachine',
  'device_infusionpump',
  'device_labanalyzer',
];

const SUB_ITERATIONS = 10;
const THRESHOLD = 8;
const INDEX_PATH = path.resolve('tools/asset-loop/runs/OVERNIGHT-INDEX.json');

async function main() {
  await mkdir(path.resolve('tools/asset-loop/runs'), { recursive: true });
  const results = [];
  const queue = process.argv.length > 2 ? process.argv.slice(2) : QUEUE;

  for (const assetKey of queue) {
    console.log(`\n=== ${assetKey} ===`);
    const proc = spawnSync(
      'node',
      ['tools/asset-loop/orchestrator.mjs', assetKey, '--sub-iterations', String(SUB_ITERATIONS), '--threshold', String(THRESHOLD)],
      { encoding: 'utf8', cwd: path.resolve('.') }
    );
    process.stdout.write(proc.stdout ?? '');
    if (proc.stderr) process.stderr.write(proc.stderr);

    let summary = null;
    try {
      const jsonStart = proc.stdout.lastIndexOf('{');
      summary = JSON.parse(proc.stdout.slice(jsonStart));
    } catch {
      summary = { assetKey, error: 'orchestrator did not produce a parseable summary - check its log above', exitCode: proc.status };
    }
    results.push(summary);
    await writeFile(INDEX_PATH, JSON.stringify(results, null, 2), 'utf8');
  }

  console.log(`\nDone. Index at ${INDEX_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
