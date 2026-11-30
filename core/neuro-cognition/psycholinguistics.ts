import { PRIOR_POPULATION_LATENT } from './types';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export interface PsycholinguisticProfileResult {
  conclusionFirstIndex: number;
  epistemicHedgingDensity: number;
  informationCompression: number;
  pragmaticDirectness: number;
  compositeScore: number;
  meanClauseChars: number;
  totalChars: number;
  sampleCount: number;
  styleDescriptorsZh: string[];
  extractedDecisionTraces: Array<{
    title: string;
    context: string;
    chosenAction: string;
    rationale: string;
    tags: string[];
  }>;
}

const CONCLUSION_OPENERS = /^(结论|先说结论|直接说|核心是|一句话|不行的|不行|可以|能做|不能做|先做|别做|停掉|采用|拒绝|重点是|判断是|bottom line|short answer|verdict|no[,.]|yes[,.]|do not|don't|ship|stop|cut)/i;
const PREAMBLE_CUSHIONS = /^(在讨论.*之前|首先我们来看看|众所周知|随着.*的发展|考虑到多方面|老实说我觉得|不好意思打扰|请问一下|in order to understand|it is widely known|before we dive in)/i;
const HEDGING_REGEX = /可能|大概|也许|倾向于|待验证|视.*而定|前提下|未必|大概率|保守估计|似乎|或许|不确定|边界|likely|probably|might|tentative|depends on|unless|assuming|uncertain|caveat/gi;
const ABSOLUTIST_REGEX = /绝对|永远|百分百|百分之百|毫无疑问|必然|彻底无敌|完全不可能|铁定|always|never|100%|undoubtedly|guaranteed|impossible/gi;
const DIRECT_DIRECTIVES = /必须|不要|禁止|先|直接|立刻|只看|砍掉|重做|确认后再|不得|严禁|不接受|must|never|do not|only|first|verify|reject|require/gi;
const EUPHEMISM_FILLERS = /哈哈|嘿嘿|辛苦啦|麻烦您|如果方便的话|不好意思|稍微有点|小小建议|供参考哈|呢|呀|啦|just wondering if maybe|if you don't mind|kindly/gi;
const STRUCTURAL_MARKERS = /(?:^|\n)\s*(?:[-*•]|\d+[.)、]|[一二三四五六七八九十]+[、.])/g;

function countRegex(text: string, regex: RegExp): number {
  const matches = text.match(regex);
  return matches ? matches.length : 0;
}

