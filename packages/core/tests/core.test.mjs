import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_PLAYBOOKS,
  SextantOrchestrator,
  buildSessionMarkdown,
  createAutoAgentForProvider,
  createInitialProviders,
  estimateCostUsd,
  extractGapsFromText,
  parsePlaybookYaml,
  serializePlaybookYaml
} from '../dist/index.js';

test('estimateCostUsd treats free models as $0 and paid models positively', () => {
  assert.equal(estimateCostUsd('glm-4.7-flash', 10000, 5000, 'zhipu'), 0);
  assert.equal(estimateCostUsd('qwen2.5:14b', 10000, 5000, 'ollama'), 0);
  assert.ok(estimateCostUsd('gpt-4o-mini', 10000, 5000, 'openai') > 0);
});

test('extractGapsFromText extracts structured gaps cleanly', () => {
  const sample = `结论文本。\n<!-- GAPS -->\n- 核实 2026 年最新政策\n- 对比两套方案隐性成本\n<!-- /GAPS -->`;
  const gaps = extractGapsFromText(sample);
  assert.deepEqual(gaps, ['核实 2026 年最新政策', '对比两套方案隐性成本']);
});

test('YAML playbook serialization roundtrips cleanly', () => {
  const collab = BUILTIN_PLAYBOOKS.find((p) => p.id === 'collaborate');
  assert.ok(collab);
  const yamlStr = serializePlaybookYaml(collab);
  const parsed = parsePlaybookYaml(yamlStr);
  assert.equal(parsed.name, collab.name);
  assert.equal(parsed.topology, collab.topology);
  assert.equal(parsed.prompts.systemBase, collab.prompts.systemBase);
});

test('SextantOrchestrator runs 3-agent parallel broadcast + judge with gaps handoff', async () => {
  const providers = createInitialProviders().map((p) => ({ ...p, apiKey: 'mock-key' }));
  const providersById = Object.fromEntries(providers.map((p) => [p.id, p]));
  const agents = providers.map((p, i) => createAutoAgentForProvider(p, i));
  const participants = agents.slice(0, 3); // 3 advisors!
  const judge = agents[2]; // Zhipu GLM-4.7-Flash

  let callCount = 0;
  const seenPeerPrompts = [];

  const mockInvoker = async ({ model, messages }) => {
    callCount += 1;
    const lastUser = messages[messages.length - 1];
    const userText = typeof lastUser.content === 'string' ? lastUser.content : '';
    if (userText.includes('同僚标记的重点待查情报缺口')) {
      seenPeerPrompts.push(userText);
    }
    return {
      reasoning: `thinking from ${model}`,
      content: `Reply #${callCount} from ${model}\n<!-- GAPS -->\n- 核查数据 ${callCount}\n<!-- /GAPS -->`,
      citations: [{ title: 'Official Doc', url: `https://example.com/${callCount}`, source: 'native' }],
      usage: { inputTokens: 120, outputTokens: 80, estimatedCostUsd: 0.0001 },
      latencyMs: 50
    };
  };

  const orchestrator = new SextantOrchestrator(mockInvoker);
  const collab = BUILTIN_PLAYBOOKS.find((p) => p.id === 'collaborate');

  const res = await orchestrator.runSession({
    question: '我应该如何规划下个季度的学习与项目时间？',
    playbook: collab,
    totalRounds: 2,
    participants,
    judge,
    providersById,
    searchConfig: { mode: 'native_only', fallbackEngine: 'none', tavilyApiKey: '', maxResults: 4 },
    webSearchEnabled: true
  });

  // 3 agents x 2 rounds + 1 judge = 7 calls
  assert.equal(callCount, 7);
  assert.equal(res.rounds.length, 2);
  assert.equal(Object.keys(res.rounds[0].turns).length, 3);
  assert.equal(seenPeerPrompts.length, 3);
  assert.ok(res.verdict && res.verdict.status === 'done');
  assert.equal(Object.keys(res.verdict.assignment).length, 3);

  const md = buildSessionMarkdown(
    {
      id: 'sess_1',
      title: 'Test',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      playbookId: collab.id,
      playbookName: collab.name,
      topology: collab.topology,
      totalRounds: 2,
      participantIds: participants.map((a) => a.id),
      judgeAgentId: judge.id,
      webSearchEnabled: true,
      question: '测试问题',
      attachments: [],
      rounds: res.rounds,
      verdict: res.verdict,
      followUps: [],
      totalUsage: res.totalUsage,
      totalLatencyMs: res.totalLatencyMs
    },
    Object.fromEntries(agents.map((a) => [a.id, a])),
    'zh-CN'
  );
  assert.ok(md.includes('# Sextant 多 AI 协同决策报告'));
  assert.ok(md.includes('https://example.com/1'));
});

test('SextantOrchestrator supports sequential roundtable topology and 4-agent auto-compression', async () => {
  const providers = createInitialProviders().map((p) => ({ ...p, apiKey: 'mock-key' }));
  const providersById = Object.fromEntries(providers.map((p) => [p.id, p]));
  const agents = providers.map((p, i) => createAutoAgentForProvider(p, i)); // 4 advisors!

  const orderLog = [];
  const mockInvoker = async ({ model, messages }) => {
    const sys = typeof messages[0]?.content === 'string' ? messages[0].content : '';
    if (sys.includes('会议纪要压缩器')) {
      return {
        reasoning: '',
        content: '这是压缩后的四位参谋第 1 轮核心摘要。',
        citations: [],
        usage: { inputTokens: 300, outputTokens: 100, estimatedCostUsd: 0 },
        latencyMs: 20
      };
    }
    orderLog.push(model);
    return {
      reasoning: '',
      content: `Sequential turn by ${model}`,
      citations: [],
      usage: { inputTokens: 100, outputTokens: 50, estimatedCostUsd: 0 },
      latencyMs: 15
    };
  };

  const seqPlaybook = {
    ...BUILTIN_PLAYBOOKS[1],
    topology: 'sequential_roundtable'
  };

  const orchestrator = new SextantOrchestrator(mockInvoker);
  const res = await orchestrator.runSession({
    question: '未来 5 年开源桌面端架构趋势是什么？',
    playbook: seqPlaybook,
    totalRounds: 2,
    participants: agents,
    judge: null,
    providersById,
    searchConfig: { mode: 'native_only', fallbackEngine: 'none', tavilyApiKey: '', maxResults: 4 },
    webSearchEnabled: false
  });

  assert.equal(res.rounds.length, 2);
  assert.equal(res.rounds[0].compressedSummary, '这是压缩后的四位参谋第 1 轮核心摘要。');
  assert.equal(orderLog.length, 8);
  assert.equal(res.verdict, undefined);
});
