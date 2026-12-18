# ai-cost-doctor

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/Node.js-%3E%3D18-brightgreen.svg)](https://nodejs.org/)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-blue.svg)](./package.json)

> [English Documentation](./README.en.md) | 免费在线工具箱：[chathds.com/tools/](https://chathds.com/tools/?ref=gh-ai-cost-doctor)

**AI 编程排错、订阅与 API 成本算账、以及主流模型服务实时状态检查 CLI + 通用 Agent Skill。**
纯 Node.js >= 18 标准库编写，**零外部依赖**，排错与算账全程本机离线执行，自动脱敏密钥片段，适合在 Claude Code、OpenAI Codex、Cursor 与 Antigravity 研发工作流中随手调用。

---

## 免费在线工具

除本 CLI 外，另有 5 个零登录、浏览器本地运行的免费在线工具，可配合排错与算账使用（无需注册，不上传数据）：

- [Token 实时字数与算费器](https://chathds.com/tools/token-counter?ref=gh-ai-cost-doctor)：基于 MIT `gpt-tokenizer` 在浏览器本地计算 Token 数与各模型调用费用，文本不离开本机。
- [Claude / ChatGPT 网络环境与防封风险自检器](https://chathds.com/tools/env-check?ref=gh-ai-cost-doctor)：3 秒 5 项并发体检（出口、时区、语言一致性），不记录原始 IP。
- [四大 AI 厂商实时状态监控面板](https://chathds.com/status/?ref=gh-ai-cost-doctor)：OpenAI / Anthropic / Gemini / Cursor 实时状态与延迟。
- [在线工具箱总览](https://chathds.com/tools/?ref=gh-ai-cost-doctor)：全部免费在线工具入口。
- [30 项报错急救索引](https://chathds.com/fix/?ref=gh-ai-cost-doctor)：常见报错的根因与排查步骤速查。

---

## 核心功能

| 子命令 | 解决什么问题 | 运行方式 |
| --- | --- | --- |
| `diagnose` | 离线匹配 36 条高频真实报错（30 条核心专属排错词条 + 6 条常见 IDE/CLI 排错），输出根因、3 步可执行排查命令与中文急救指南链接 | 100% 本机离线，自动屏蔽 `sk-` / `Bearer` / Header 密钥 |
| `cost` | 估算官方订阅（Plus / Pro / Claude Pro / Max）vs API 按量 vs Codex 点数包的月度开销与回本线，支持 Prompt Caching 折算与自定义汇率 | 100% 本机离线运算，支持 `--json` 输出 |
| `status` | 一键检测 OpenAI、Anthropic (Claude)、Cursor、Google (Gemini) 实时服务状态；优先走聚合接口，超时或异常时自动平滑降级直连官方公开状态页 | 仅发起只读状态探测，无凭据上报 |
| Agent Skill | 内置 `skills/ai-cost-doctor/SKILL.md`，符合 Claude Code / Codex / Antigravity Skill 规范，支持一键复制到个人或项目技能目录 | 本地直接触发 CLI |

---

## 快速上手

环境要求：**Node.js >= 18**（零 `npm install` 外部依赖）。

```bash
# 方式 1：克隆后直接运行
git clone https://github.com/chengzi3496-bit/ai-cost-doctor.git
cd ai-cost-doctor
node ./bin/ai-cost-doctor.js --help

# 方式 2：链接为全局命令（可选）
npm link
ai-cost-doctor --help

# 方式 3：通过 npx 直接从 GitHub 运行
npx github:chengzi3496-bit/ai-cost-doctor --help
```

---

## 命令用法与实跑输出示例

### 1. `diagnose` — 本地离线报错诊断（自动脱敏密钥）

支持直接传入报错文本、`--file <日志路径>` 读取日志文件，或通过管道传入标准输入（`cat err.log | ai-cost-doctor diagnose`）。

```bash
ai-cost-doctor diagnose "401 authentication_error invalid x-api-key: sk-ant-api03-REDACTEDDEMO123456"
ai-cost-doctor diagnose --file ./claude-code.log
ai-cost-doctor diagnose "Codex usage limit reached" --json
```

实跑输出示例：

```text
AI Cost Doctor · 本地离线排错诊断
隐私声明：匹配全程 100% 在本机离线完成，严禁且不会上传任何日志或源码片段。
[隐私保护] 已自动屏蔽输入中的 1 处疑似密钥/Token 片段（api_key_sk），原始凭据不会回显。

[高危] Claude Code CLI 报 401 Authentication Error / invalid x-api-key
归属平台：claude  |  匹配置信度：high (score=65)
典型签名：401 authentication_error / invalid x-api-key / OAuth login loop

常见根因：
  终端环境变量中残留过期或错误的 ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN（会优先覆盖订阅登录），或终端与浏览器出口不一致导致 OAuth 回调校验失败。

3 步可执行排查命令 / 操作：
  1. 检查冲突环境变量：在 macOS/Linux 运行 env | grep -i ANTHROPIC（Windows PowerShell 运行 Get-ChildItem Env:ANTHROPIC*），排查是否残留旧 API Key 或失效 BASE_URL。
  2. 重置本地凭证：取消冲突环境变量后执行 claude logout，再运行 claude --version 确认客户端已升级到最新版本。
  3. 同出口完成授权：确保终端代理环境变量与已登录 claude.ai 的浏览器出口完全一致，再执行 claude login 完成 OAuth 回调。

完整中文急救指南： https://chathds.com/fix/claude-code-401-unauthorized?ref=gh-ai-cost-doctor
```

> 当日志未命中精确内置规则时，CLI 会输出通用 3 步排查建议，并引导至完整中文报错速查器：[https://chathds.com/tools/error-checker?ref=gh-ai-cost-doctor](https://chathds.com/tools/error-checker?ref=gh-ai-cost-doctor)。

### 2. `cost` — 官方订阅 vs API vs Codex 点数包回本测算

```bash
ai-cost-doctor cost --provider claude --hours 15
ai-cost-doctor cost --provider openai --hours 12 --tokens-m 18
ai-cost-doctor cost --provider codex --hours 20 --json
```

可用参数：
- `--provider claude|openai|codex`（必填）
- `--hours <每周小时>`（按月均 `4.33` 周折算月总小时与估算 Token）
- `--tokens-m <月百万token>`（可选，显式指定月总百万 Token，覆盖按小时推算）
- `--cache-hit <0-80>`（可选，Prompt Caching 缓存命中率百分比，默认 `50`）
- `--fx <汇率>`（可选，默认参考汇率 `6.70`）
- `--json`（可选，输出结构化 JSON）

实跑输出示例：

```text
AI Cost Doctor · OpenAI Codex CLI / 云端任务与点数包 成本与回本线测算
口径声明：参考汇率 1 USD ≈ ¥6.70，所有价格均为历史参考价，最终以官方或结算页实时页面为准。（基准日期 2026-12-18，当前测算汇率 1 USD ≈ ¥6.70）

用量假设：每周 20 小时（月均 86.6 小时） | 月总约 56.29M Tokens（输入 47.85M / 输出 8.44M，Prompt Cache 命中 50%）

| 方案                                    | 美元参考      | 人民币参考 | 回本线 / 备注                                 |
|-----------------------------------------|---------------|------------|-----------------------------------------------|
| [订阅] ChatGPT Plus（基础订阅）         | $20.00 / 月   | ≈ ¥134.00  | API 回本线 1.95M tok (约 0.69h/周)            |
| [订阅] ChatGPT Pro 5x                   | $100.00 / 月  | ≈ ¥670.00  | API 回本线 9.76M tok (约 3.47h/周)            |
| [订阅] ChatGPT Pro 20x                  | $200.00 / 月  | ≈ ¥1340.00 | API 回本线 19.51M tok (约 6.93h/周)           |
| [混合] Plus + Codex 500 点包×1          | ≈ $45.45 / 月 | ≈ ¥304.50  | 预估月耗 563 点（Pro 5x 回本线约 1703 点/月） |
| [API] GPT-6.3 Astra API（等价按量参考） | $576.85 / 月  | ≈ ¥3864.89 | 缓存已省 $143.55（未缓存 $720.40）            |

推荐方案： ChatGPT Plus + Codex 500 点包 × 1（约 ¥304.5/月）
```

配套在线交互工具：
- 实时价格对比矩阵：[https://chathds.com/tools/ai-price-matrix?ref=gh-ai-cost-doctor](https://chathds.com/tools/ai-price-matrix?ref=gh-ai-cost-doctor)
- 订阅 vs API 回本估算器：[https://chathds.com/tools/cost-calculator?ref=gh-ai-cost-doctor](https://chathds.com/tools/cost-calculator?ref=gh-ai-cost-doctor)

### 3. `status` — 四大 AI 厂商实时状态检查

```bash
ai-cost-doctor status
ai-cost-doctor status --timeout 5000 --json
```

检测逻辑：优先请求 `https://chathds.com/api/status`；若主聚合接口超时或返回异常，则自动并发降级直连 OpenAI / Anthropic / Cursor / Google 官方公开状态接口，输出直观状态灯与延迟：

```text
AI Cost Doctor · 主流 AI 服务实时状态检查
检查时间：2026-12-18T07:14:32.625Z  |  数据源：chathds.com 状态聚合 API
总体结论：四大主力 AI 厂商当前均运行正常

| 服务商                                           | 状态      | 延迟  | 详情                                |
|--------------------------------------------------|-----------|-------|-------------------------------------|
| OpenAI (ChatGPT / Codex / API)                   | [OK] 正常 | 651ms | 核心服务运行正常                    |
| Anthropic Claude (claude.ai / Claude Code / API) | [OK] 正常 | 651ms | 核心服务运行正常                    |
| Google Gemini (Gemini / Vertex AI / AI Studio)   | [OK] 正常 | 651ms | Gemini / Vertex AI 核心服务运行正常 |
| Cursor (Cursor IDE / Agents / Tab)               | [OK] 正常 | 651ms | 核心服务运行正常                    |

网页实时看板：https://chathds.com/status/?ref=gh-ai-cost-doctor
```

---

## 作为 Agent Skill 安装（Claude Code / Codex / Antigravity）

仓库内置 [`skills/ai-cost-doctor/SKILL.md`](./skills/ai-cost-doctor/SKILL.md)，可一键复制进你的编程 Agent 技能目录，之后遇到终端报错或成本选型问题时 Agent 会自动调用本地 `ai-cost-doctor`：

```bash
# Claude Code（个人全局目录）
mkdir -p ~/.claude/skills/ai-cost-doctor
cp skills/ai-cost-doctor/SKILL.md ~/.claude/skills/ai-cost-doctor/SKILL.md

# OpenAI Codex（个人全局目录）
mkdir -p ~/.agents/skills/ai-cost-doctor
cp skills/ai-cost-doctor/SKILL.md ~/.agents/skills/ai-cost-doctor/SKILL.md

# Antigravity（个人全局目录）
mkdir -p ~/.gemini/antigravity/skills/ai-cost-doctor
cp skills/ai-cost-doctor/SKILL.md ~/.gemini/antigravity/skills/ai-cost-doctor/SKILL.md
```

Windows PowerShell 示例：

```powershell
New-Item -ItemType Directory -Force "$HOME\.agents\skills\ai-cost-doctor" | Out-Null
Copy-Item .\skills\ai-cost-doctor\SKILL.md "$HOME\.agents\skills\ai-cost-doctor\SKILL.md"
```

---

## 常见报错速查表（30 条核心词条）

除下表 30 条核心词条外，规则库还内置 Cursor HTTP/2 断连、Cursor 快速请求上限、Gemini API 代理超时、Claude Code MCP 超时、Claude Code `Credit balance is too low` 及 Apple / Google 内购锁单等 6 条扩展规则（共 36 条离线规则）。

| 平台 | 报错关键词 / 场景 | 中文急救指南 |
| --- | --- | --- |
| Claude | `Your account has been disabled` 账号被禁用 | [排查与申诉指南](https://chathds.com/fix/claude-account-disabled?ref=gh-ai-cost-doctor) |
| Claude | 突然触发手机或身份核验（KYC） | [触发原因与排查清单](https://chathds.com/fix/claude-kyc-verification?ref=gh-ai-cost-doctor) |
| Claude | 注册/登录收不到短信验证码 / 手机号被拒 | [运营商与号段排查](https://chathds.com/fix/claude-sms-code-not-received?ref=gh-ai-cost-doctor) |
| Claude | `App unavailable in your region` 地区不可用 | [地区与出口排查](https://chathds.com/fix/claude-region-not-available?ref=gh-ai-cost-doctor) |
| Claude | `429 rate_limit_error` 限流报错 | [限流定位与降频指南](https://chathds.com/fix/claude-rate-limit-429?ref=gh-ai-cost-doctor) |
| Claude Code | `401 authentication_error` / `invalid x-api-key` | [认证冲突急救](https://chathds.com/fix/claude-code-401-unauthorized?ref=gh-ai-cost-doctor) |
| Claude Code | 终端代理连不上（`ECONNREFUSED` / TLS 失败） | [终端代理排查](https://chathds.com/fix/claude-code-proxy-connection-failed?ref=gh-ai-cost-doctor) |
| Claude Code | `prompt is too long` 上下文超限 | [上下文压缩与防爆额](https://chathds.com/fix/claude-code-context-limit-exceeded?ref=gh-ai-cost-doctor) |
| Claude Pro | 5 小时滚动消息额度提前用完 | [排查与省额方案](https://chathds.com/fix/claude-pro-message-limit-5h?ref=gh-ai-cost-doctor) |
| Claude | Pro / Max 升级付款被拒（`Card Declined`） | [原因与替代通道](https://chathds.com/fix/claude-max-card-declined?ref=gh-ai-cost-doctor) |
| ChatGPT | `We could not verify your payment method` 支付拒付 | [支付拒付急救](https://chathds.com/fix/chatgpt-payment-method-declined?ref=gh-ai-cost-doctor) |
| ChatGPT | Plus / Pro 支付 3DS 验证失败 | [发卡行与风控排查](https://chathds.com/fix/chatgpt-3ds-verification-failed?ref=gh-ai-cost-doctor) |
| ChatGPT | 国内支付宝付款失败与回调超时 | [渠道分流与费用核算](https://chathds.com/fix/chatgpt-alipay-payment-failed?ref=gh-ai-cost-doctor) |
| ChatGPT | `Unusual activity detected` 异常活动拦截 | [环境隔离与恢复步骤](https://chathds.com/fix/chatgpt-unusual-activity-detected?ref=gh-ai-cost-doctor) |
| ChatGPT | `Access Denied` / Cloudflare 1020 / 403 | [访问被拒急救](https://chathds.com/fix/chatgpt-access-denied-1020?ref=gh-ai-cost-doctor) |
| ChatGPT | `Something went wrong` / `Conversation not found` | [断流与会话恢复排查](https://chathds.com/fix/chatgpt-something-went-wrong?ref=gh-ai-cost-doctor) |
| ChatGPT | Plus 扣款成功但账号仍是 Free 未到账 | [查单与权限同步指南](https://chathds.com/fix/chatgpt-plus-not-activated-after-payment?ref=gh-ai-cost-doctor) |
| ChatGPT | GPT-6.3 Astra 录音/视频上传失败或超时 | [原生媒体上传排查](https://chathds.com/fix/chatgpt-audio-upload-failed?ref=gh-ai-cost-doctor) |
| OpenAI | Skydive 桌面代理找不到入口或灰显不可用 | [版本与权限排查清单](https://chathds.com/fix/chatgpt-skydive-unavailable?ref=gh-ai-cost-doctor) |
| ChatGPT | `Your OpenAI account has been deactivated` | [停权排查与迁移](https://chathds.com/fix/chatgpt-account-deactivated?ref=gh-ai-cost-doctor) |
| Codex | `usage limit reached` 额度用完 | [点数包与套餐对照](https://chathds.com/fix/codex-usage-limit-reached?ref=gh-ai-cost-doctor) |
| Codex | ChatGPT 与 Codex 共享池额度掉太快 | [三步分流省额指南](https://chathds.com/fix/codex-shared-pool-draining-fast?ref=gh-ai-cost-doctor) |
| Codex CLI | 登录跳转失败 / OAuth 回调超时 | [回环直连与登录排查](https://chathds.com/fix/codex-cli-login-failed?ref=gh-ai-cost-doctor) |
| Codex | 沙箱写入被拒（`Permission Denied`）与网络受限 | [沙箱策略排查](https://chathds.com/fix/codex-sandbox-permission-denied?ref=gh-ai-cost-doctor) |
| Codex | 点数包兑换失败 | [账号条件与有效期核对](https://chathds.com/fix/codex-points-redeem-failed?ref=gh-ai-cost-doctor) |
| OpenAI API | `429 insufficient_quota` 额度不足 | [余额与限额排查](https://chathds.com/fix/codex-api-429-insufficient-quota?ref=gh-ai-cost-doctor) |
| Gemini | Pro / Ultra 提示所在地区不支持或家庭组受限 | [付款资料与地区排查](https://chathds.com/fix/gemini-ultra-not-supported-region?ref=gh-ai-cost-doctor) |
| Cursor | `Too many free trial accounts on this machine` | [设备限制合规排查](https://chathds.com/fix/cursor-too-many-free-trials?ref=gh-ai-cost-doctor) |
| 报销开票 | 公司/高校报销 ChatGPT、Claude、Codex 订阅 | [开票与单据核对指南](https://chathds.com/fix/ai-subscription-invoice-reimbursement?ref=gh-ai-cost-doctor) |
| 支付结算 | 订阅结算仅支持 USDT 或缺外币卡 | [支付分流与安全兜底](https://chathds.com/fix/ai-subscription-usdt-payment-guide?ref=gh-ai-cost-doctor) |

---

## 隐私与口径承诺

1. **排错与算账 100% 本地离线**：`diagnose` 与 `cost` 不发起任何网络请求，严禁且不会上传用户日志、代码片段或账号信息。
2. **自动密钥脱敏**：`diagnose` 在处理输入前会自动屏蔽 `sk-...`、`Bearer ...`、`x-api-key`、`AIza...`、GitHub PAT 与 JWT 等敏感凭据片段，避免在终端或 Agent 上下文中意外回显。
3. **只读状态探测**：仅在显式执行 `status` 子命令时发起只读 GET 请求查询公开服务状态，不携带任何用户标识。
4. **价格与汇率声明**：默认参考汇率 `1 USD ≈ ¥6.70`，内置订阅、API 与 Codex 点数包价格均为历史参考价，最终以各平台官方或实时结算页为准。本项目为独立开源开发者工具，与 OpenAI、Anthropic、Google、Cursor 无官方隶属关系。

---

## 开发与测试

```bash
# 运行完整单元测试（使用 Node.js 内置 node:test）
node --test
```

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源，欢迎提 Issue 或 PR 补充新的真实报错规则与排查命令。
