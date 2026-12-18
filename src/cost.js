import fs from 'node:fs';

const PRICING_PATH = new URL('../data/pricing.json', import.meta.url);
const PRICING = JSON.parse(fs.readFileSync(PRICING_PATH, 'utf8'));

export const SUPPORTED_PROVIDERS = Object.keys(PRICING.providers);

function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * Pick the most economical Codex point-pack combination for extra monthly points needed.
 * @param {number} extraPoints
 * @param {Array<{ id: string, name: string, points: number, refCny: number }>} packs
 */
function pickCodexPointPacks(extraPoints, packs) {
  if (extraPoints <= 0) {
    return {
      extraPoints: 0,
      recommendedPack: null,
      packsNeeded: 0,
      totalPointsPurchased: 0,
      monthlyPointsCny: 0
    };
  }

  let best = null;
  for (const pack of packs) {
    const count = Math.ceil(extraPoints / pack.points);
    const totalCny = round2(count * pack.refCny);
    const unitCny = round2(pack.refCny / pack.points);
    const candidate = {
      extraPoints: Math.ceil(extraPoints),
      recommendedPack: pack.name,
      packId: pack.id,
      packsNeeded: count,
      totalPointsPurchased: count * pack.points,
      monthlyPointsCny: totalCny,
      unitPriceCny: unitCny
    };
    if (!best || candidate.monthlyPointsCny < best.monthlyPointsCny) {
      best = candidate;
    }
  }
  return best;
}

/**
 * Calculate monthly cost breakdown and breakeven thresholds locally.
 * @param {{
 *   provider: 'claude' | 'openai' | 'codex',
 *   hours?: number,
 *   tokensM?: number,
 *   cacheHit?: number,
 *   fx?: number
 * }} params
 */
