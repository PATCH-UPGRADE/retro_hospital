// Fully unattended overnight batch: runs the Qwen3+critic gameplay loop for
// every task in the queue. Each task gets up to MAX_PHASES phases (auto-fed
// the previous critique as director feedback between phases, the same way a
// human would in the visual loop) before being abandoned and left clean for
// the next task. Every ~CHECKPOINT_EVERY real steps, a checkpoint marker is
// logged purely so a later review pass has clean chunk boundaries to read -
// it does NOT pause or wait for anyone, since nobody's watching overnight.
import { spawnSync } from 'node:child_process';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { TASKS } from './tasks.mjs';

const SUB_ITERATIONS = 8;
const THRESHOLD = 8;
const MAX_PHASES = 3;
const CHECKPOINT_EVERY = 10;
const INDEX_PATH = path.resolve('tools/gameplay-loop/runs/OVERNIGHT-INDEX.json');

function run(args) {
  const proc = spawnSync('node', ['tools/gameplay-loop/orchestrator.mjs', ...args], { encoding: 'utf8', cwd: path.resolve('.') });
  process.stdout.write(proc.stdout ?? '');
  if (proc.stderr) process.stderr.write(proc.stderr);
  const start = proc.stdout.lastIndexOf('===JSON_SUMMARY_START===');
  const end = proc.stdout.lastIndexOf('===JSON_SUMMARY_END===');
  try {
    return JSON.parse(proc.stdout.slice(start + '===JSON_SUMMARY_START==='.length, end));
  } catch {
    return { error: 'no parseable summary', exitCode: proc.status };
  }
}

async function main() {
  await mkdir(path.resolve('tools/gameplay-loop/runs'), { recursive: true });
  const results = [];
  let globalSteps = 0;
  let lastCheckpointAt = 0;

  for (const task of TASKS) {
    console.log(`\n=== ${task.id} ===`);
    let summary = run([task.id, '--sub-iterations', String(SUB_ITERATIONS), '--threshold', String(THRESHOLD)]);

    for (let phase = 2; phase <= MAX_PHASES && summary && !summary.error && !summary.stoppedEarly; phase++) {
      console.log(`[${task.id}] phase ${phase}: not converged (score ${summary.lastScore}), feeding critique back...`);
      summary = run([
        task.id,
        '--resume',
        summary.runDir,
        '--feedback',
        summary.lastCritique ?? 'Try a different approach - the previous attempt did not converge.',
        '--sub-iterations',
        String(SUB_ITERATIONS),
        '--threshold',
        String(THRESHOLD),
      ]);
    }

    if (summary && !summary.error) {
      globalSteps += summary.checkpointCount * SUB_ITERATIONS; // upper bound; exact count is in the run's log.jsonl
    }
    results.push({ taskId: task.id, ...summary });
    await writeFile(INDEX_PATH, JSON.stringify(results, null, 2), 'utf8');

    if (globalSteps - lastCheckpointAt >= CHECKPOINT_EVERY) {
      console.log(`\n--- CHECKPOINT: ~${globalSteps} total steps so far, ${results.length}/${TASKS.length} tasks attempted ---\n`);
      lastCheckpointAt = globalSteps;
    }

    if (!summary?.stoppedEarly) {
      console.log(`[${task.id}] UNRESOLVED after ${MAX_PHASES} phases - left uncommitted/reverted, moving on.`);
    }
  }

  console.log(`\nDone. Index at ${INDEX_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
