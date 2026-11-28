# 思镜 MindMirror

思镜是单用户、本地运行的个人认知建模研究框架。目标不是“聊天 + 标签”的界面，而是验证一套可开源的技术：证据链、候选假设、主动追问、预测先于答案落库、用户纠错更新。当前 Next.js 界面只是本地研究台和验收壳；技术路线见 `docs/OPEN_SOURCE_TECHNOLOGY.md`。置信度与理由相似度都是启发式分值，不能作为心理测评或个性判断。

## 本地启动

使用 Node.js 22.12+（22 或 24 LTS）、npm。在仓库根目录执行：

```sh
npm ci
cp -n .env.example .env
npm run db:setup
npm run dev -- --webpack --hostname 127.0.0.1
```

打开终端输出的本地地址。数据库默认是 `prisma/dev.db`，可用 `DATABASE_URL` 指定本机 SQLite 文件。初始化包含虚构示例：带支持与反例的认知条目、3 个决策情境（1 个已评估）、1 个已完成的影子任务。种子可以重复运行；它会补齐缺失的示例记录。需要完整备份时，请停止写入后保存 SQLite 文件；JSON 导出会排除未揭晓的预测。

## 试用闭环

1. 在「访谈」保存一段事实或经历。可用模型给出的候选假设会关联原证据；下一条追问用于收集支持或反例。
2. 在「认知档案」核对证据链，按需要修改表述、否认、过期或删除条目。否认会记录纠错和关联证据。
3. 在「盲测实验」开始情境。应用先把预测写入 SQLite，作答前页面、准备响应和 JSON 导出均不揭晓预测。提交答案后展示预测与评估，选择不一致时保留纠错证据。
4. 在「影子任务」保存一份草稿、自己的终稿、修改反馈和自评；在「记忆审计」按来源、敏感级别等筛选或下载 JSON。「研究指标」使用已持久化结果，包含虚构种子和 mock 实验。

## 模型与隐私

默认使用显式标记的本机 Mock。它保存访谈证据、给出固定追问，不从访谈推断新认知；盲测用第一个有效选项演示流程。影子任务当前接受手动填写的草稿。Mock 与虚构种子指标仅用于验证流程。

配置真实提供方时，在本地 `.env` 中填写服务器端变量并重启应用。OpenAI-compatible Responses API 优先于 Chat Completions；可用 `RESPONSES_*` 配置 sol 等端点。模型 ID 和 JSON 输出支持以提供方当前账号和区域为准。已完成一次 sol Responses 合成输入合约验证；尚未完成真实用户数据端到端质量评估。

```dotenv
# OpenAI-compatible Responses API（例如 sol）
RESPONSES_BASE_URL=https://api.independent-review-api.cc/v1
RESPONSES_MODEL=gpt-6.2-sol
RESPONSES_EFFORT=high
RESPONSES_API_KEY=
```

```dotenv
# Qwen / DashScope（中国内地）
OPENAI_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
OPENAI_MODEL=qwen-plus
OPENAI_API_KEY=
```

```dotenv
# DeepSeek
OPENAI_BASE_URL=https://api.deepseek.com
OPENAI_MODEL=deepseek-chat
OPENAI_API_KEY=
```

只有提供 `RESPONSES_API_KEY`，或同时提供 `OPENAI_API_KEY` 和 `OPENAI_MODEL` 时，才启用外部模型。访谈选择「高」时，界面默认仅保存到本机，不调用模型；后续模型上下文默认排除高敏与过期证据。启用外部模型后，低敏与中敏输入可能发送至配置的服务。导出包含已揭晓的实验和本地高敏原文，应保存在受控位置。`.env` 与默认数据库均被 Git 忽略。MVP 没有登录、传输鉴权或数据库加密，预览应绑定到回环地址。

## 数据与验证

Prisma 定义所有者关系、会话和证据（`Conversation`、`Message`、`Evidence`）、带证据方向的认知条目（`CognitiveItemEvidence`）、决策情境／预测／答案／评估、影子任务、模型运行与用户纠错。Zod 校验输入与结构化模型结果；模型运行记录仅保留操作元数据。完整定义见 [Prisma schema](prisma/schema.prisma)。

```sh
npm run lint
npm run typecheck
npm run test
npm run build
npx playwright install chromium
npm run test:e2e
npm run eval:prediction
npm run verify:responses
npm run export:predictions
npm run verify:decision-loop
npm run report:cost
npm run eval:provider-diff
npm run verify:technical
```

Playwright 启动临时回环服务，使用独立的临时 SQLite 文件和 Mock。也可用 `MINDMIRROR_CHROME=1 npm run test:e2e` 验证已安装的 Chrome。后续优先把数据库中的预测导出为评测 observation、区分真实样本与演示样本、扩大真实提供方回归评测，并在引入远程访问前补齐鉴权与数据保护。评测 harness 说明见 `evals/README.md`；核心技术边界见 `docs/TECHNICAL_SPEC.md`。
