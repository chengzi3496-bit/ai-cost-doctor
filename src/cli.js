import fs from 'node:fs';
import { diagnoseError, diagnoseFile } from './diagnose.js';
import { calculateCost, SUPPORTED_PROVIDERS } from './cost.js';
import { checkStatus } from './status.js';

const PKG = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

function createStyler(useColor) {
  const wrap = (code) => (str) => (useColor ? `\x1b[${code}m${str}\x1b[0m` : String(str));
  return {
    bold: wrap('1'),
    dim: wrap('2'),
    red: wrap('31'),
    green: wrap('32'),
    yellow: wrap('33'),
    cyan: wrap('36'),
    magenta: wrap('35'),
    gray: wrap('90')
  };
}

function visualWidth(str) {
  let width = 0;
  for (const ch of String(str)) {
    const code = ch.codePointAt(0);
    // Approximate East Asian wide / emoji display width
    if (
      (code >= 0x1100 && code <= 0x115f) ||
      (code >= 0x2e80 && code <= 0xa4cf) ||
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe10 && code <= 0xfe19) ||
      (code >= 0xfe30 && code <= 0xfe6f) ||
      (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6) ||
      (code >= 0x1f300 && code <= 0x1faff)
    ) {
      width += 2;
    } else {
      width += 1;
    }
  }
  return width;
}

function padRightVisual(str, targetWidth) {
  const s = String(str);
  const diff = targetWidth - visualWidth(s);
  return diff > 0 ? s + ' '.repeat(diff) : s;
}

function renderTable(headers, rows) {
  const widths = headers.map((h, i) =>
    Math.max(visualWidth(h), ...rows.map((r) => visualWidth(r[i] ?? '')))
  );
  const line = (cells) => '| ' + cells.map((c, i) => padRightVisual(c ?? '', widths[i])).join(' | ') + ' |';
  const sep = '|-' + widths.map((w) => '-'.repeat(w)).join('-|-') + '-|';
  return [line(headers), sep, ...rows.map(line)].join('\n');
}

