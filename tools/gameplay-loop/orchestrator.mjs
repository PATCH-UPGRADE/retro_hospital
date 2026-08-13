// Gameplay coder+tester+critic loop: Qwen3 Coder (local) implements a task and
// writes a Vitest test proving it, an objective gate (tsc + vitest) is the hard
// filter, and a text-only local critic model judges whether the change actually
// satisfies the task intent (tests passing doesn't prove the tests aren't
// vacuous). Runs in bounded "phases" like the asset-loop orchestrator - each
// invocation does up to --sub-iterations rounds or stops early once the critic
// clears --threshold, then exits so a checkpoint can review before resuming.
import { execSync } from 'node:child_process';
import { writeFile, readFile, mkdir, appendFile } from 'node:fs/promises';
import path from 'node:path';
import { TASKS } from './tasks.mjs';

const LM_STUDIO_URL = 'http://localhost:1234/v1/chat/completions';
const CODER_MODEL = 'qwen/qwen3-coder-30b';
const CRITIC_MODEL = 'google/gemma-4-26b-a4b';
const REPO_ROOT = path.resolve('.');
const RUNS_DIR = path.resolve('tools/gameplay-loop/runs');

async function callLmStudio(model, messages, opts = {}) {
  const res = await fetch(LM_STUDIO_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, temperature: opts.temperature ?? 0.4, max_tokens: opts.maxTokens ?? 4000 }),
  });
  if (!res.ok) throw new Error(`LM Studio ${model} HTTP ${res.status}: ${await res.text()}`);
  const json = await res.json();
  const msg = json.choices[0].message;
  return { content: msg.content ?? '', reasoning: msg.reasoning_content ?? '', finishReason: json.choices[0].finish_reason };
}

function extractJson(text) {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error(`No JSON object found:\n${(text || '').slice(0, 500)}`);
  return JSON.parse(match[0]);
}

function parseFileBlocks(text) {
  const blocks = [];
  const re = /---FILE:\s*(.+?)\s*---\n([\s\S]*?)\n---END FILE---/g;
  let m;
  let lastIndex = 0;
  while ((m = re.exec(text))) {
    blocks.push({ path: m[1].trim(), content: m[2] });
    lastIndex = re.lastIndex;
  }
  if (blocks.length > 0) return blocks;

  // Response got cut off before the closing marker on its only/last block -
  // salvage it rather than discard the whole (expensive) generation.
  const looseRe = /---FILE:\s*(.+?)\s*---\n([\s\S]*)$/;
  const loose = text.slice(lastIndex).match(looseRe);
  if (loose) {
    console.log(`[coder] response truncated before ---END FILE--- for ${loose[1].trim()} - salvaging partial content anyway.`);
    blocks.push({ path: loose[1].trim(), content: loose[2] });
  }
  return blocks;
}

async function readContextFiles(paths) {
  const parts = [];
  for (const p of paths) {
    try {
      const content = await readFile(path.join(REPO_ROOT, p), 'utf8');
      parts.push(`---FILE: ${p}---\n${content}\n---END FILE---`);
    } catch {
      parts.push(`---FILE: ${p}---\n(does not exist yet)\n---END FILE---`);
    }
  }
  return parts.join('\n\n');
}