export function calculateCost(params) {
  const providerKey = String(params.provider || '').toLowerCase();
  const providerData = PRICING.providers[providerKey];
  if (!providerData) {
    throw new Error(`Unsupported provider "${params.provider}". Expected one of: ${SUPPORTED_PROVIDERS.join(', ')}`);
  }

  const fx = Number.isFinite(params.fx) && params.fx > 0 ? params.fx : PRICING.meta.defaultFx;
  const cacheHitRaw = Number.isFinite(params.cacheHit) ? params.cacheHit : PRICING.meta.defaultCacheHitRate * 100;
  const cacheHitRate = Math.max(0, Math.min(80, cacheHitRaw)) / 100;

  const hasHours = Number.isFinite(params.hours) && params.hours > 0;
  const hasTokens = Number.isFinite(params.tokensM) && params.tokensM > 0;

  if (!hasHours && !hasTokens) {
    throw new Error('请至少提供有效的 --hours <每周小时> 或 --tokens-m <月百万token>（需大于 0）。');
  }

  const weeksPerMonth = PRICING.meta.weeksPerMonth;
  const weeklyHours = hasHours
    ? round2(params.hours)
    : round2(params.tokensM / (providerData.tokensPerHourM * weeksPerMonth));
  const monthlyHours = round2(weeklyHours * weeksPerMonth);
  const monthlyTokensM = hasTokens
    ? round2(params.tokensM)
    : round2(monthlyHours * providerData.tokensPerHourM);

  const inputRatio = PRICING.meta.defaultInputRatio;
  const outputRatio = PRICING.meta.defaultOutputRatio;
  const monthlyInputM = round2(monthlyTokensM * inputRatio);
  const monthlyOutputM = round2(monthlyTokensM * outputRatio);

  // Compute API options
  const apiOptions = providerData.apiModels.map((model) => {
    const effectiveInputPer1M = model.inputPer1MUsd * (1 - cacheHitRate * providerData.cacheDiscount);
    const noCacheUsd = monthlyInputM * model.inputPer1MUsd + monthlyOutputM * model.outputPer1MUsd;
    const withCacheUsd = monthlyInputM * effectiveInputPer1M + monthlyOutputM * model.outputPer1MUsd;
    const blendedPer1MUsd = inputRatio * effectiveInputPer1M + outputRatio * model.outputPer1MUsd;
    return {
      id: model.id,
      name: model.name,
      isPrimary: Boolean(model.isPrimary),
      inputPer1MUsd: model.inputPer1MUsd,
      outputPer1MUsd: model.outputPer1MUsd,
      effectiveInputPer1MUsd: round2(effectiveInputPer1M),
      blendedPer1MUsd: round2(blendedPer1MUsd),
      monthlyNoCacheUsd: round2(noCacheUsd),
      monthlyUsd: round2(withCacheUsd),
      monthlyCny: round2(withCacheUsd * fx),
      cacheSavedUsd: round2(Math.max(0, noCacheUsd - withCacheUsd))
    };
  });

  const primaryApi = apiOptions.find((m) => m.isPrimary) || apiOptions[0];

  // Compute subscription options & breakeven lines relative to primary API
  const subscriptionOptions = providerData.subscriptions.map((sub) => {
    const monthlyCny = round2(sub.monthlyUsd * fx);
    const breakevenTokensM = round2(sub.monthlyUsd / primaryApi.blendedPer1MUsd);
    const breakevenWeeklyHours = round2(breakevenTokensM / (providerData.tokensPerHourM * weeksPerMonth));
    const capacityFit = weeklyHours <= sub.recommendedMaxHoursPerWeek;
    return {
      id: sub.id,
      name: sub.name,
      monthlyUsd: sub.monthlyUsd,
      monthlyCny,
      recommendedMaxHoursPerWeek: sub.recommendedMaxHoursPerWeek,
      capacityFit,
      breakevenTokensM,
      breakevenWeeklyHours,
      note: sub.note
    };
  });

  // Codex point-pack hybrid calculation
  let codexHybrid = null;
  if (providerKey === 'codex') {
    const estimatedMonthlyPoints = Math.ceil(monthlyHours * providerData.pointsPerHour);
    const extraPoints = Math.max(0, estimatedMonthlyPoints - providerData.plusIncludedMonthlyPoints);
    const packPlan = pickCodexPointPacks(extraPoints, providerData.pointPacks);
    const plusSub = subscriptionOptions.find((s) => s.id === 'chatgpt-plus');
    const totalMonthlyCny = round2(plusSub.monthlyCny + packPlan.monthlyPointsCny);
    const totalMonthlyUsd = round2(totalMonthlyCny / fx);
    const pro5xSub = subscriptionOptions.find((s) => s.id === 'chatgpt-pro-5x');
    const proBreakevenExtraCny = Math.max(0, round2(pro5xSub.monthlyCny - plusSub.monthlyCny));
    const proBreakevenPointsPerMonth = Math.round(
      providerData.plusIncludedMonthlyPoints + proBreakevenExtraCny / (88 / 250)
    );

    codexHybrid = {
      estimatedMonthlyPoints,
      plusIncludedPoints: providerData.plusIncludedMonthlyPoints,
      extraPointsNeeded: extraPoints,
      ...packPlan,
      totalMonthlyCny,
      totalMonthlyUsd,
      pointPacksReference: providerData.pointPacks.map((p) => ({
        ...p,
        unitCny: round2(p.refCny / p.points)
      })),
      pro5xBreakevenPointsPerMonth: proBreakevenPointsPerMonth
    };
  }

  // Pick recommendation
  const recommendations = [];
  let recommendedPlan = '';

  const entrySub = subscriptionOptions.find((s) => s.monthlyUsd === 20) || subscriptionOptions[0];
  const midSub = subscriptionOptions.find((s) => s.monthlyUsd === 100);
  const highSub = subscriptionOptions.find((s) => s.monthlyUsd === 200);

  if (providerKey === 'codex' && codexHybrid) {
    if (codexHybrid.extraPointsNeeded === 0) {
      recommendedPlan = `${entrySub.name}（约 ¥${entrySub.monthlyCny}/月）`;
      recommendations.push(`当前每周 ${weeklyHours} 小时预计月耗约 ${codexHybrid.estimatedMonthlyPoints} 点，在 Plus 常规额度范围内，暂无需额外购买点数包或升级 Pro。`);
    } else if (midSub && codexHybrid.totalMonthlyCny < midSub.monthlyCny) {
      recommendedPlan = `ChatGPT Plus + ${codexHybrid.recommendedPack} × ${codexHybrid.packsNeeded}（约 ¥${codexHybrid.totalMonthlyCny}/月）`;
      recommendations.push(`弹性补点方案比直接升级 Pro 5x（约 ¥${midSub.monthlyCny}/月）每月省约 ¥${round2(midSub.monthlyCny - codexHybrid.totalMonthlyCny)}。`);
    } else if (midSub && weeklyHours <= midSub.recommendedMaxHoursPerWeek) {
      recommendedPlan = `${midSub.name}（约 ¥${midSub.monthlyCny}/月）`;
      recommendations.push(`月耗点数已接近或超过约 ${codexHybrid.pro5xBreakevenPointsPerMonth} 点回本线，直接订阅 Pro 5x 比反复买点数包更省心。`);
    } else if (highSub) {
      recommendedPlan = `${highSub.name}（约 ¥${highSub.monthlyCny}/月）`;
      recommendations.push('重度全天候 Codex / 持久模式研发建议直接上 Pro 20x，避免中途触发共享池限流。');
    }
    recommendations.push(`同等 Token 规模（${monthlyTokensM}M/月）若纯走 ${primaryApi.name} 约需 $${primaryApi.monthlyUsd}（约 ¥${primaryApi.monthlyCny}），固定工作流下订阅/点数包更可控。`);
    recommendations.push('在仓库根目录编写精简 AGENTS.md 并拆分阶段任务，可显著减少 Codex 无效全仓扫描耗点。');
  } else {
    const fittingSub = subscriptionOptions.find((s) => s.capacityFit) || subscriptionOptions[subscriptionOptions.length - 1];
    if (primaryApi.monthlyUsd < entrySub.monthlyUsd * 0.9) {
      recommendedPlan = `${primaryApi.name}（按量约 $${primaryApi.monthlyUsd} ≈ ¥${primaryApi.monthlyCny}/月）`;
      recommendations.push(`当前月耗约 ${monthlyTokensM}M Token，低于 ${entrySub.name} 回本线（约 ${entrySub.breakevenTokensM}M Token / 月），纯 API 按量更省钱。`);
    } else {
      recommendedPlan = `${fittingSub.name}（约 $${fittingSub.monthlyUsd} ≈ ¥${fittingSub.monthlyCny}/月）`;
      recommendations.push(`当前月耗约 ${monthlyTokensM}M Token，已超过 ${entrySub.name} 的 API 回本线（${entrySub.breakevenTokensM}M Token / 月）；纯走 ${primaryApi.name} 预计需 $${primaryApi.monthlyUsd}（约 ¥${primaryApi.monthlyCny}）。`);
    }
    recommendations.push(`开启 Prompt Caching（当前按 ${Math.round(cacheHitRate * 100)}% 命中率测算，缓存读取可省 ${Math.round(providerData.cacheDiscount * 100)}%）每月已为 API 方案节省约 $${primaryApi.cacheSavedUsd}。`);
    recommendations.push('常规检索/小改用中轻量模型，复杂架构设计再切旗舰高推理档位，并定期清理过长对话上下文。');
  }

  return {
    provider: providerKey,
    providerLabel: providerData.label,
    assumptions: {
      fx,
      fxNote: PRICING.meta.fxNote,
      updatedAt: PRICING.meta.updatedAt,
      weeklyHours,
      monthlyHours,
      monthlyTokensM,
      monthlyInputM,
      monthlyOutputM,
      inputOutputSplit: `${Math.round(inputRatio * 100)}% / ${Math.round(outputRatio * 100)}%`,
      cacheHitPercent: Math.round(cacheHitRate * 100),
      cacheDiscountPercent: Math.round(providerData.cacheDiscount * 100),
      tokensPerHourM: providerData.tokensPerHourM
    },
    subscriptions: subscriptionOptions,
    apiOptions,
    codexHybrid,
    recommendedPlan,
    tips: recommendations,
    links: {
      priceMatrix: PRICING.meta.priceMatrixUrl,
      costCalculator: PRICING.meta.costCalculatorUrl
    }
  };
}