export function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  const booleanFlags = new Set(['json', 'help', 'h', 'version', 'v', 'no-color']);

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith('--')) {
      const eqIdx = arg.indexOf('=');
      if (eqIdx !== -1) {
        const key = arg.slice(2, eqIdx);
        flags[key] = arg.slice(eqIdx + 1);
      } else {
        const key = arg.slice(2);
        if (booleanFlags.has(key)) {
          flags[key] = true;
        } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
          flags[key] = argv[i + 1];
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else if (arg === '-h') {
      flags.help = true;
    } else if (arg === '-v') {
      flags.version = true;
    } else if (arg === '-f' && i + 1 < argv.length) {
      flags.file = argv[i + 1];
      i += 1;
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function printHelp(out, c) {
  const text = `
${c.bold('ai-cost-doctor')} ${c.dim(`v${PKG.version}`)} — AI 编程排错与成本算账 CLI（纯本地离线排错 · 零外部依赖）

${c.bold('用法:')}
  ai-cost-doctor <command> [options]

${c.bold('子命令:')}
  ${c.cyan('diagnose')} <报错文本> | --file <日志路径>   纯本地离线匹配 30+ 高频 AI 报错，自动脱敏密钥
  ${c.cyan('cost')}     --provider <claude|openai|codex> --hours <每周小时> [--tokens-m <月百万token>]
                                           测算官方订阅 vs API 按量 vs Codex 点数包与回本线
  ${c.cyan('status')}   [--timeout <毫秒>]              检查 OpenAI / Anthropic / Cursor / Google 实时状态

${c.bold('通用选项:')}
  --json         输出结构化 JSON（便于 Agent Skill / 脚本直接解析）
  --no-color     关闭 ANSI 颜色输出
  -h, --help     显示帮助信息
  -v, --version  显示版本号

${c.bold('示例:')}
  ai-cost-doctor diagnose "401 authentication_error invalid x-api-key"
  ai-cost-doctor diagnose --file ./claude-error.log
  ai-cost-doctor cost --provider claude --hours 15
  ai-cost-doctor cost --provider codex --hours 20 --json
  ai-cost-doctor status

${c.dim('更多免费在线工具: https://chathds.com/tools/?ref=gh-ai-cost-doctor')}
`.trimStart();
  out.write(text);
}

function formatDiagnoseReport(result, c) {
  const lines = [];
  lines.push(`${c.bold('AI Cost Doctor · 本地离线排错诊断')}`);
  lines.push(c.dim('隐私声明：匹配全程 100% 在本机离线完成，严禁且不会上传任何日志或源码片段。'));

  if (result.redactedCount > 0) {
    lines.push(
      c.yellow(`[隐私保护] 已自动屏蔽输入中的 ${result.redactedCount} 处疑似密钥/Token 片段（${result.redactedTypes.join(', ')}），原始凭据不会回显。`)
    );
  }
  lines.push('');

  if (!result.matched) {
    lines.push(c.yellow('未命中精确内置规则，已返回通用排障建议：'));
    lines.push(`输入摘要（已脱敏）：${c.dim(result.sanitizedExcerpt)}`);
    lines.push('');
    lines.push(c.bold('通用 3 步排查建议：'));
    result.genericSteps.forEach((step, idx) => {
      lines.push(`  ${idx + 1}. ${step}`);
    });
    lines.push('');
    lines.push(`完整中文报错速查库：${c.cyan(result.fallbackUrl)}`);
    return lines.join('\n') + '\n';
  }

  const top = result.matches[0];
  const sevBadge =
    top.severity === 'high'
      ? c.red('[高危]')
      : top.severity === 'medium'
        ? c.yellow('[中危]')
        : c.green('[易解]');

  lines.push(`${sevBadge} ${c.bold(top.title)}`);
  lines.push(`归属平台：${top.vendor}  |  匹配置信度：${top.confidence} (score=${top.score})`);
  lines.push(`典型签名：${c.dim(top.errorSignature)}`);
  lines.push('');
  lines.push(`${c.bold('常见根因：')}`);
  lines.push(`  ${top.rootCause}`);
  lines.push('');
  lines.push(`${c.bold('3 步可执行排查命令 / 操作：')}`);
  top.steps.forEach((step, idx) => {
    lines.push(`  ${idx + 1}. ${step}`);
  });
  lines.push('');
  lines.push(`${c.bold('完整中文急救指南：')} ${c.cyan(top.guideUrl)}`);

  if (result.matches.length > 1) {
    lines.push('');
    lines.push(c.dim('其他可能相关词条：'));
    for (const alt of result.matches.slice(1)) {
      lines.push(`  - ${alt.title} -> ${alt.guideUrl}`);
    }
  }
  return lines.join('\n') + '\n';
}

function formatCostReport(result, c) {
  const a = result.assumptions;
  const lines = [];
  lines.push(`${c.bold(`AI Cost Doctor · ${result.providerLabel} 成本与回本线测算`)}`);
  lines.push(c.dim(`口径声明：${a.fxNote}（基准日期 ${a.updatedAt}，当前测算汇率 1 USD ≈ ¥${a.fx.toFixed(2)}）`));
  lines.push('');
  lines.push(
    `用量假设：每周 ${c.bold(a.weeklyHours)} 小时（月均 ${a.monthlyHours} 小时） | 月总约 ${c.bold(`${a.monthlyTokensM}M`)} Tokens（输入 ${a.monthlyInputM}M / 输出 ${a.monthlyOutputM}M，Prompt Cache 命中 ${a.cacheHitPercent}%）`
  );
  lines.push('');

  const rows = [];
  for (const sub of result.subscriptions) {
    rows.push([
      `[订阅] ${sub.name}`,
      `$${sub.monthlyUsd.toFixed(2)} / 月`,
      `≈ ¥${sub.monthlyCny.toFixed(2)}`,
      `API 回本线 ${sub.breakevenTokensM}M tok (约 ${sub.breakevenWeeklyHours}h/周)`
    ]);
  }

  if (result.codexHybrid) {
    const ch = result.codexHybrid;
    const label = ch.packsNeeded > 0
      ? `[混合] Plus + ${ch.recommendedPack}×${ch.packsNeeded}`
      : '[混合] ChatGPT Plus（无需补点）';
    rows.push([
      label,
      `≈ $${ch.totalMonthlyUsd.toFixed(2)} / 月`,
      `≈ ¥${ch.totalMonthlyCny.toFixed(2)}`,
      `预估月耗 ${ch.estimatedMonthlyPoints} 点（Pro 5x 回本线约 ${ch.pro5xBreakevenPointsPerMonth} 点/月）`
    ]);
  }

  for (const api of result.apiOptions) {
    rows.push([
      `[API] ${api.name}`,
      `$${api.monthlyUsd.toFixed(2)} / 月`,
      `≈ ¥${api.monthlyCny.toFixed(2)}`,
      `缓存已省 $${api.cacheSavedUsd.toFixed(2)}（未缓存 $${api.monthlyNoCacheUsd.toFixed(2)}）`
    ]);
  }

  lines.push(renderTable(['方案', '美元参考', '人民币参考', '回本线 / 备注'], rows));
  lines.push('');
  lines.push(`${c.bold('推荐方案：')} ${c.green(result.recommendedPlan)}`);
  lines.push('');
  lines.push(c.bold('省钱建议：'));
  result.tips.forEach((tip, idx) => {
    lines.push(`  ${idx + 1}. ${tip}`);
  });
  lines.push('');
  lines.push(`实时价格对比矩阵：${c.cyan(result.links.priceMatrix)}`);
  lines.push(`在线回本估算器：  ${c.cyan(result.links.costCalculator)}`);
  return lines.join('\n') + '\n';
}

function formatStatusReport(result, c, useColor) {
  const lines = [];
  lines.push(`${c.bold('AI Cost Doctor · 主流 AI 服务实时状态检查')}`);
  lines.push(
    c.dim(
      `检查时间：${result.checkedAt}  |  数据源：${result.source === 'chathds-api' ? 'chathds.com 状态聚合 API' : '官方公开状态页直连（自动降级）'}`
    )
  );
  if (result.overallText) {
    lines.push(`总体结论：${c.bold(result.overallText)}`);
  }
  if (result.fallbackUsed && result.fallbackReason) {
    lines.push(c.yellow(`[自动降级] ${result.fallbackReason}`));
  }
  lines.push('');

  const rows = result.services.map((svc) => {
    let badge;
    if (svc.level === 'operational') {
      badge = useColor ? `🟢 ${c.green('正常')}` : '[OK] 正常';
    } else if (svc.level === 'degraded') {
      badge = useColor ? `🟡 ${c.yellow('降级')}` : '[WARN] 降级';
    } else if (svc.level === 'outage') {
      badge = useColor ? `🔴 ${c.red('故障')}` : '[DOWN] 故障';
    } else {
      badge = useColor ? `⚪ ${c.gray('未知')}` : '[N/A] 未知';
    }
    const latency = typeof svc.latencyMs === 'number' ? `${svc.latencyMs}ms` : '-';
    return [svc.name, badge, latency, svc.description];
  });

  lines.push(renderTable(['服务商', '状态', '延迟', '详情'], rows));
  lines.push('');
  lines.push(`网页实时看板：${c.cyan(result.boardUrl)}`);
  return lines.join('\n') + '\n';
}

async function readStdinIfPiped(stdin) {
  if (!stdin || stdin.isTTY) return '';
  const chunks = [];
  for await (const chunk of stdin) {
    chunks.push(typeof chunk === 'string' ? chunk : chunk.toString('utf8'));
  }
  return chunks.join('');
}

/**
 * Execute CLI programmatically (testable without spawning a process).
 */
export async function runCli(argv, io = {}) {
  const stdout = io.stdout || process.stdout;
  const stderr = io.stderr || process.stderr;
  const stdin = io.stdin || process.stdin;
  const fetchImpl = io.fetchImpl || globalThis.fetch;

  const { positionals, flags } = parseArgs(argv);
  const useColor =
    !flags['no-color'] &&
    !flags.json &&
    !process.env.NO_COLOR &&
    Boolean(stdout.isTTY);
  const c = createStyler(useColor);

  if (flags.version) {
    stdout.write(`${PKG.version}\n`);
    return 0;
  }

  const command = positionals[0];
  if (!command || flags.help) {
    printHelp(stdout, c);
    return 0;
  }

  try {
    if (command === 'diagnose') {
      const limit = flags.limit ? Number(flags.limit) : 3;
      const vendor = typeof flags.vendor === 'string' ? flags.vendor : undefined;
      let result;

      if (flags.file && typeof flags.file === 'string') {
        if (!fs.existsSync(flags.file)) {
          stderr.write(`错误：找不到日志文件 "${flags.file}"\n`);
          return 1;
        }
        result = diagnoseFile(flags.file, { vendor, limit });
      } else {
        let inputText = positionals.slice(1).join(' ').trim();
        if (!inputText) {
          inputText = (await readStdinIfPiped(stdin)).trim();
        }
        if (!inputText) {
          stderr.write('错误：请提供报错文本，或通过 --file <日志路径> / stdin 传入日志。\n');
          stderr.write('示例：ai-cost-doctor diagnose "Your account has been disabled"\n');
          return 1;
        }
        result = diagnoseError(inputText, { vendor, limit });
      }

      if (flags.json) {
        stdout.write(JSON.stringify(result, null, 2) + '\n');
      } else {
        stdout.write(formatDiagnoseReport(result, c));
      }
      return 0;
    }

    if (command === 'cost') {
      const provider = typeof flags.provider === 'string' ? flags.provider : '';
      if (!provider) {
        stderr.write(`错误：缺少 --provider 参数（可选：${SUPPORTED_PROVIDERS.join(' | ')}）。\n`);
        return 1;
      }
      const hours = flags.hours !== undefined ? Number(flags.hours) : undefined;
      const tokensM = flags['tokens-m'] !== undefined ? Number(flags['tokens-m']) : undefined;
      const cacheHit = flags['cache-hit'] !== undefined ? Number(flags['cache-hit']) : undefined;
      const fx = flags.fx !== undefined ? Number(flags.fx) : undefined;

      const result = calculateCost({ provider, hours, tokensM, cacheHit, fx });
      if (flags.json) {
        stdout.write(JSON.stringify(result, null, 2) + '\n');
      } else {
        stdout.write(formatCostReport(result, c));
      }
      return 0;
    }

    if (command === 'status') {
      const timeoutMs = flags.timeout !== undefined ? Number(flags.timeout) : 4000;
      const result = await checkStatus({ timeoutMs, fetchImpl });
      if (flags.json) {
        stdout.write(JSON.stringify(result, null, 2) + '\n');
      } else {
        stdout.write(formatStatusReport(result, c, useColor));
      }
      return 0;
    }

    stderr.write(`错误：未知子命令 "${command}"。运行 ai-cost-doctor --help 查看用法。\n`);
    return 1;
  } catch (err) {
    stderr.write(`执行失败：${err?.message || String(err)}\n`);
    return 1;
  }
}
