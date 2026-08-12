// Asset-generation loop: Qwen3 Coder (local) writes/edits a Phaser Graphics
// drawing function, a headless Playwright render captures it, and Gemma
// (local, vision) critiques the screenshot against a rubric. Runs in bounded
// "phases" - each invocation does up to --sub-iterations rounds or stops
// early once Gemma's score clears --threshold, then exits so a human/Claude
// checkpoint can review before resuming with --resume + --feedback.
import { chromium } from 'playwright';
import { writeFile, readFile, mkdir, appendFile } from 'node:fs/promises';
import path from 'node:path';
import { ASSETS, STYLE_PREAMBLE, TILE_ADDENDUM } from './assets.mjs';

const LM_STUDIO_URL = 'http://localhost:1234/v1/chat/completions';
const CODER_MODEL = 'qwen/qwen3-coder-30b';
const VISION_MODEL = 'google/gemma-4-26b-a4b';
const HARNESS_URL = 'http://localhost:5173/asset-harness.html';
const DRAW_FILE = path.resolve('public/asset-loop-runtime/current-draw.js');
const RUNS_DIR = path.resolve('tools/asset-loop/runs');

const ALLOWED_API = `Only use these Phaser.GameObjects.Graphics methods (this is the full allowed subset - no other Phaser or DOM APIs, no imports):
fillStyle(color, alpha), lineStyle(width, color, alpha), fillRect, strokeRect, fillRoundedRect, strokeRoundedRect,
fillCircle, strokeCircle, fillEllipse, strokeEllipse, fillTriangle, strokeTriangle, lineBetween,
beginPath(), moveTo(x,y), lineTo(x,y), strokePath(), fillPoints(points, closeShape), closePath().`;

async function callLmStudio(model, messages, opts = {}) {
  const res = await fetch(LM_STUDIO_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, temperature: opts.temperature ?? 0.6, max_tokens: opts.maxTokens ?? 1500 }),
  });
  if (!res.ok) throw new Error(`LM Studio ${model} HTTP ${res.status}: ${await res.text()}`);
  const json = await res.json();
  const msg = json.choices[0].message;
  return { content: msg.content ?? '', reasoning: msg.reasoning_content ?? '', finishReason: json.choices[0].finish_reason };
}

function extractCode(text) {
  const match = text.match(/```(?:js|javascript)?\s*([\s\S]*?)```/);
  const code = (match ? match[1] : text).trim();
  if (!code.includes('export function draw')) {
    throw new Error(`Coder response did not contain "export function draw(...)":\n${text.slice(0, 500)}`);
  }
  return code;
}

function extractJson(text) {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error(`No JSON object found in vision response:\n${(text || '').slice(0, 500)}`);
  return JSON.parse(match[0]);
}

async function askCoder(brief, width, height, history, tileable) {
  const messages = [
    {
      role: 'system',
      content: `You write tiny pixel-art sprites as Phaser Graphics-drawing functions for a retro hospital simulation game. Canvas is ${width}x${height} px, will be displayed scaled up, so keep shapes simple and readable at that scale.\n\n${STYLE_PREAMBLE}\n\n${tileable ? TILE_ADDENDUM + '\n\n' : ''}${ALLOWED_API}\n\nRespond with ONLY one fenced javascript code block containing exactly one function: export function draw(gfx, w, h) { ... }. No prose, no explanation.`,
    },
    { role: 'user', content: `Asset brief: ${brief}` },
  ];
  for (const h of history) {
    messages.push({ role: 'assistant', content: '```javascript\n' + h.code + '\n```' });
    const label = h.role === 'director' ? 'LEAD ART DIRECTOR NOTE (prioritize this over ordinary critic notes)' : `Critic feedback (score ${h.score}/10)`;
    messages.push({ role: 'user', content: `${label}: ${h.critique}\nRevise the function to address this feedback while keeping what already worked.` });
  }
  const { content, reasoning } = await callLmStudio(CODER_MODEL, messages, { temperature: 0.5, maxTokens: 1500 });
  return extractCode(content || reasoning);
}

async function askCritic(brief, pngBase64, tileable) {
  const tilingNote = tileable
    ? `This image is a 3x3 grid of the SAME tile repeated edge-to-edge with no gaps - that is how it will actually appear in the game as a floor. Explicitly check for visible seams: any highlight/shadow band or border that creates a grid/halo pattern at the boundaries between the 9 copies is a hard failure and must score 4 or below regardless of how good a single tile looks in isolation. `
    : '';
  const messages = [
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: `You are art-directing pixel-art sprites for a retro management-sim hospital game (RollerCoaster Tycoon / early RTS era vibe). Asset brief: ${brief}\n${tilingNote}The checkerboard (if present) is the transparent background, ignore it. Score this render 1-10 on how well it matches the brief and reads clearly at tiny scale. Respond with ONLY a JSON object: {"score": <1-10 integer>, "critique": "<one or two concrete, actionable sentences>", "stop": <true if score >= 8, else false>}`,
        },
        { type: 'image_url', image_url: { url: `data:image/png;base64,${pngBase64}` } },
      ],
    },
  ];
  for (const maxTokens of [1800, 3500]) {
    const { content, reasoning, finishReason } = await callLmStudio(VISION_MODEL, messages, { temperature: 0.4, maxTokens });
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
  console.log('[critic] gave up parsing a verdict after retries - recording a soft failure for this step');
  return { score: 0, critique: 'Critic failed to return a parseable verdict after retries (likely ran out of reasoning budget) - not a quality judgment, just retry this step.', stop: false };
}

