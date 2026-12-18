import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { redactSecrets } from '../src/redact.js';
import { diagnoseError, diagnoseFile, getErrorRules, FALLBACK_GUIDE_URL } from '../src/diagnose.js';
import { calculateCost } from '../src/cost.js';
import { checkStatus, STATUS_BOARD_URL } from '../src/status.js';
import { runCli } from '../src/cli.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const BIN_PATH = path.join(REPO_ROOT, 'bin', 'ai-cost-doctor.js');

const EXPECTED_CORE_30_SLUGS = [
  'claude-account-disabled',
  'claude-kyc-verification',
  'claude-sms-code-not-received',
  'claude-region-not-available',
  'claude-rate-limit-429',
  'claude-code-401-unauthorized',
  'claude-code-proxy-connection-failed',
  'claude-code-context-limit-exceeded',
  'claude-pro-message-limit-5h',
  'claude-max-card-declined',
  'chatgpt-payment-method-declined',
  'chatgpt-3ds-verification-failed',
  'chatgpt-alipay-payment-failed',
  'chatgpt-unusual-activity-detected',
  'chatgpt-access-denied-1020',
  'chatgpt-something-went-wrong',
  'chatgpt-plus-not-activated-after-payment',
  'chatgpt-audio-upload-failed',
  'chatgpt-skydive-unavailable',
  'chatgpt-account-deactivated',
  'codex-usage-limit-reached',
  'codex-shared-pool-draining-fast',
  'codex-cli-login-failed',
  'codex-sandbox-permission-denied',
  'codex-points-redeem-failed',
  'codex-api-429-insufficient-quota',
  'gemini-ultra-not-supported-region',
  'cursor-too-many-free-trials',
  'ai-subscription-invoice-reimbursement',
  'ai-subscription-usdt-payment-guide'
];

function createMemoryStream() {
  let buf = '';
  return {
    isTTY: false,
    write(chunk) {
      buf += String(chunk);
    },
    toString() {
      return buf;
    }
  };
}

test('rules database contains 30+ rules and exact 30 core /fix/<slug> entries', () => {
  const rules = getErrorRules();
  assert.ok(rules.length >= 30, `Expected >= 30 rules, got ${rules.length}`);

  const slugs = rules.filter((r) => r.slug !== null).map((r) => r.slug);
  assert.deepEqual([...slugs].sort(), [...EXPECTED_CORE_30_SLUGS].sort());

  for (const rule of rules) {
    assert.ok(rule.id && rule.title && rule.rootCause, `Missing metadata on ${rule.id}`);
    assert.equal(rule.steps.length, 3, `Rule ${rule.id} must have exactly 3 steps`);
  }
});

test('redactSecrets strips sk- keys, Bearer tokens, and header secrets without echoing raw values', () => {
  const raw = [
    'Error 401 invalid x-api-key: sk-ant-api03-SuperSecretValue9876543210',
    'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signatureSecretValue123',
    'OPENAI_API_KEY=sk-proj-AnotherSecret1234567890abcd',
    'x-api-key: custom-raw-secret-token-999'
  ].join('\n');

  const res = redactSecrets(raw);
  assert.ok(res.redactedCount >= 4);
  assert.ok(!res.text.includes('SuperSecretValue9876543210'));
  assert.ok(!res.text.includes('signatureSecretValue123'));
  assert.ok(!res.text.includes('AnotherSecret1234567890abcd'));
  assert.ok(!res.text.includes('custom-raw-secret-token-999'));
  assert.ok(res.text.includes('[REDACTED_KEY]'));
  assert.ok(res.text.includes('[REDACTED_TOKEN]'));
  assert.ok(res.text.includes('[REDACTED_SECRET]'));
});

test('diagnoseError matches high-frequency Claude, ChatGPT, Codex, Gemini, and Cursor errors', () => {
  const cases = [
    ['Your account has been disabled after an automatic review on Claude', 'claude-account-disabled'],
    ['Claude Code 401 authentication_error invalid x-api-key sk-ant-api03-TOPSECRET999999999', 'claude-code-401-unauthorized'],
    ['Stripe: Your card was declined on ChatGPT Plus checkout', 'chatgpt-payment-method-declined'],
    ['GPT-6.3 Astra Native Audio upload failed Media processing timeout', 'chatgpt-audio-upload-failed'],
    ['OpenAI Skydive desktop agent greyed out and unavailable', 'chatgpt-skydive-unavailable'],
    ['Codex usage limit reached in Persistent Mode', 'codex-usage-limit-reached'],
    ['429 insufficient_quota You exceeded your current quota', 'codex-api-429-insufficient-quota'],
    ['Cursor Too many free trial accounts used on this machine', 'cursor-too-many-free-trials']
  ];

  for (const [input, expectedSlug] of cases) {
    const result = diagnoseError(input);
    assert.equal(result.ok, true);
    assert.equal(result.offline, true);
    assert.equal(result.matched, true, `Expected match for: ${input}`);
    assert.equal(result.matches[0].slug, expectedSlug);
    assert.equal(
      result.matches[0].guideUrl,
      `https://chathds.com/fix/${expectedSlug}?ref=gh-ai-cost-doctor`
    );
    assert.ok(!result.sanitizedExcerpt.includes('TOPSECRET999999999'));
  }
});

