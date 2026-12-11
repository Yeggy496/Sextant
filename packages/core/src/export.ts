import type { AgentMember, SessionRecord } from './types.js';

export function buildSessionMarkdown(
  session: SessionRecord,
  agentsById: Record<string, AgentMember>,
  lang: 'zh-CN' | 'en-US' = 'zh-CN'
): string {
  const isEn = lang === 'en-US';
  const dateStr = new Date(session.createdAt).toLocaleString(isEn ? 'en-US' : 'zh-CN');
  const participantNames = session.participantIds
    .map((id) => agentsById[id]?.name || id)
    .join(', ');

  const lines: string[] = [
    `# Sextant ${isEn ? 'Deliberation Report' : '多 AI 协同决策报告'}`,
    '',
    `- **${isEn ? 'Time' : '时间'}**: ${dateStr}`,
    `- **${isEn ? 'Playbook' : '剧本'}**: ${session.playbookName} (${session.totalRounds} ${isEn ? 'rounds' : '轮'})`,
    `- **${isEn ? 'Advisors' : '参与参谋'}**: ${participantNames}`,
    `- **${isEn ? 'Tokens & Est. Cost' : '总计消耗'}**: ${session.totalUsage.inputTokens.toLocaleString()} in / ${session.totalUsage.outputTokens.toLocaleString()} out · $${session.totalUsage.estimatedCostUsd.toFixed(4)} · ${(session.totalLatencyMs / 1000).toFixed(1)}s`,
    '',
    `## ${isEn ? 'Question' : '原始问题'}`,
    '',
    session.question,
    ''
  ];

  if (session.verdict) {
    const reveal = session.verdict.anonymize
      ? Object.entries(session.verdict.assignment)
          .map(([letter, id]) => `${letter} = ${agentsById[id]?.name || id}`)
          .join(' · ')
      : isEn
        ? 'Non-anonymous'
        : '非匿名';

    lines.push(
      '---',
      '',
      `# ${isEn ? 'Final Synthesis' : '终局总判'} (${session.verdict.judgeName} · ${session.verdict.model})`,
      `> ${isEn ? 'Blind Reveal' : '匿名揭晓'}: ${reveal}`,
      '',
      session.verdict.content || (isEn ? '(No verdict output)' : '（暂无总判输出）'),
      ''
    );
  }

  lines.push('---', '', `# ${isEn ? 'Round-by-Round Transcript' : '完整多轮实录'}`);

  for (const r of session.rounds) {
    lines.push('', `## ${r.label}`);
    for (const turn of Object.values(r.turns)) {
      lines.push(
        '',
        `### ${turn.agentName} (${turn.model} · ${(turn.latencyMs / 1000).toFixed(1)}s)`,
        '',
        turn.content || `*(Error: ${turn.error || 'empty'})*`
      );
      if (turn.citations && turn.citations.length > 0) {
        lines.push('', `**${isEn ? 'Sources' : '参考来源'}:**`);
        turn.citations.forEach((c, idx) => {
          lines.push(`${idx + 1}. [${c.title}](${c.url})`);
        });
      }
    }
  }

  if (session.followUps && session.followUps.length > 0) {
    lines.push('', '---', '', `# ${isEn ? 'Follow-up Rounds' : '后续追问记录'}`);
    session.followUps.forEach((fu, i) => {
      lines.push('', `## ${isEn ? 'Follow-up' : '追问'} #${i + 1}: ${fu.question}`);
      if (fu.verdict?.content) {
        lines.push('', `### ${isEn ? 'Updated Verdict' : '更新后总判'}`, '', fu.verdict.content);
      }
    });
  }

  return lines.join('\n');
}