async function renderAndScore(page, brief, width, height, scale, repeat, tileable, code, runDir, iterationLabel) {
  await writeFile(DRAW_FILE, code, 'utf8');
  await page.goto(`${HARNESS_URL}?w=${width}&h=${height}&scale=${scale}&repeat=${repeat}&t=${Date.now()}`, { waitUntil: 'load' });
  await page.waitForFunction('window.__harnessReady === true', { timeout: 10000 });
  const harnessError = await page.evaluate('window.__harnessError ?? null');

  const shotPath = path.join(runDir, `${iterationLabel}.png`);
  await page.screenshot({ path: shotPath });
  const pngBase64 = (await page.locator('canvas').screenshot()).toString('base64');

  if (harnessError) {
    return { verdict: { score: 0, critique: `draw() threw an error: ${harnessError}. Fix the runtime error.`, stop: false }, shotPath, harnessError };
  }
  const verdict = await askCritic(brief, pngBase64, tileable);
  return { verdict, shotPath, harnessError: null };
}

async function runPhase({ assetKey, asset, runDir, history, subIterations, threshold }) {
  const logFile = path.join(runDir, 'log.jsonl');
  const repeat = asset.tileable ? asset.previewRepeat ?? 3 : 1;
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: asset.width * asset.scale * repeat + 40, height: asset.height * asset.scale * repeat + 40 },
  });
  let stoppedEarly = false;
  let lastRecord = null;

  try {
    for (let i = 1; i <= subIterations; i++) {
      const globalStep = history.filter((h) => h.role !== 'director').length + 1;
      try {
        console.log(`[${assetKey}] step ${globalStep}: asking coder...`);
        const code = await askCoder(asset.brief, asset.width, asset.height, history, asset.tileable);

        console.log(`[${assetKey}] step ${globalStep}: rendering + asking critic...`);
        const { verdict, shotPath, harnessError } = await renderAndScore(
          page,
          asset.brief,
          asset.width,
          asset.height,
          asset.scale,
          repeat,
          asset.tileable,
          code,
          runDir,
          `step-${globalStep}`
        );

        const record = { step: globalStep, code, score: verdict.score, critique: verdict.critique, screenshot: shotPath, harnessError };
        await appendFile(logFile, JSON.stringify(record) + '\n', 'utf8');
        console.log(`[${assetKey}] step ${globalStep}: score ${verdict.score}/10 - ${verdict.critique}`);

        history.push({ role: 'critic', code, score: verdict.score, critique: verdict.critique });
        lastRecord = record;

        if (!harnessError && verdict.score >= threshold) {
          stoppedEarly = true;
          break;
        }
      } catch (err) {
        console.log(`[${assetKey}] step ${globalStep}: soft failure, skipping - ${err.message.split('\n')[0]}`);
        await appendFile(logFile, JSON.stringify({ step: globalStep, error: err.message }) + '\n', 'utf8');
      }
    }
  } finally {
    await browser.close();
  }
  return { history, lastRecord, stoppedEarly };
}

function parseArgs(argv) {
  const args = { subIterations: 5, threshold: 8 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--resume') args.resume = argv[++i];
    else if (a === '--feedback') args.feedback = argv[++i];
    else if (a === '--sub-iterations') args.subIterations = Number(argv[++i]);
    else if (a === '--threshold') args.threshold = Number(argv[++i]);
    else if (!args.assetKey) args.assetKey = a;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.assetKey || !ASSETS[args.assetKey]) {
    console.error(`Usage: node orchestrator.mjs <assetKey> [--resume <runDir>] [--feedback "text"] [--sub-iterations N] [--threshold N]`);
    console.error(`Known assets: ${Object.keys(ASSETS).join(', ')}`);
    process.exit(1);
  }
  const asset = ASSETS[args.assetKey];

  let runDir, history, checkpointCount;
  if (args.resume) {
    runDir = args.resume;
    const state = JSON.parse(await readFile(path.join(runDir, 'state.json'), 'utf8'));
    history = state.history;
    checkpointCount = state.checkpointCount;
    if (args.feedback) {
      history.push({ role: 'director', critique: args.feedback });
    }
  } else {
    runDir = path.join(RUNS_DIR, `${args.assetKey}-${Date.now()}`);
    await mkdir(runDir, { recursive: true });
    history = [];
    checkpointCount = 0;
  }

  console.log(`[${args.assetKey}] run dir: ${runDir} (checkpoint ${checkpointCount + 1})`);
  const { history: newHistory, lastRecord, stoppedEarly } = await runPhase({
    assetKey: args.assetKey,
    asset,
    runDir,
    history,
    subIterations: args.subIterations,
    threshold: args.threshold,
  });
  checkpointCount += 1;

  await writeFile(path.join(runDir, 'state.json'), JSON.stringify({ history: newHistory, checkpointCount }, null, 2), 'utf8');
  if (!lastRecord) {
    console.error(`[${args.assetKey}] every step in this phase failed - see ${path.join(runDir, 'log.jsonl')}. Re-run with --resume ${runDir} to retry.`);
    process.exit(1);
  }
  await writeFile(path.join(runDir, 'final-code.js'), lastRecord.code, 'utf8');

  console.log(
    JSON.stringify(
      {
        assetKey: args.assetKey,
        runDir,
        checkpointCount,
        stoppedEarly,
        lastScore: lastRecord.score,
        lastCritique: lastRecord.critique,
        lastScreenshot: lastRecord.screenshot,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