async function askCoder(task, history) {
  const contextBlock = await readContextFiles(task.contextFiles);
  const messages = [
    {
      role: 'system',
      content: `You are implementing a real feature in a TypeScript/Phaser hospital simulation game. You will be shown the CURRENT full content of the relevant files. Respond with ONLY one or more file blocks for files you are CREATING or MODIFYING (omit files you did not change), no prose outside the blocks. Each block starts with a line "---FILE: <path>---" followed immediately by the real, complete file contents (the actual TypeScript source code, verbatim - never a placeholder or comment describing what the code would do), and ends with a line "---END FILE---".

Rules:
- Output the ENTIRE new content of each file you touch, not a diff/patch.
- Prefer touching FEWER files - only files that genuinely need changes. Do not rewrite a large context file just to add one small piece; if only one function needs to change, still output that file's full content but keep everything else identical to what you were shown.
- Only touch files that make sense for this task; you may create new files (e.g. a new test file) but do not modify unrelated test files to force them to pass.
- Do not weaken or delete existing tests to make the build pass.
- TypeScript strict mode is on - avoid \`any\`, ensure types line up with what you can see in the shown files.
- Keep responses as short as correctness allows - you have a limited output budget and a cut-off response is a wasted turn.`,
    },
    { role: 'user', content: `Task: ${task.title}\n\n${task.brief}\n\nCurrent file contents:\n\n${contextBlock}` },
  ];
  for (const h of history) {
    if (h.touchedFiles?.length) {
      messages.push({ role: 'assistant', content: `(previous attempt touched: ${h.touchedFiles.join(', ')})` });
    }
    const label = h.role === 'director' ? 'LEAD ENGINEER NOTE (prioritize this)' : `Feedback (${h.kind}, score ${h.score ?? 'n/a'})`;
    messages.push({ role: 'user', content: `${label}: ${h.critique}\nRevise your file blocks to address this while keeping what already worked. Remember to output full file blocks again.` });
  }
  const { content, reasoning, finishReason } = await callLmStudio(CODER_MODEL, messages, { temperature: 0.4, maxTokens: 14000 });
  const blocks = parseFileBlocks(content || reasoning);
  if (blocks.length === 0) {
    throw new Error(`Coder produced no parseable FILE blocks (finish_reason=${finishReason}):\n${(content || reasoning).slice(0, 800)}`);
  }
  if (finishReason === 'length') {
    throw new Error(
      `Coder response hit the token limit mid-generation (finish_reason=length) - the salvaged content is likely an incomplete file. Touch fewer files and keep output shorter.`
    );
  }
  return blocks;
}

async function applyBlocks(blocks) {
  const touched = [];
  for (const b of blocks) {
    const full = path.join(REPO_ROOT, b.path);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, b.content, 'utf8');
    touched.push(b.path);
  }
  return touched;
}

