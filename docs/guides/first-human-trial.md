# 第一位试用者从这里开始

你现在不需要接受真人测试。等你明确确认参与后，按下面顺序开始：

1. 决定使用哪个底座模型，并在 `.env` 只配置这一个 provider；A/B/C 三组不得换模型或参数。
2. 运行一次合成干跑确认环境：`env OPENAI_API_KEY= OPENAI_MODEL= RESPONSES_API_KEY= npm run human-trial -- --input=evals/fixtures/human-trial-smoke.fixture.json --responses=evals/fixtures/human-trial-smoke.responses.json`。这会使用 Mock provider，不消耗 API。
3. 按 `evals/protocols/human-blindtest-v1.md` 的访谈提纲录 6–10 段具体经历；高敏内容标记 local-only。
4. 复制 `evals/fixtures/human-trial-smoke.fixture.json` 为个人本地输入文件，替换成真实访谈和题目。输入必须包含 1 道 initial、至少 2 道 transfer、1 道 control；每题填写 `sourceEvidenceIndexes`、`constructionNote`、`difficultyType`。
5. 真人运行时省略 `--responses`：`npm run human-trial -- --input=path/to/your-trial.json`。程序会先封存 A/B/D/C 预测；你作答并落库后才揭晓 C 预测，再填写结构化纠错。纠错会进入后续 B/D/C 上下文，用迁移题和控制题检查效果。
6. 运行后用 `npm run score:human-trials -- evals/results/human-trial-report-*.json --out=evals/results/human-trial-score.json` 汇总。首要理由的人工 exact / partial / miss 标注仍需单独进行；自动分数只是 lexical overlap。

第一位试用者的真人数据不要提交 Git。若要分享结果，只分享匿名指标和人工审查后的引文。
