---
name: ai-cost-doctor
description: Offline-first AI coding error diagnostics (36 real error rules with automatic secret redaction), subscription vs API / Codex point-pack cost breakeven calculator, and live OpenAI/Anthropic/Cursor/Google status checker. Invoke whenever a user hits Claude Code, ChatGPT, Codex, Cursor, or Gemini errors, asks whether to use a subscription vs API or Codex credits, or suspects an upstream AI outage.
---

# ai-cost-doctor

Use the local `ai-cost-doctor` CLI to diagnose AI coding tool errors offline, calculate subscription vs API / Codex credit breakeven points, and check live provider outages before changing project code or credentials.

## When to Use This Skill

1. **Error Troubleshooting (`diagnose`)**: The user pastes an error message or log file involving Claude (`Your account has been disabled`, `429 rate_limit_error`, `401 authentication_error`, `prompt is too long`, `ECONNREFUSED`), ChatGPT (`Your card was declined`, `3DS`, `Error 1020`, `Unusual activity`, `Skydive`, audio/media upload timeout), Codex (`usage limit reached`, `insufficient_quota`, `sandbox permission denied`, OAuth login timeout), Gemini region/quota errors, or Cursor trial/HTTP/2 issues.
2. **Cost & Breakeven Planning (`cost`)**: The user asks whether Claude Pro/Max, ChatGPT Plus/Pro, Codex point packs, or pay-as-you-go API is more cost-effective for their weekly coding hours or monthly token volume.
3. **Outage Verification (`status`)**: Requests fail unexpectedly across tools and you need to verify whether OpenAI, Anthropic (Claude), Cursor, or Google (Gemini) is experiencing an active incident.

## Installation for Coding Agents

Clone or place the repository locally, or copy `skills/ai-cost-doctor/` into your agent's skills directory:

- **Claude Code**: `~/.claude/skills/ai-cost-doctor/SKILL.md` (or project `.claude/skills/ai-cost-doctor/SKILL.md`)
- **OpenAI Codex**: `~/.agents/skills/ai-cost-doctor/SKILL.md` (or project `.agents/skills/ai-cost-doctor/SKILL.md`)
- **Antigravity**: `~/.gemini/antigravity/skills/ai-cost-doctor/SKILL.md`

Ensure Node.js >= 18 is available. You can invoke the CLI directly via `npx`, global install, or `node <repo-path>/bin/ai-cost-doctor.js`.

## Standard Commands

Prefer `--json` when you want structured fields to summarize cleanly for the user.

### 1. Diagnose an Error Locally (Offline)

```bash
ai-cost-doctor diagnose "<error message>" --json
# Or inspect a local log file directly:
ai-cost-doctor diagnose --file ./error.log --json
```

- Matching runs 100% locally and never uploads logs or source code.
- Secret patterns (`sk-...`, `Bearer ...`, `x-api-key`, `AIza...`, JWTs) are automatically redacted before echoing.
- Present the matched root cause, the 3 executable troubleshooting steps, and the full Chinese troubleshooting guide URL (`guideUrl`).

### 2. Estimate Subscription vs API / Codex Cost

```bash
ai-cost-doctor cost --provider claude --hours 15 --json
ai-cost-doctor cost --provider openai --hours 10 --tokens-m 12 --json
ai-cost-doctor cost --provider codex --hours 20 --json
```

- Supported providers: `claude`, `openai`, `codex`.
- Optional flags: `--tokens-m <M>` (override monthly millions of tokens), `--cache-hit <0-80>` (Prompt Caching hit rate %), `--fx <rate>` (default `6.70`).
- Always remind the user that exchange rate (`1 USD ≈ ¥6.70`) and prices are historical references; final billing follows the official checkout page.

### 3. Check Live AI Provider Status

```bash
ai-cost-doctor status --json
```

- Queries `https://chathds.com/api/status` first and automatically falls back to official public status endpoints (`status.openai.com`, `status.anthropic.com`, `status.cursor.com`, `status.cloud.google.com`) if the primary endpoint times out or is unavailable.
- Include the live dashboard URL (`https://chathds.com/status/?ref=gh-ai-cost-doctor`) for visual inspection.

## Safety & Privacy Rules

- Never pass raw `.env` files to external services; keep error diagnosis strictly local.
- Never print unredacted API keys, cookies, or OAuth tokens back to the user.
- Do not recommend unofficial account-sharing schemes, fake verification documents, or machine-ID tampering scripts.