async function snapshotFiles(runDir, step, touchedFiles) {
  const dir = path.join(runDir, `step-${step}-failed`);
  await mkdir(dir, { recursive: true });
  for (const f of touchedFiles) {
    try {
      const content = await readFile(path.join(REPO_ROOT, f), 'utf8');
      const safeName = f.replace(/\//g, '__');
      await writeFile(path.join(dir, safeName), content, 'utf8');
    } catch {
      /* best effort - file may not exist if applyBlocks partially failed */
    }
  }
}

function revertFiles(touchedFiles, everCommittedBaseline) {
  // Restore tracked files to their last-good state; remove new untracked files.
  for (const f of touchedFiles) {
    try {
      execSync(`git checkout -- "${f}"`, { cwd: REPO_ROOT, stdio: 'ignore' });
    } catch {
      // wasn't tracked (a new file) - remove it
      try {
        execSync(`git clean -f -- "${f}"`, { cwd: REPO_ROOT, stdio: 'ignore' });
      } catch {
        /* best effort */
      }
    }
  }
}

function tscErrorLines() {
  try {
    execSync('npx tsc --noEmit', { cwd: REPO_ROOT, stdio: 'pipe', timeout: 120000 });
    return [];
  } catch (err) {
    return (err.stdout?.toString() ?? '').split('\n').filter((l) => l.includes(': error TS'));
  }
}

// Normalize by dropping the (line,col) position, since a baseline error in a
// file the coder legitimately edits will shift lines without being a NEW error.
function normalizeTscLine(line) {
  return line.replace(/\(\d+,\d+\)/, '(-,-)');
}

// Pre-existing tsc errors unrelated to this loop's work (confirmed present on
// a clean checkout before any task runs) - never block on these, only on NEW
// errors the coder introduces.
let baselineTscErrors = null;
function getBaselineTscErrors() {
  if (baselineTscErrors === null) {
    baselineTscErrors = new Set(tscErrorLines().map(normalizeTscLine));
    console.log(`[gate] captured ${baselineTscErrors.size} pre-existing tsc error(s) as baseline (ignored going forward).`);
  }
  return baselineTscErrors;
}

function runGate() {
  const result = { pass: true, output: '' };
  const baseline = getBaselineTscErrors();
  const currentErrors = tscErrorLines();
  const newErrors = currentErrors.filter((l) => !baseline.has(normalizeTscLine(l)));
  if (newErrors.length > 0) {
    result.pass = false;
    result.output += `TSC introduced NEW errors (pre-existing baseline errors excluded):\n${newErrors.join('\n').slice(0, 4000)}\n`;
    return result;
  }
  try {
    execSync('npx vitest run', { cwd: REPO_ROOT, stdio: 'pipe', timeout: 180000 });
  } catch (err) {
    result.pass = false;
    result.output += `VITEST FAILED:\n${err.stdout?.toString().slice(0, 5000) ?? ''}\n${err.stderr?.toString().slice(0, 2000) ?? ''}\n`;
    return result;
  }
  result.output = 'tsc clean (relative to baseline), all vitest tests passed.';
  return result;
}

async function askCritic(task, touchedFiles, gateOutput) {
  const diff = execSync(`git diff -- ${touchedFiles.map((f) => `"${f}"`).join(' ')}`, { cwd: REPO_ROOT, maxBuffer: 10 * 1024 * 1024 }).toString();
  const newFiles = [];
  for (const f of touchedFiles) {
    try {
      execSync(`git ls-files --error-unmatch -- "${f}"`, { cwd: REPO_ROOT, stdio: 'ignore' });
    } catch {
      newFiles.push(f);
    }
  }
  let newFileContent = '';
  for (const f of newFiles) {
    try {
      newFileContent += `\n\n--- NEW FILE ${f} ---\n${(await readFile(path.join(REPO_ROOT, f), 'utf8')).slice(0, 6000)}`;
    } catch {
      /* ignore */
    }
  }

  const messages = [
    {
      role: 'user',
      content: `You are a senior engineer reviewing a junior's implementation against a task spec. Be skeptical - passing tests does not prove the task is done if the tests are shallow or don't actually exercise the described behavior.

Task: ${task.title}
${task.brief}

Build/test gate result: ${gateOutput}

Diff of modified tracked files:
${diff.slice(0, 8000)}
${newFileContent}

Score 1-10 on: does this actually implement what the task asked (not just "does it compile"), and does the new test genuinely prove the behavior (not vacuous/trivially-true)? Respond with ONLY a JSON object: {"score": <1-10 integer>, "critique": "<concrete, actionable sentences - name specific gaps>", "stop": <true if score >= 8, else false>}`,
    },
  ];
  for (const maxTokens of [2500, 4500]) {
    const { content, reasoning, finishReason } = await callLmStudio(CRITIC_MODEL, messages, { temperature: 0.3, maxTokens });
    try {
      return extractJson(content);
    } catch {
      try {
        return extractJson(reasoning);
      } catch {
        console.log(`[critic] unparseable at maxTokens=${maxTokens} (finish_reason=${finishReason}), retrying with a bigger budget`);
      }
    }
  }
  return { score: 0, critique: 'Critic failed to return a parseable verdict after retries - retry this step.', stop: false };
}

async function runPhase({ taskId, task, runDir, history, subIterations, threshold }) {
  const logFile = path.join(runDir, 'log.jsonl');
  let stoppedEarly = false;
  let lastRecord = null;

  // Prime the tsc baseline on the CURRENT clean tree, before any edits from
  // this phase are applied - otherwise the first iteration's own edits would
  // get baked into the baseline as if they were pre-existing.
  console.log(`[${taskId}] capturing tsc baseline on clean tree...`);
  getBaselineTscErrors();

  for (let i = 1; i <= subIterations; i++) {
    const globalStep = history.filter((h) => h.role !== 'director').length + 1;
    let touchedFiles = [];
    try {
      console.log(`[${taskId}] step ${globalStep}: asking coder...`);
      const blocks = await askCoder(task, history);
      touchedFiles = await applyBlocks(blocks);
      console.log(`[${taskId}] step ${globalStep}: touched ${touchedFiles.join(', ')}`);

      console.log(`[${taskId}] step ${globalStep}: running gate (tsc + vitest)...`);
      const gate = runGate();

      let verdict;
      if (!gate.pass) {
        console.log(`[${taskId}] step ${globalStep}: gate FAILED`);
        verdict = { score: 0, critique: `Build/test gate failed:\n${gate.output}`, stop: false };
      } else {
        console.log(`[${taskId}] step ${globalStep}: gate passed, asking critic...`);
        verdict = await askCritic(task, touchedFiles, gate.output);
      }

      const record = { step: globalStep, touchedFiles, gatePassed: gate.pass, score: verdict.score, critique: verdict.critique };
      await appendFile(logFile, JSON.stringify(record) + '\n', 'utf8');
      console.log(`[${taskId}] step ${globalStep}: score ${verdict.score}/10 - ${verdict.critique}`);

      history.push({ role: 'critic', kind: gate.pass ? 'critic' : 'gate', touchedFiles, score: verdict.score, critique: verdict.critique });
      lastRecord = record;

      if (gate.pass && verdict.score >= threshold) {
        stoppedEarly = true;
        break;
      }
      if (!gate.pass) {
        await snapshotFiles(runDir, globalStep, touchedFiles);
        revertFiles(touchedFiles);
      }
    } catch (err) {
      console.log(`[${taskId}] step ${globalStep}: soft failure - ${err.message.split('\n')[0]}`);
      await appendFile(logFile, JSON.stringify({ step: globalStep, error: err.message }) + '\n', 'utf8');
      if (touchedFiles.length) {
        await snapshotFiles(runDir, globalStep, touchedFiles);
        revertFiles(touchedFiles);
      }
    }
  }

  if (!stoppedEarly && lastRecord && lastRecord.touchedFiles?.length) {
    // Step cap hit without convergence - leave the tree clean for the next task.
    console.log(`[${taskId}] step cap reached without convergence, reverting to keep tree clean.`);
    revertFiles(lastRecord.touchedFiles);
  }

  return { history, lastRecord, stoppedEarly };
}

function parseArgs(argv) {
  const args = { subIterations: 8, threshold: 8 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--resume') args.resume = argv[++i];
    else if (a === '--feedback') args.feedback = argv[++i];
    else if (a === '--sub-iterations') args.subIterations = Number(argv[++i]);
    else if (a === '--threshold') args.threshold = Number(argv[++i]);
    else if (!args.taskId) args.taskId = a;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const task = TASKS.find((t) => t.id === args.taskId);
  if (!task) {
    console.error(`Usage: node orchestrator.mjs <taskId> [--resume <runDir>] [--feedback "text"] [--sub-iterations N] [--threshold N]`);
    console.error(`Known tasks: ${TASKS.map((t) => t.id).join(', ')}`);
    process.exit(1);
  }

  let runDir, history, checkpointCount;
  if (args.resume) {
    runDir = args.resume;
    const state = JSON.parse(await readFile(path.join(runDir, 'state.json'), 'utf8'));
    history = state.history;
    checkpointCount = state.checkpointCount;
    if (args.feedback) history.push({ role: 'director', critique: args.feedback });
  } else {
    runDir = path.join(RUNS_DIR, `${args.taskId}-${Date.now()}`);
    await mkdir(runDir, { recursive: true });
    history = [];
    checkpointCount = 0;
  }

  console.log(`[${args.taskId}] run dir: ${runDir} (checkpoint ${checkpointCount + 1})`);
  const { history: newHistory, lastRecord, stoppedEarly } = await runPhase({
    taskId: args.taskId,
    task,
    runDir,
    history,
    subIterations: args.subIterations,
    threshold: args.threshold,
  });
  checkpointCount += 1;
  await writeFile(path.join(runDir, 'state.json'), JSON.stringify({ history: newHistory, checkpointCount }, null, 2), 'utf8');

  if (stoppedEarly && lastRecord) {
    const msg = `[gameplay-loop] ${task.title}\n\nAuto-generated by tools/gameplay-loop coder+tester+critic loop.\nFinal critic score: ${lastRecord.score}/10 - ${lastRecord.critique}\n\nCo-Authored-By: Qwen3 Coder <noreply@local>`;
    execSync(`git add -- ${lastRecord.touchedFiles.map((f) => `"${f}"`).join(' ')}`, { cwd: REPO_ROOT });
    execSync('git commit -F -', { cwd: REPO_ROOT, input: msg });
    console.log(`[${args.taskId}] committed.`);
  }

  // Delimited so a parser can extract it reliably even when critique text
  // (TypeScript error messages) contains literal { } that would confuse a
  // naive "find the last brace" scan.
  console.log('===JSON_SUMMARY_START===');
  console.log(
    JSON.stringify(
      {
        taskId: args.taskId,
        runDir,
        checkpointCount,
        stoppedEarly,
        lastScore: lastRecord?.score ?? null,
        lastCritique: lastRecord?.critique ?? null,
      },
      null,
      2
    )
  );
  console.log('===JSON_SUMMARY_END===');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