test('diagnoseError falls back cleanly to /tools/error-checker when no rule matches', () => {
  const result = diagnoseError('ZXQ-9999 totally unknown custom internal widget panic');
  assert.equal(result.ok, true);
  assert.equal(result.matched, false);
  assert.equal(result.matches.length, 0);
  assert.equal(result.fallbackUrl, FALLBACK_GUIDE_URL);
  assert.equal(result.fallbackUrl, 'https://chathds.com/tools/error-checker?ref=gh-ai-cost-doctor');
});

test('diagnoseFile reads log files locally and redacts secrets', () => {
  const tmpLog = path.join(REPO_ROOT, '.tmp-test-diagnose.log');
  try {
    fs.writeFileSync(
      tmpLog,
      '2026-12-18 ERROR Claude Code ECONNREFUSED 127.0.0.1:7890 Authorization: Bearer secret_live_bearer_token_abc123\n',
      'utf8'
    );
    const res = diagnoseFile(tmpLog);
    assert.equal(res.matched, true);
    assert.equal(res.matches[0].slug, 'claude-code-proxy-connection-failed');
    assert.ok(res.redactedCount >= 1);
    assert.ok(!res.sanitizedExcerpt.includes('secret_live_bearer_token_abc123'));
  } finally {
    if (fs.existsSync(tmpLog)) fs.rmSync(tmpLog, { force: true });
  }
});

test('calculateCost computes accurate Claude subscription vs API breakeven values', () => {
  const res = calculateCost({ provider: 'claude', hours: 10, tokensM: 20, cacheHit: 50, fx: 6.7 });
  assert.equal(res.provider, 'claude');
  assert.equal(res.assumptions.fx, 6.7);
  assert.equal(res.assumptions.monthlyTokensM, 20);
  assert.equal(res.assumptions.monthlyInputM, 17);
  assert.equal(res.assumptions.monthlyOutputM, 3);

  // Sonnet 4.6: input $3/M with 50% cache hit * 90% discount => effective $1.65/M
  // 17 * 1.65 + 3 * 15 = 28.05 + 45 = $73.05
  const sonnet = res.apiOptions.find((m) => m.id === 'claude-sonnet-4.6');
  assert.equal(sonnet.effectiveInputPer1MUsd, 1.65);
  assert.equal(sonnet.monthlyUsd, 73.05);
  assert.equal(sonnet.monthlyCny, 489.44);

  const pro = res.subscriptions.find((s) => s.id === 'claude-pro');
  assert.equal(pro.monthlyUsd, 20);
  assert.equal(pro.monthlyCny, 134);
  assert.equal(res.links.priceMatrix, 'https://chathds.com/tools/ai-price-matrix?ref=gh-ai-cost-doctor');
  assert.equal(res.links.costCalculator, 'https://chathds.com/tools/cost-calculator?ref=gh-ai-cost-doctor');
});

test('calculateCost computes Codex point-pack hybrid economics and Pro 5x breakeven', () => {
  const res = calculateCost({ provider: 'codex', hours: 20, fx: 6.7 });
  assert.equal(res.provider, 'codex');
  assert.ok(res.codexHybrid);
  // 20h * 4.33 = 86.6h/mo, 86.6 * 6.5 = 562.9 -> 563 points; minus 180 included = 383 extra -> 500-point pack (¥170.5)
  assert.equal(res.codexHybrid.estimatedMonthlyPoints, 563);
  assert.equal(res.codexHybrid.extraPointsNeeded, 383);
  assert.equal(res.codexHybrid.packId, 'codex-500');
  assert.equal(res.codexHybrid.packsNeeded, 1);
  assert.equal(res.codexHybrid.totalMonthlyCny, 304.5);
});

test('calculateCost rejects invalid provider or missing hours/tokens', () => {
  assert.throws(() => calculateCost({ provider: 'unknown', hours: 10 }), /Unsupported provider/);
  assert.throws(() => calculateCost({ provider: 'openai' }), /--hours/);
});

