import fs from 'node:fs';
import { redactSecrets } from './redact.js';

const REF_PARAM = 'ref=gh-ai-cost-doctor';
export const FALLBACK_GUIDE_URL = `https://chathds.com/tools/error-checker?${REF_PARAM}`;

const ERRORS_DB_PATH = new URL('../data/errors.json', import.meta.url);
const ERRORS_DB = JSON.parse(fs.readFileSync(ERRORS_DB_PATH, 'utf8'));

const VENDOR_HINTS = {
  claude: ['claude', 'anthropic', 'opus', 'sonnet', 'haiku', 'fable', 'claude code', 'x-api-key'],
  openai: ['chatgpt', 'openai', 'gpt-6', 'gpt-5', 'astra', 'skydive', 'stripe', 'plus', 'oaiusercontent'],
  codex: ['codex', 'persistent mode', '点数包', '共享池', 'shared pool', 'sandbox', 'insufficient_quota'],
  gemini: ['gemini', 'google ai', 'googleapis', 'resource_exhausted', 'vertex'],
  cursor: ['cursor', 'fast request', 'free trial', 'http/2', 'http2'],
  billing: ['invoice', 'reimbursement', 'usdt', '报销', '开票', '发票', 'apple', 'app store', 'google play', 'or-ccseh']
};

/**
 * Return the full built-in error rules array.
 */
export function getErrorRules() {
  return ERRORS_DB;
}

/**
 * Build the official Chinese guide URL for a rule.
 * @param {object} rule
 */
export function buildGuideUrl(rule) {
  if (rule && rule.slug) {
    return `https://chathds.com/fix/${rule.slug}?${REF_PARAM}`;
  }
  return FALLBACK_GUIDE_URL;
}

/**
 * Detect vendor mentions in the input text.
 * @param {string} lowerText
 * @returns {Set<string>}
 */
function detectVendors(lowerText) {
  const detected = new Set();
  for (const [vendor, hints] of Object.entries(VENDOR_HINTS)) {
    for (const hint of hints) {
      if (lowerText.includes(hint)) {
        detected.add(vendor);
        break;
      }
    }
  }
  return detected;
}

/**
 * Score a single rule against normalized text.
 * @param {object} rule
 * @param {string} lowerText
 * @param {Set<string>} detectedVendors
 */
function scoreRule(rule, lowerText, detectedVendors) {
  let score = 0;
  const matchedSignals = [];

  for (const patternStr of rule.patterns || []) {
    try {
      const re = new RegExp(patternStr, 'i');
      if (re.test(lowerText)) {
        score += 14;
        matchedSignals.push(`pattern:${patternStr}`);
      }
    } catch {
      // Ignore malformed pattern defensively
    }
  }

  if (rule.errorSignature) {
    const sigParts = rule.errorSignature
      .toLowerCase()
      .split('/')
      .map((s) => s.trim())
      .filter((s) => s.length >= 6);
    for (const part of sigParts) {
      if (lowerText.includes(part)) {
        score += 10;
        matchedSignals.push(`signature:${part}`);
      }
    }
  }

  const seenKw = new Set();
  for (const kw of rule.keywords || []) {
    const norm = kw.toLowerCase().trim();
    if (!norm || seenKw.has(norm)) continue;
    seenKw.add(norm);
    if (lowerText.includes(norm)) {
      const weight = norm.length >= 8 ? 5 : norm.length >= 4 ? 4 : 3;
      score += weight;
      matchedSignals.push(`keyword:${kw}`);
    }
  }

  if (score > 0 && detectedVendors.size > 0) {
    if (detectedVendors.has(rule.vendor)) {
      score += 4;
    } else if (rule.vendor !== 'billing') {
      // Slight penalty when user explicitly mentions another vendor
      score -= 2;
    }
  }

  return { score, matchedSignals };
}

/**
 * Diagnose an error string locally without any network call.
 * @param {string} rawInput
 * @param {{ vendor?: string, limit?: number }} [options]
 */
export function diagnoseError(rawInput, options = {}) {
  const { vendor, limit = 3 } = options;
  const redacted = redactSecrets(rawInput || '');
  const cleaned = redacted.text.trim();

  if (!cleaned) {
    return {
      ok: false,
      offline: true,
      redactedCount: redacted.redactedCount,
      redactedTypes: redacted.types,
      sanitizedExcerpt: '',
      matches: [],
      fallbackUrl: FALLBACK_GUIDE_URL,
      message: '未提供有效的报错文本或日志内容。'
    };
  }

  const lower = cleaned.toLowerCase();
  const detectedVendors = detectVendors(lower);

  const candidates = ERRORS_DB
    .filter((rule) => !vendor || rule.vendor === vendor.toLowerCase())
    .map((rule) => {
      const { score, matchedSignals } = scoreRule(rule, lower, detectedVendors);
      return {
        rule,
        score,
        matchedSignals
      };
    })
    .filter((item) => item.score >= 6)
    .sort((a, b) => b.score - a.score || a.rule.id.localeCompare(b.rule.id))
    .slice(0, Math.max(1, Number(limit) || 3))
    .map((item) => ({
      id: item.rule.id,
      slug: item.rule.slug,
      vendor: item.rule.vendor,
      severity: item.rule.severity,
      title: item.rule.title,
      errorSignature: item.rule.errorSignature,
      rootCause: item.rule.rootCause,
      steps: item.rule.steps,
      score: item.score,
      confidence: item.score >= 18 ? 'high' : item.score >= 10 ? 'medium' : 'low',
      guideUrl: buildGuideUrl(item.rule)
    }));

  const excerpt = cleaned.length > 220 ? `${cleaned.slice(0, 220)}...` : cleaned;

  return {
    ok: true,
    offline: true,
    redactedCount: redacted.redactedCount,
    redactedTypes: redacted.types,
    sanitizedExcerpt: excerpt,
    matched: candidates.length > 0,
    matches: candidates,
    fallbackUrl: FALLBACK_GUIDE_URL,
    genericSteps: [
      '先运行 ai-cost-doctor status 确认 OpenAI / Anthropic / Cursor / Google 上游服务是否正常。',
      '检查终端环境变量（HTTP_PROXY / HTTPS_PROXY / NO_PROXY / ANTHROPIC_API_KEY / OPENAI_API_KEY）与出口国家归属。',
      '去除敏感凭据后，前往完整报错库按关键词进一步检索定位。'
    ]
  };
}

/**
 * Diagnose an error log file locally.
 * @param {string} filePath
 * @param {{ vendor?: string, limit?: number }} [options]
 */
export function diagnoseFile(filePath, options = {}) {
  const content = fs.readFileSync(filePath, 'utf8');
  // Limit read window to the last 24KB if log file is huge, keeping recent stack traces
  const snippet = content.length > 24576 ? content.slice(-24576) : content;
  return diagnoseError(snippet, options);
}
