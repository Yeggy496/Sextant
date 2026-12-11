# Sextant（六分仪）

**本地优先、纯 API（BYOK）的开源多 AI 协同与决策桌面平台。**

[English](./README.md) | 简体中文

航海中，六分仪通过同时观测多个天体交叉定位真实航向；**Sextant** 让你自由组建 **2 到 N 位 AI 参谋团队**，通过可定制的轮数与提示词剧本进行合作调研、交叉查证或对抗推演，最后由独立总判匿名收口——帮你消除单一模型盲区、杜绝瞎编幻觉、在重要决策上少走弯路。

---

## 核心亮点

- **无限扩展的动态 AI 参谋名册**：不再局限于固定 2 个模型。在「API 供应商池」配好密钥（内置 OpenAI、Google Gemini、智谱免费 `glm-4.7-flash`、DeepSeek、Claude、OpenRouter、本地 Ollama 或任意兼容接口），自动生成默认上桌 AI，同时支持无限新增自定义人设、专长、温度和联网参数的参谋，每场自由勾选 **2~N 位上桌 + 可选 1 位总判**。
- **自定义 1~10 轮 & 双编排拓扑**：支持 **全员并行广播（默认，快且首轮盲答防锚定）** 与 **圆桌依次接力** 两种模式；人数多或单轮超长时自动提炼摘要互喂，防止 Token 爆炸。
- **内置 4 套实战剧本 & 可视化剧本工坊**：
  - **军师合作（`collaborate`）**：你是丞相，多位 AI 军师大量搜集实证、严禁捏造（不确定的明标「待核实」），通过 `<!-- GAPS -->` 结构化交接情报缺口接力核查，合力助你少走弯路；
  - **综合决策（`decision`）**：独立盲答 → 理性同行互评（严禁立稻草人）→ 匿名拍板；
  - **严格找茬（`critique`）**：面向方案/代码/合同的深度审计，兼顾补漏与误报排除；
  - **红蓝对抗（`adversarial`）**：自动分组红蓝双派做极限压力测试，明确 Go / No-Go 边界条件。
- **双轨联网实证**：OpenAI / Gemini / 智谱优先走厂商原生联网并渲染可点击引用来源；DeepSeek / Claude / Ollama 可选配免 Key DuckDuckGo 或 Tavily 兜底检索。
- **全纯 JS 多模态与文档解析**：支持 `Ctrl+V` 贴图、拖拽图片与 **PDF / Word (`.docx`) / Excel (`.xlsx`) / CSV / Markdown / 代码**，Windows 上零 C++ 编译依赖。
- **本地优先 & 透明计费**：所有 API Key 经由操作系统原生钥匙串（`safeStorage`）加密存本地，零中转服务器；实时展示各模型耗时、Token 与估算费用。
- **配套 CLI 提示词批量评测台**：`npm run eval` 一键跑黄金评测集，量化对比字数合规、边界隔离、引用数、耗时与成本。

---

## 快速开始

### 环境要求
- Node.js `>= 20`（自带 `npm`）

### 本地启动桌面版

```bash
git clone https://github.com/Yeggy496/Sextant.git
cd Sextant
npm install
npm run dev
```

或编译后直接以桌面模式启动：

```bash
npm run build
npm run start --workspace=@sextant/desktop
```

### 运行测试与提示词评测

```bash
# 类型检查与核心引擎单元测试
npm run typecheck
npm test

# 免 Key 演练 CLI 评测流程
npm run eval -- --dry-run

# 使用真实 API 评测（先复制 packages/eval/.env.example 为 .env 并填入 Key）
npm run eval -- --playbook collaborate --rounds 2
```

---

## 开源协议

基于 [MIT License](./LICENSE) 开源。