test('checkStatus uses primary chathds.com/api/status when available', async () => {
  const mockFetch = async (url) => {
    assert.equal(url, 'https://chathds.com/api/status');
    return {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        ok: true,
        overall_text_zh: '四大主力 AI 厂商当前均运行正常',
        providers: [
          { id: 'openai', name: 'OpenAI', status_level: 'ok', status_text_zh: '核心服务运行正常' },
          { id: 'anthropic', name: 'Anthropic Claude', status_level: 'warn', status_text_zh: 'API 轻微延迟' }
        ]
      })
    };
  };

  const res = await checkStatus({ fetchImpl: mockFetch, timeoutMs: 2000 });
  assert.equal(res.source, 'chathds-api');
  assert.equal(res.fallbackUsed, false);
  assert.equal(res.services.length, 2);
  assert.equal(res.services[0].level, 'operational');
  assert.equal(res.services[1].level, 'degraded');
  assert.equal(res.boardUrl, STATUS_BOARD_URL);
});

test('checkStatus smoothly falls back to official public endpoints when primary fails', async () => {
  const requestedUrls = [];
  const mockFetch = async (url) => {
    requestedUrls.push(url);
    if (url.includes('chathds.com/api/status')) {
      return { ok: false, status: 503, headers: new Headers() };
    }
    if (url.includes('status.openai.com')) {
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ status: { indicator: 'none', description: 'All Systems Operational' }, incidents: [] })
      };
    }
    if (url.includes('status.anthropic.com')) {
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ status: { indicator: 'minor', description: 'Partially Degraded Service' }, incidents: [{}] })
      };
    }
    if (url.includes('status.cursor.com')) {
      throw new Error('simulated network timeout');
    }
    if (url.includes('status.cloud.google.com')) {
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => []
      };
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const res = await checkStatus({ fetchImpl: mockFetch, timeoutMs: 2000 });
  assert.equal(res.source, 'official-direct');
  assert.equal(res.fallbackUsed, true);
  assert.equal(res.services.length, 4);
  assert.equal(res.services.find((s) => s.id === 'openai').level, 'operational');
  assert.equal(res.services.find((s) => s.id === 'anthropic').level, 'degraded');
  assert.equal(res.services.find((s) => s.id === 'cursor').level, 'unknown');
  assert.equal(res.services.find((s) => s.id === 'google').level, 'operational');
  assert.ok(requestedUrls.some((u) => u.includes('status.openai.com/api/v2/summary.json')));
  assert.ok(requestedUrls.some((u) => u.includes('status.anthropic.com/api/v2/summary.json')));
});

test('runCli supports --json end-to-end and bin entrypoint runs cleanly', async () => {
  const stdout = createMemoryStream();
  const stderr = createMemoryStream();
  const code = await runCli(
    ['cost', '--provider', 'openai', '--hours', '10', '--json'],
    { stdout, stderr }
  );
  assert.equal(code, 0);
  assert.equal(stderr.toString(), '');
  const parsed = JSON.parse(stdout.toString());
  assert.equal(parsed.provider, 'openai');
  assert.ok(parsed.recommendedPlan.length > 0);

  // Verify actual bin script execution via node
  const binOut = execFileSync(
    process.execPath,
    [BIN_PATH, 'diagnose', 'Your account has been disabled', '--json'],
    { encoding: 'utf8' }
  );
  const diag = JSON.parse(binOut);
  assert.equal(diag.matched, true);
  assert.equal(diag.matches[0].slug, 'claude-account-disabled');
});

test('built-in Agent Skill SKILL.md exists and satisfies frontmatter & command completeness', () => {
  const skillPath = path.join(REPO_ROOT, 'skills', 'ai-cost-doctor', 'SKILL.md');
  assert.ok(fs.existsSync(skillPath), 'skills/ai-cost-doctor/SKILL.md must exist');
  const content = fs.readFileSync(skillPath, 'utf8');

  assert.match(content, /^---\r?\nname:\s*ai-cost-doctor\r?\ndescription:\s*.+\r?\n---/m);
  assert.ok(content.includes('ai-cost-doctor diagnose'));
  assert.ok(content.includes('ai-cost-doctor cost'));
  assert.ok(content.includes('ai-cost-doctor status'));
  assert.ok(content.includes('.claude/skills/ai-cost-doctor'));
  assert.ok(content.includes('.agents/skills/ai-cost-doctor'));
  assert.ok(content.includes('chathds.com/status/?ref=gh-ai-cost-doctor'));
});