export function analyzePsycholinguisticCorpus(samples: string[]): PsycholinguisticProfileResult {
  const cleanSamples = samples.map((s) => s.trim()).filter((s) => s.length >= 6);
  if (!cleanSamples.length) {
    return {
      conclusionFirstIndex: PRIOR_POPULATION_LATENT.conclusionFirstIndex,
      epistemicHedgingDensity: PRIOR_POPULATION_LATENT.epistemicHedgingDensity,
      informationCompression: PRIOR_POPULATION_LATENT.informationCompression,
      pragmaticDirectness: PRIOR_POPULATION_LATENT.pragmaticDirectness,
      compositeScore: 55,
      meanClauseChars: 24,
      totalChars: 0,
      sampleCount: 0,
      styleDescriptorsZh: ['尚未导入个人真实语料，当前使用先验常模基线'],
      extractedDecisionTraces: [],
    };
  }

  const joined = cleanSamples.join('\n');
  const totalChars = joined.replace(/\s+/g, '').length;
  const clauses = joined
    .split(/[。！？!?\n；;]+/)
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
  const clauseCount = Math.max(1, clauses.length);
  const meanClauseChars = round(
    clauses.reduce((acc, c) => acc + c.length, 0) / clauseCount,
    1,
  );

  // 1. Conclusion-First Index (CFI)
  let openerHits = 0;
  let preamblePenalties = 0;
  for (const sample of cleanSamples) {
    const firstLine = sample.split(/[。！？!?\n]/)[0]?.trim() ?? '';
    if (CONCLUSION_OPENERS.test(firstLine) || (firstLine.length <= 36 && DIRECT_DIRECTIVES.test(firstLine))) {
      openerHits += 1;
    }
    if (PREAMBLE_CUSHIONS.test(firstLine)) {
      preamblePenalties += 1;
    }
  }
  const openerRatio = openerHits / cleanSamples.length;
  const preambleRatio = preamblePenalties / cleanSamples.length;
  const conclusionFirstIndex = round(
    clamp(52 + openerRatio * 44 - preambleRatio * 35 + (meanClauseChars < 28 ? 8 : -4), 12, 98),
  );

  // 2. Epistemic Hedging Density (EHD)
  const hedges = countRegex(joined, HEDGING_REGEX);
  const absolutists = countRegex(joined, ABSOLUTIST_REGEX);
  const hedgePer100Chars = (hedges / Math.max(30, totalChars)) * 100;
  const absPer100Chars = (absolutists / Math.max(30, totalChars)) * 100;
  const epistemicHedgingDensity = round(
    clamp(28 + hedgePer100Chars * 26 - absPer100Chars * 14, 5, 96),
  );

  // 3. Information Compression & Structural Density (ID)
  const structures = countRegex(joined, STRUCTURAL_MARKERS);
  const fillers = countRegex(joined, EUPHEMISM_FILLERS);
  const uniqueBigrams = new Set<string>();
  const compactChars = joined.replace(/\s+/g, '');
  for (let i = 0; i < compactChars.length - 1; i += 1) {
    uniqueBigrams.add(compactChars.slice(i, i + 2));
  }
  const lexicalDiversity = compactChars.length > 2 ? uniqueBigrams.size / (compactChars.length - 1) : 0.6;
  const informationCompression = round(
    clamp(
      32 +
        lexicalDiversity * 45 +
        Math.min(18, (structures / cleanSamples.length) * 9) -
        Math.min(25, (fillers / clauseCount) * 40),
      15,
      98,
    ),
  );

  // 4. Pragmatic Directness Index (PDI)
  const directives = countRegex(joined, DIRECT_DIRECTIVES);
  const directiveRate = directives / clauseCount;
  const fillerRate = fillers / clauseCount;
  const pragmaticDirectness = round(
    clamp(46 + directiveRate * 58 - fillerRate * 48 + (conclusionFirstIndex - 50) * 0.25, 10, 99),
  );

  const compositeScore = round(
    0.3 * conclusionFirstIndex +
      0.2 * epistemicHedgingDensity +
      0.25 * informationCompression +
      0.25 * pragmaticDirectness,
  );

  const styleDescriptorsZh: string[] = [];
  if (conclusionFirstIndex >= 72) styleDescriptorsZh.push('高度结论前置（开门见山给出裁决，厌恶铺垫绕弯）');
  else if (conclusionFirstIndex <= 42) styleDescriptorsZh.push('脉络铺陈型（倾向先交代背景与前提再收敛结论）');
  else styleDescriptorsZh.push('平衡推进型（简短背景后切入核心判断）');

  if (pragmaticDirectness >= 75) styleDescriptorsZh.push('高语用直接度（指令与边界锋利，极少客套缓冲词）');
  else if (pragmaticDirectness <= 42) styleDescriptorsZh.push('协商缓冲型（重视关系留白与委婉修辞）');

  if (epistemicHedgingDensity >= 62) styleDescriptorsZh.push('强认识论限定（严格区分已知事实与条件假设）');
  else if (epistemicHedgingDensity <= 28) styleDescriptorsZh.push('高决断确定性表达（少用模棱两可限定词）');

  if (informationCompression >= 72) styleDescriptorsZh.push('高信息熵密度（结构化高压缩，排斥空洞套话）');

  // Extract concrete decision/preference sentences as episodic traces
  const extractedDecisionTraces = clauses
    .filter((clause) => clause.length >= 12 && clause.length <= 220 && /必须|不要|不接受|宁可|优先|先.*再|如果.*就|绝不|原则|标准|prefer|never|must|before/i.test(clause))
    .slice(0, 8)
    .map((clause, index) => {
      const tags: string[] = ['语料抽取'];
      if (/钱|费用|成本|预算|收费|token|price|cost/i.test(clause)) tags.push('成本与风险边界');
      if (/验证|证据|真实|数据|测试|benchmark|evidence/i.test(clause)) tags.push('证据门槛');
      if (/速度|立刻|先做|原型|迭代|fast|ship/i.test(clause)) tags.push('执行节奏');
      if (/专业|结构|直接|空话|套话/i.test(clause)) tags.push('表达审美');
      return {
        title: `语料判例 #${index + 1}：${clause.slice(0, 22)}${clause.length > 22 ? '…' : ''}`,
        context: '从个人真实输入语料中抽取的显式判断或行动准则',
        chosenAction: clause,
        rationale: clause,
        tags,
      };
    });

  return {
    conclusionFirstIndex,
    epistemicHedgingDensity,
    informationCompression,
    pragmaticDirectness,
    compositeScore,
    meanClauseChars,
    totalChars,
    sampleCount: cleanSamples.length,
    styleDescriptorsZh,
    extractedDecisionTraces,
  };
}
