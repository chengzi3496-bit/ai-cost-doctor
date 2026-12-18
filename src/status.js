const REF_PARAM = 'ref=gh-ai-cost-doctor';
export const STATUS_BOARD_URL = `https://chathds.com/status/?${REF_PARAM}`;
export const PRIMARY_STATUS_API = 'https://chathds.com/api/status';

export const DIRECT_PROVIDERS = [
  {
    id: 'openai',
    name: 'OpenAI (ChatGPT / Codex)',
    type: 'statuspage',
    url: 'https://status.openai.com/api/v2/summary.json',
    pageUrl: 'https://status.openai.com'
  },
  {
    id: 'anthropic',
    name: 'Anthropic (Claude)',
    type: 'statuspage',
    url: 'https://status.anthropic.com/api/v2/summary.json',
    pageUrl: 'https://status.anthropic.com'
  },
  {
    id: 'cursor',
    name: 'Cursor',
    type: 'statuspage',
    url: 'https://status.cursor.com/api/v2/summary.json',
    pageUrl: 'https://status.cursor.com'
  },
  {
    id: 'google',
    name: 'Google (Gemini)',
    type: 'gcp-incidents',
    url: 'https://status.cloud.google.com/incidents.json',
    pageUrl: 'https://status.cloud.google.com'
  }
];

async function fetchJsonWithTimeout(url, timeoutMs, fetchImpl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'ai-cost-doctor/1.0.0'
      },
      signal: controller.signal
    });
    const latencyMs = Date.now() - startedAt;
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const contentType = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
    if (contentType && !contentType.includes('json') && !contentType.includes('text/plain')) {
      throw new Error(`Unexpected content-type: ${contentType}`);
    }
    const data = await res.json();
    return { data, latencyMs };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Normalize raw status string or Atlassian indicator to operational | degraded | outage | unknown.
 */
export function normalizeIndicator(indicator) {
  const val = String(indicator || '').toLowerCase().trim();
  if (['none', 'operational', 'ok', 'up', 'green', 'healthy', 'available', 'normal'].includes(val)) {
    return 'operational';
  }
  if (['minor', 'degraded', 'degraded_performance', 'partial_outage', 'yellow', 'warn', 'warning', 'maintenance'].includes(val)) {
    return 'degraded';
  }
  if (['major', 'critical', 'major_outage', 'outage', 'down', 'red', 'error'].includes(val)) {
    return 'outage';
  }
  return 'unknown';
}

function parsePrimaryResponse(payload, primaryLatencyMs = null) {
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.services)
      ? payload.services
      : Array.isArray(payload?.providers)
        ? payload.providers
        : null;
  if (!list || list.length === 0) return null;

  const services = list
    .filter((item) => item && (item.name || item.id))
    .map((item) => {
      const level = normalizeIndicator(
        item.status_level || item.level || item.status || item.indicator
      );
      const description =
        item.status_text_zh ||
        item.description ||
        item.raw_description ||
        item.message ||
        item.statusText ||
        'Status reported by aggregator';
      return {
        id: String(item.id || item.name).toLowerCase(),
        name: item.subtitle ? `${item.name} (${item.subtitle})` : (item.name || item.id),
        level,
        description,
        latencyMs: typeof item.latencyMs === 'number' ? item.latencyMs : primaryLatencyMs,
        source: 'chathds-api',
        pageUrl: item.official_url || item.url || item.pageUrl || STATUS_BOARD_URL
      };
    });

  return services.length > 0
    ? {
        services,
        overallText: payload?.overall_text_zh || null
      }
    : null;
}

