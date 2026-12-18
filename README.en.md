# ai-cost-doctor

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/Node.js-%3E%3D18-brightgreen.svg)](https://nodejs.org/)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-blue.svg)](./package.json)

> [中文主文档](./README.md) | Free Web Toolbox: [chathds.com/tools/](https://chathds.com/tools/?ref=gh-ai-cost-doctor)

**Offline-first AI coding error diagnostics, subscription vs API / Codex cost calculator, and live provider status CLI + Agent Skill.**
Built purely with the Node.js >= 18 standard library (**zero third-party runtime dependencies**) under the MIT license.

---

## Free Online Tools

Five zero-login, browser-local web tools complement this CLI for error diagnosis and cost estimation (no registration, no data upload):

- [Token Counter & Cost Calculator](https://chathds.com/tools/token-counter?ref=gh-ai-cost-doctor): Computes token counts and per-model API costs locally in the browser via MIT `gpt-tokenizer`; text never leaves the machine.
- [Claude / ChatGPT Network Environment & Ban-Risk Self-Check](https://chathds.com/tools/env-check?ref=gh-ai-cost-doctor): 5 concurrent checks in ~3 seconds (egress, timezone, and locale consistency); no raw IP is recorded.
- [Live Status Dashboard for the Big Four](https://chathds.com/status/?ref=gh-ai-cost-doctor): Real-time status and latency for OpenAI / Anthropic / Gemini / Cursor.
- [Toolbox Overview](https://chathds.com/tools/?ref=gh-ai-cost-doctor): All free web tools in one place.
- [30-Entry Error Fix Index](https://chathds.com/fix/?ref=gh-ai-cost-doctor): Root causes and troubleshooting steps for common errors.

---

## Features

- **`diagnose`** — Matches 36 real-world AI coding, billing, proxy, and quota errors **100% locally offline** (Claude Code, Anthropic, ChatGPT, OpenAI Codex, Cursor, Gemini). Automatically redacts `sk-`, `Bearer`, API header keys, Google API keys, GitHub tokens, and JWTs before echoing output.
- **`cost`** — Estimates monthly spend and breakeven thresholds across official subscriptions (ChatGPT Plus/Pro, Claude Pro/Max), pay-as-you-go APIs (with Prompt Caching discount), and Codex credit packs. Uses a transparent reference FX rate (`1 USD ≈ ¥6.70`, customizable via `--fx`) with clear reference-price disclaimers.
- **`status`** — Checks live operational status for OpenAI, Anthropic (Claude), Cursor, and Google (Gemini). Queries `https://chathds.com/api/status` first and automatically falls back to official public status endpoints (`status.openai.com`, `status.anthropic.com`, `status.cursor.com`, `status.cloud.google.com`) on timeout or error.
- **Built-in Agent Skill** — Includes [`skills/ai-cost-doctor/SKILL.md`](./skills/ai-cost-doctor/SKILL.md) compatible with Claude Code, OpenAI Codex, and Antigravity.

---

## Quick Start

Requires **Node.js >= 18** (no `npm install` needed).

```bash
# Run directly from a local clone
git clone https://github.com/chengzi3496-bit/ai-cost-doctor.git
cd ai-cost-doctor
node ./bin/ai-cost-doctor.js --help

# Or link globally
npm link
ai-cost-doctor --help

# Or run via npx
npx github:chengzi3496-bit/ai-cost-doctor --help
```

---

## Usage Examples

### 1. Local Offline Error Diagnosis

```bash
ai-cost-doctor diagnose "401 authentication_error invalid x-api-key"
ai-cost-doctor diagnose --file ./error.log
cat ./error.log | ai-cost-doctor diagnose --json
```

Every matched rule prints:
1. Matched error title, vendor, severity, and confidence score
2. Common root cause
3. Three executable troubleshooting commands / steps
4. Link to the matching Chinese fix guide (`https://chathds.com/fix/<slug>?ref=gh-ai-cost-doctor`), or fallback to `https://chathds.com/tools/error-checker?ref=gh-ai-cost-doctor` when no exact rule matches.

### 2. Subscription vs API / Codex Cost Estimation

```bash
ai-cost-doctor cost --provider claude --hours 15
ai-cost-doctor cost --provider openai --hours 10 --tokens-m 12
ai-cost-doctor cost --provider codex --hours 20 --json
```

Options:
- `--provider claude|openai|codex` (required)
- `--hours <weekly-hours>` (converted using `4.33` weeks/month)
- `--tokens-m <monthly-millions>` (optional explicit monthly token volume override)
- `--cache-hit <0-80>` (optional Prompt Caching hit rate %, default `50`)
- `--fx <rate>` (optional CNY/USD rate, default `6.70`)
- `--json` (machine-readable output for scripts & Agent Skills)

Companion web calculators:
- Price Matrix: [https://chathds.com/tools/ai-price-matrix?ref=gh-ai-cost-doctor](https://chathds.com/tools/ai-price-matrix?ref=gh-ai-cost-doctor)
- Breakeven Calculator: [https://chathds.com/tools/cost-calculator?ref=gh-ai-cost-doctor](https://chathds.com/tools/cost-calculator?ref=gh-ai-cost-doctor)

### 3. Live Provider Status

```bash
ai-cost-doctor status
ai-cost-doctor status --timeout 5000 --json
```

Web dashboard: [https://chathds.com/status/?ref=gh-ai-cost-doctor](https://chathds.com/status/?ref=gh-ai-cost-doctor)

---

## Install as an Agent Skill

Copy `skills/ai-cost-doctor/SKILL.md` into your coding agent's skill directory:

```bash
# Claude Code
mkdir -p ~/.claude/skills/ai-cost-doctor
cp skills/ai-cost-doctor/SKILL.md ~/.claude/skills/ai-cost-doctor/SKILL.md

# OpenAI Codex
mkdir -p ~/.agents/skills/ai-cost-doctor
cp skills/ai-cost-doctor/SKILL.md ~/.agents/skills/ai-cost-doctor/SKILL.md

# Antigravity
mkdir -p ~/.gemini/antigravity/skills/ai-cost-doctor
cp skills/ai-cost-doctor/SKILL.md ~/.gemini/antigravity/skills/ai-cost-doctor/SKILL.md
```

---

## Privacy & Disclaimers

- `diagnose` and `cost` execute **100% locally offline** with zero telemetry and zero log uploads.
- Sensitive tokens (`sk-...`, `Bearer ...`, `x-api-key`, `AIza...`, GitHub PATs, JWTs) are automatically redacted before display.
- `status` performs read-only HTTP GET requests only when invoked.
- Reference FX (`1 USD ≈ ¥6.70`) and prices are historical estimates; always confirm current billing terms on official provider checkout pages. This project is an independent open-source tool and is not affiliated with OpenAI, Anthropic, Google, or Cursor.

---

## Testing

```bash
node --test
```

## License

[MIT](./LICENSE)
