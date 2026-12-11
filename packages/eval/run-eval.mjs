#!/usr/bin/env node
/**
 * Sextant CLI Prompt Evaluation Runner
 * Usage:
 *   npm run eval -- --dry-run
 *   npm run eval -- --playbook collaborate --rounds 2 --case personal_career_choice
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUILTIN_PLAYBOOKS,
  SextantOrchestrator,
  createAutoAgentForProvider,
  createInitialProviders,
  serializePlaybookYaml
} from '@sextant/core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const datasetPath = path.join(__dirname, 'dataset.json');
const reportsDir = path.join(__dirname, 'reports');

function parseArgs(argv) {
  const args = { dryRun: false, playbook: null, rounds: 2, caseId: null, exportYamls: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--dry-run') args.dryRun = true;
    else if (a === '--export-playbooks') args.exportYamls = true;
    else if (a === '--playbook') args.playbook = argv[++i];
    else if (a === '--rounds') args.rounds = Number(argv[++i]) || 2;
    else if (a === '--case') args.caseId = argv[++i];
  }
  return args;
}

// Load optional .env in packages/eval/.env
function loadLocalEnv() {
  const envFile = path.join(__dirname, '.env');
  if (!fs.existsSync(envFile)) return;
  const lines = fs.readFileSync(envFile, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}

function checkPersonalLeakage(text) {
  return /结合你(目前|现在|个人)|针对你个人的情况|建议你立刻|你下一步可以/i.test(text || '');
}

async function main() {
  loadLocalEnv();
  const args = parseArgs(process.argv.slice(2));

  if (args.exportYamls) {
    const outDir = path.resolve(__dirname, '../playbooks');
    fs.mkdirSync(outDir, { recursive: true });
    for (const pb of BUILTIN_PLAYBOOKS) {
      fs.writeFileSync(path.join(outDir, `${pb.id}.yaml`), serializePlaybookYaml(pb), 'utf8');
    }
    console.log(`[Sextant Eval] Exported ${BUILTIN_PLAYBOOKS.length} official playbooks to packages/playbooks/`);
    return;
  }

  const dataset = JSON.parse(fs.readFileSync(datasetPath, 'utf8'));
  const selectedCases = dataset.filter((c) => {
    if (args.caseId && c.id !== args.caseId) return false;
    if (args.playbook && c.playbookId !== args.playbook) return false;
    return true;
  });

  if (selectedCases.length === 0) {
    console.error('No matching evaluation cases found.');
    process.exit(1);
  }

  // Build configured providers from env vars
  const providers = createInitialProviders().map((p) => {
    if (p.presetId === 'openai') {
      return {
        ...p,
        apiKey: process.env.OPENAI_API_KEY || '',
        baseUrl: process.env.OPENAI_BASE_URL || p.baseUrl,
        defaultModel: process.env.OPENAI_MODEL || p.defaultModel
      };
    }
    if (p.presetId === 'gemini') {
      return {
        ...p,
        apiKey: process.env.GEMINI_API_KEY || '',
        defaultModel: process.env.GEMINI_MODEL || p.defaultModel
      };
    }
    if (p.presetId === 'zhipu') {
      return {
        ...p,
        apiKey: process.env.ZHIPU_API_KEY || '',
        defaultModel: process.env.ZHIPU_MODEL || p.defaultModel
      };
    }
    if (p.presetId === 'deepseek') {
      return {
        ...p,
        apiKey: process.env.DEEPSEEK_API_KEY || '',
        defaultModel: process.env.DEEPSEEK_MODEL || p.defaultModel
      };
    }
    return p;
  });

  const activeProviders = args.dryRun
    ? providers.slice(0, 3).map((p) => ({ ...p, apiKey: 'dry-run-key' }))
    : providers.filter((p) => p.apiKey.trim().length > 0);

  if (activeProviders.length < 2) {
    console.log('[Sextant Eval] Need at least 2 API keys configured in packages/eval/.env (or pass --dry-run).');
    console.log('Example: cp packages/eval/.env.example packages/eval/.env');
    process.exit(1);
  }

  const providersById = Object.fromEntries(activeProviders.map((p) => [p.id, p]));
  const agents = activeProviders.map((p, idx) => createAutoAgentForProvider(p, idx));
  const judge = agents.find((a) => a.providerId === 'provider_zhipu') || agents[agents.length - 1];
  const participants = agents.filter((a) => a.id !== judge.id).length >= 2
    ? agents.filter((a) => a.id !== judge.id)
    : agents.slice(0, 2);

  const mockInvoker = async ({ model }) => ({
    reasoning: '',
    content: `[DRY-RUN] Concise structured analysis from ${model}.\n<!-- GAPS -->\n- Verify latest metrics\n<!-- /GAPS -->`,
    citations: [{ title: 'Dry-Run Source', url: 'https://example.com', source: 'native' }],
    usage: { inputTokens: 400, outputTokens: 180, estimatedCostUsd: 0 },
    latencyMs: 30
  });

  const orchestrator = new SextantOrchestrator(args.dryRun ? mockInvoker : undefined);
  const results = [];

  for (const item of selectedCases) {
    const playbook =
      BUILTIN_PLAYBOOKS.find((p) => p.id === (args.playbook || item.playbookId)) || BUILTIN_PLAYBOOKS[0];

    console.log(`\n▶ Running case [${item.id}] with playbook=${playbook.id}, rounds=${args.rounds}...`);
    const out = await orchestrator.runSession({
      question: item.question,
      playbook,
      totalRounds: args.rounds,
      participants,
      judge,
      providersById,
      searchConfig: { mode: 'native_only', fallbackEngine: 'none', tavilyApiKey: '', maxResults: 4 },
      webSearchEnabled: true
    });

    const allTurns = out.rounds.flatMap((r) => Object.values(r.turns));
    const maxTurnChars = Math.max(0, ...allTurns.map((t) => t.content.length));
    const totalCitations = allTurns.reduce((s, t) => s + (t.citations?.length || 0), 0);
    const leakedPersonal = item.expectNoPersonalLeakage
      ? allTurns.some((t) => checkPersonalLeakage(t.content)) || checkPersonalLeakage(out.verdict?.content || '')
      : false;

    const passLength = maxTurnChars <= (item.maxCharsPerTurn || 3000);
    const passBoundary = !leakedPersonal;

    results.push({
      id: item.id,
      playbook: playbook.id,
      maxTurnChars,
      passLength,
      passBoundary,
      totalCitations,
      latencySec: (out.totalLatencyMs / 1000).toFixed(1),
      costUsd: out.totalUsage.estimatedCostUsd.toFixed(4)
    });

    console.log(
      `  ✓ maxChars=${maxTurnChars} (${passLength ? 'PASS' : 'OVER'}) | boundary=${passBoundary ? 'PASS' : 'LEAK'} | citations=${totalCitations} | ${ (out.totalLatencyMs / 1000).toFixed(1) }s | $${out.totalUsage.estimatedCostUsd.toFixed(4)}`
    );
  }

  fs.mkdirSync(reportsDir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const mdLines = [
    `# Sextant Prompt Evaluation Report (${stamp})`,
    '',
    '| Case | Playbook | Max Turn Chars | Length <=3000 | Boundary Check | Citations | Latency | Est. Cost |',
    '| :--- | :--- | ---: | :---: | :---: | ---: | ---: | ---: |',
    ...results.map(
      (r) =>
        `| ${r.id} | ${r.playbook} | ${r.maxTurnChars} | ${r.passLength ? 'PASS' : 'FAIL'} | ${r.passBoundary ? 'PASS' : 'FAIL'} | ${r.totalCitations} | ${r.latencySec}s | $${r.costUsd} |`
    )
  ];

  const reportFile = path.join(reportsDir, `eval-${stamp}.md`);
  fs.writeFileSync(reportFile, mdLines.join('\n'), 'utf8');
  console.log(`\nReport saved to: ${reportFile}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
