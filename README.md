# Sextant

**A local-first, open-source multi-AI cooperative platform for Desktop.**

English | [简体中文](./README.zh-CN.md)

Just as a maritime sextant triangulates multiple celestial bodies to find your true heading, **Sextant** orchestrates **2 to N independent AI models** across customizable rounds of co-research, cross-examination, and impartial synthesis — helping you avoid single-model blind spots, hallucinations, and costly detours.

---

## Key Features

- **Unlimited Dynamic AI Roster (N-Agent)** — Not locked to two models. Configure API providers once (OpenAI, Google Gemini, Zhipu GLM-4.7-Flash free tier, DeepSeek, Anthropic Claude, OpenRouter, local Ollama, or any OpenAI-compatible endpoint) and add as many custom AI advisors/personas as you want. Pick any `2..N` advisors + an optional Chief Judge per session.
- **Customizable Rounds & Dual Topologies** — Run `1..10` rounds in either **Parallel Broadcast** (fast, unbiased blind Round 1) or **Sequential Roundtable** mode, with automatic cross-round summary compression when participant counts or lengths grow large.
- **Visual Playbook & Prompt Studio** — Ships with 4 battle-tested official playbooks (editable visually and shareable as YAML):
  - **Advisor Council (`collaborate`)** — Co-researchers gather real evidence, pass structured intelligence gaps (`<!-- GAPS -->`) across rounds, enforce strict anti-fabrication rules, and converge on clear advice.
  - **Rational Deliberation (`decision`)** — Independent blind drafts → steelman peer review (anti-strawman) → impartial verdict.
  - **Strict Audit (`critique`)** — Deep defect hunting for proposals, code, or contracts while filtering false positives.
  - **Red vs Blue (`adversarial`)** — Splits advisors into proponents and stress-testers to find exact Go/No-Go boundaries.
- **Dual-Track Grounded Web Search** — Uses native search grounding on OpenAI / Gemini / Zhipu (rendering clickable citations) plus optional fallback search (DuckDuckGo zero-key or Tavily) for DeepSeek, Claude, and Ollama.
- **Multimodal & Document Support** — Paste screenshots (`Ctrl+V`) or drag-and-drop images, PDF, Word (`.docx`), Excel (`.xlsx`), CSV, Markdown, and source code (100% pure-JS parsing, zero native C++ build dependencies).
- **Local-First & Private (BYOK)** — All API keys are encrypted locally using your OS keychain (`safeStorage`). Zero backend servers; real-time token, latency, and estimated USD cost tracking.
- **CLI Prompt Evaluation Suite** — Benchmark and iterate on playbooks systematically with `npm run eval`.

---

## Architecture (Monorepo)

```text
Sextant/
├── packages/
│   ├── core/          # Pure TypeScript N-agent engine, multi-protocol SSE adapters, dual-track search
│   ├── playbooks/     # Shareable official YAML playbooks
│   └── eval/          # CLI prompt evaluation harness & golden dataset
└── apps/
    └── desktop/       # Electron + Vite + React + TypeScript Desktop App (CN/EN bilingual)
```

> `packages/core` has zero Electron or DOM dependencies and includes a `ContextProvider` extension hook reserved for the upcoming **V2 Local Timeline Memory Engine**.

---

## Quick Start

### Prerequisites
- Node.js `>= 20` (`npm` included)

### Install & Run Desktop App

```bash
git clone https://github.com/Yeggy496/Sextant.git
cd Sextant
npm install
npm run dev
```

Or build and start production bundle locally:

```bash
npm run build
npm run start --workspace=@sextant/desktop
```

### Run Tests & CLI Prompt Eval

```bash
# Typecheck + core unit tests
npm run typecheck
npm test

# Dry-run CLI prompt evaluation (no API keys needed)
npm run eval -- --dry-run

# Live evaluation (copy packages/eval/.env.example to packages/eval/.env first)
npm run eval -- --playbook collaborate --rounds 2
```

---

## Roadmap

- [x] **v1.0**: Pure 3+ API BYOK Desktop app, unlimited N-AI roster, 1–10 rounds, dual topology, Playbook Studio (YAML), dual-track web search, multimodal attachments, CLI prompt eval, bilingual CN/EN UI.
- [ ] **v1.5**: Per-turn single-click retry, side-by-side playbook diff view, GitHub Releases automated installers (`.exe` / `.dmg`).
- [ ] **v2.0**: Local SQLite Timeline Memory Engine + mobile companion build.

## License

[MIT](./LICENSE)