async function fetchDirectProvider(provider, timeoutMs, fetchImpl) {
  try {
    const { data, latencyMs } = await fetchJsonWithTimeout(provider.url, timeoutMs, fetchImpl);

    if (provider.type === 'statuspage') {
      const indicator = data?.status?.indicator;
      const description = data?.status?.description || 'All Systems Operational';
      const activeIncidents = Array.isArray(data?.incidents) ? data.incidents.length : 0;
      const level = normalizeIndicator(indicator);
      return {
        id: provider.id,
        name: provider.name,
        level,
        description: activeIncidents > 0 ? `${description} (${activeIncidents} active incident)` : description,
        latencyMs,
        source: 'official-direct',
        pageUrl: provider.pageUrl
      };
    }

    if (provider.type === 'gcp-incidents') {
      const incidents = Array.isArray(data) ? data : [];
      const geminiIncidents = incidents.filter((inc) => {
        if (!inc || inc.end) return false;
        const text = JSON.stringify(inc.affected_products || inc.service_name || inc.external_desc || '').toLowerCase();
        return text.includes('gemini') || text.includes('vertex ai') || text.includes('generative');
      });
      if (geminiIncidents.length === 0) {
        return {
          id: provider.id,
          name: provider.name,
          level: 'operational',
          description: 'No active Gemini / Vertex AI incidents reported',
          latencyMs,
          source: 'official-direct',
          pageUrl: provider.pageUrl
        };
      }
      const hasHigh = geminiIncidents.some((i) => String(i.severity || '').toLowerCase() === 'high');
      return {
        id: provider.id,
        name: provider.name,
        level: hasHigh ? 'outage' : 'degraded',
        description: `${geminiIncidents.length} active incident(s): ${geminiIncidents[0].external_desc || 'Service disruption'}`,
        latencyMs,
        source: 'official-direct',
        pageUrl: provider.pageUrl
      };
    }

    return {
      id: provider.id,
      name: provider.name,
      level: 'unknown',
      description: 'Unsupported provider schema',
      latencyMs,
      source: 'official-direct',
      pageUrl: provider.pageUrl
    };
  } catch (err) {
    return {
      id: provider.id,
      name: provider.name,
      level: 'unknown',
      description: `探测失败（${err?.name === 'AbortError' ? '请求超时' : err?.message || '网络不可达'}）`,
      latencyMs: null,
      source: 'official-direct',
      pageUrl: provider.pageUrl
    };
  }
}

/**
 * Check live AI provider statuses.
 * Strategy: try https://chathds.com/api/status first, smoothly fallback to official public status endpoints.
 * @param {{ timeoutMs?: number, fetchImpl?: typeof fetch, primaryUrl?: string }} [options]
 */
export async function checkStatus(options = {}) {
  const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : 4000;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const primaryUrl = options.primaryUrl || PRIMARY_STATUS_API;
  const checkedAt = new Date().toISOString();

  let fallbackReason = null;

  try {
    const primaryTimeout = Math.min(timeoutMs, 3000);
    const { data, latencyMs } = await fetchJsonWithTimeout(primaryUrl, primaryTimeout, fetchImpl);
    const parsed = parsePrimaryResponse(data, latencyMs);
    if (parsed) {
      return {
        checkedAt,
        source: 'chathds-api',
        fallbackUsed: false,
        fallbackReason: null,
        overallText: parsed.overallText,
        primaryLatencyMs: latencyMs,
        services: parsed.services,
        boardUrl: STATUS_BOARD_URL
      };
    }
    fallbackReason = '主聚合接口返回格式未就绪，已自动降级直连官方状态页';
  } catch (err) {
    fallbackReason = err?.name === 'AbortError'
      ? '主聚合接口响应超时，已自动降级直连官方状态页'
      : `主聚合接口暂不可用（${err?.message || 'network error'}），已自动降级直连官方状态页`;
  }

  const services = await Promise.all(
    DIRECT_PROVIDERS.map((provider) => fetchDirectProvider(provider, timeoutMs, fetchImpl))
  );

  return {
    checkedAt,
    source: 'official-direct',
    fallbackUsed: true,
    fallbackReason,
    primaryLatencyMs: null,
    services,
    boardUrl: STATUS_BOARD_URL
  };
}
