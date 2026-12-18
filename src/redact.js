/**
 * Secret and credential redaction utilities.
 * Ensures local diagnostic logs never echo API keys, bearer tokens, or session secrets.
 */

const REDACTION_RULES = [
  {
    type: 'bearer_token',
    regex: /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}\b/gi,
    replace: '$1[REDACTED_TOKEN]'
  },
  {
    type: 'api_key_sk',
    regex: /\bsk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{12,}\b/g,
    replace: '[REDACTED_KEY]'
  },
  {
    type: 'google_api_key',
    regex: /\bAIza[0-9A-Za-z_-]{20,}\b/g,
    replace: '[REDACTED_GOOGLE_KEY]'
  },
  {
    type: 'github_token',
    regex: /\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
    replace: '[REDACTED_GH_TOKEN]'
  },
  {
    type: 'jwt',
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    replace: '[REDACTED_JWT]'
  },
  {
    type: 'header_or_env_secret',
    regex: /\b((?:x-api-key|anthropic[_-]api[_-]key|openai[_-]api[_-]key|gemini[_-]api[_-]key|anthropic[_-]auth[_-]token|authorization|api[_-]?key|sessionKey|__Secure-next-auth\.session-token)\s*[:=]\s*["']?)(?!\[REDACTED)([^\s"',;}{]{6,})(["']?)/gi,
    replace: '$1[REDACTED_SECRET]$3'
  }
];

/**
 * Redact sensitive key/token fragments from arbitrary text.
 * @param {string} input
 * @returns {{ text: string, redactedCount: number, types: string[] }}
 */
export function redactSecrets(input) {
  let text = String(input ?? '');
  let redactedCount = 0;
  const matchedTypes = new Set();

  for (const rule of REDACTION_RULES) {
    text = text.replace(rule.regex, (...args) => {
      redactedCount += 1;
      matchedTypes.add(rule.type);
      const match = args[0];
      if (typeof rule.replace === 'string' && rule.replace.includes('$')) {
        return match.replace(new RegExp(rule.regex.source, rule.regex.flags.replace('g', '')), rule.replace);
      }
      return rule.replace;
    });
  }

  return {
    text,
    redactedCount,
    types: [...matchedTypes]
  };
}
