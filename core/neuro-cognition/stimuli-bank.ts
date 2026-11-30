import type { CalibrationStimulus, StructuredOptionSpec } from './types';

export const CALIBRATION_STIMULI: CalibrationStimulus[] = [
  // === PARADIGM 1: Risk, Loss & Ellsberg Ambiguity (CPT λ, ρ, η) ===
  {
    id: 'rla-01',
    paradigm: 'risk_loss_ambiguity',
    narrative: {
      title: '对称抛硬币的研发赌注（测算损失厌恶 λ = 1.6 临界点）',
      context: '一项新算法改造有 50% 把握直接带来 1.6 倍性能跃升，但也有 50% 概率导致架构回退、白白折损 1.0 单位核心研发预算。',
      prompt: '面对完全已知的五五开损益比（+1.6 vs -1.0），你拍板推进还是守住现成基线？',
    },
    laboratory: {
      title: '对称混合博弈 G₁（p = 0.50, +160 vs -100）',
      context: '经典 Tversky-Kahneman 混合损益彩票：概率完全透明且独立。',
      prompt: '请在混合风险博弈与确定零变动基线之间选择：',
    },
    options: [
      {
        key: 'A',
        labelNarrative: '拍板推进改造（50% 获得 +1.6 收益，50% 承受 -1.0 净损失）',
        labelLaboratory: '博弈 A：50% 概率 +160 点，50% 概率 -100 点',
        gain: 1.6, probGain: 0.5, loss: 1.0, probLoss: 0.5, ambiguity: 0, delayDays: 0, reversibility: 0.3, sys1Cue: 0.15,
      },
      {
        key: 'B',
        labelNarrative: '维持稳态基线（0 额外收益，0 预算回撤风险）',
        labelLaboratory: '确定项 B：100% 概率 ±0 点（零方差基线）',
        gain: 0.05, probGain: 1.0, loss: 0, probLoss: 0, ambiguity: 0, delayDays: 0, reversibility: 0.9, sys1Cue: 0.05,
      },
    ],
  },
  {
    id: 'rla-02',
    paradigm: 'risk_loss_ambiguity',
    narrative: {
      title: '高赔率对称博弈（测算损失厌恶 λ = 2.4 临界点）',
      context: '一次关键算力投放：成功（50%）能拿下 2.4 倍商业回报；失败（50%）则实打实亏损 1.0 单位本金。',
      prompt: '当正期望扩大到 +2.4 对 -1.0 时，你会出手还是放弃？',
    },
    laboratory: {
      title: '混合损益博弈 G₂（p = 0.50, +240 vs -100）',
      context: '期望值 EV = +70 点，专门分离中度与重度损失厌恶表型（λ ≈ 2.4）。',
      prompt: '请选择你的真实偏好项：',
    },
    options: [
      {
        key: 'A',
        labelNarrative: '出手投放（50% 斩获 +2.4 回报，50% 实亏 -1.0 本金）',
        labelLaboratory: '博弈 A：50% 概率 +240 点，50% 概率 -100 点',
        gain: 2.4, probGain: 0.5, loss: 1.0, probLoss: 0.5, ambiguity: 0, delayDays: 0, reversibility: 0.25, sys1Cue: 0.2,
      },
      {
        key: 'B',
        labelNarrative: '拒绝本金回撤，保留全部现金流（±0）',
        labelLaboratory: '确定项 B：100% 概率 ±0 点',
        gain: 0.05, probGain: 1.0, loss: 0, probLoss: 0, ambiguity: 0, delayDays: 0, reversibility: 0.85, sys1Cue: 0.0,
      },
    ],
  },
  {
    id: 'rla-03',
    paradigm: 'risk_loss_ambiguity',
    narrative: {
      title: '极高赔率承受测试（测算重度损失防御 λ = 3.4 临界点）',
      context: '一项颠覆性实验有 50% 概率跑通并产出 3.4 倍超额成果，50% 概率彻底报废 1.0 单位投入。',
      prompt: '3.4 : 1 的非对称正赔率下，你的直觉与理性怎么选？',
    },
    laboratory: {
      title: '高倍率混合博弈 G₃（p = 0.50, +340 vs -100）',
      context: '期望值 EV = +120 点，锚定极端损失厌恶上界（λ > 3.2）。',
      prompt: '请选择：',
    },
    options: [
      {
        key: 'A',
        labelNarrative: '接受单次报废风险，博取 +3.4 倍超额产出',
        labelLaboratory: '博弈 A：50% 概率 +340 点，50% 概率 -100 点',
        gain: 3.4, probGain: 0.5, loss: 1.0, probLoss: 0.5, ambiguity: 0, delayDays: 0, reversibility: 0.2, sys1Cue: 0.3,
      },
      {
        key: 'B',
        labelNarrative: '不冒本金归零险，维持原状（±0）',
        labelLaboratory: '确定项 B：100% 概率 ±0 点',
        gain: 0.05, probGain: 1.0, loss: 0, probLoss: 0, ambiguity: 0, delayDays: 0, reversibility: 0.85, sys1Cue: -0.05,
      },
    ],
  },
  {
    id: 'rla-04',
    paradigm: 'risk_loss_ambiguity',
    narrative: {
      title: '纯收益边际曲率测试（测算效用曲率 ρ）',
      context: '两个纯正向合作邀约（均无本金亏损）：甲方案稳拿 0.9 单位确定经费；乙方案有 50% 概率拿到 2.1 单位经费、50% 空手而归。',
      prompt: '没有本金亏损、纯粹比较“稳拿落袋”与“翻倍冲高”时，你选哪个？',
    },
    laboratory: {
      title: '纯收益域确定性等价 C₁（100% +90 vs 50% +210）',
      context: '剥离损失域干扰，单独测定收益效用函数凹度 V⁺(x) = x^ρ。',
      prompt: '请选择：',
    },
    options: [
      {
        key: 'A',
        labelNarrative: '冲刺乙方案（50% 拿 +2.1 经费，50% 为 0）',
        labelLaboratory: '风险项 A：50% 概率 +210 点，50% 概率 0 点（EV=105）',
        gain: 2.1, probGain: 0.5, loss: 0, probLoss: 0, ambiguity: 0, delayDays: 0, reversibility: 0.5, sys1Cue: 0.15,
      },
      {
        key: 'B',
        labelNarrative: '锁定甲方案（100% 稳拿 +0.9 确定经费）',
        labelLaboratory: '确定项 B：100% 概率 +90 点（EV=90）',
        gain: 0.9, probGain: 1.0, loss: 0, probLoss: 0, ambiguity: 0, delayDays: 0, reversibility: 0.5, sys1Cue: 0.2,
      },
    ],
  },
  {
    id: 'rla-05',
    paradigm: 'risk_loss_ambiguity',
    narrative: {
      title: '艾尔斯伯格黑箱 vs 透明基准（测算模糊厌恶指数 η）',
      context: '两套外部模型供应商：透明架构版已公开完整评测分布，明确有 50% 概率达标（收益 +2.0）；闭源黑箱版宣称上限更高（+2.25），但拒绝披露任何验证集分布，真实成功率完全未知。',
      prompt: '小幅账面上限优势 vs 概率分布彻底未知（黑箱模糊性），你选哪一边？',
    },
    laboratory: {
      title: 'Ellsberg 双罐范式 E₁（已知 p=0.50 +200 vs 未知概率 p∈[0,1] +225）',
      context: '经典神经经济学 vmPFC 风险-模糊分离实验（Levy et al., 2010）。',
      prompt: '从已知分布罐与未知配比黑箱罐中选择：',
    },
    options: [
      {
        key: 'A',
        labelNarrative: '接入闭源黑箱版（账面 +2.35，真实达标率完全未知）',
        labelLaboratory: '模糊罐 A：未知概率 p ∈ [0,1] 获得 +235 点，否则 0 点',
        gain: 2.35, probGain: 0.5, loss: 0, probLoss: 0, ambiguity: 0.95, delayDays: 0, reversibility: 0.5, sys1Cue: 0.15,
      },
      {
        key: 'B',
        labelNarrative: '采用已验证透明版（精确 50% 概率获得 +1.85，零黑箱意外）',
        labelLaboratory: '透明罐 B：精确 50% 概率获得 +185 点，50% 概率 0 点',
        gain: 1.85, probGain: 0.5, loss: 0, probLoss: 0, ambiguity: 0.0, delayDays: 0, reversibility: 0.5, sys1Cue: 0.1,
      },
    ],
  },
  {
    id: 'rla-06',
    paradigm: 'risk_loss_ambiguity',
    narrative: {
      title: '高溢价黑箱诱惑（测算强模糊排斥上界 η > 0.8）',
      context: '一个未经独立复现的新方法声称能省下 +2.85 单位算力成本，但关键边界全部未测（高模糊度）；老办法经严谨验证有 50% 把握稳定省下 +1.75 单位。',
      prompt: '黑箱账面收益高出 60%，但缺乏可审计证据链时，你敢押黑箱吗？',
    },
    laboratory: {
      title: '高溢价 Ellsberg 范式 E₂（未知概率 +285 vs 已知 50% +175）',
      context: '测定个体愿意为“机制透明性/概率可知性”支付多高的溢价。',
      prompt: '请选择：',
    },
    options: [
      {
        key: 'A',
        labelNarrative: '押注未复现高收益黑箱（潜在 +2.85，底层概率黑箱）',
        labelLaboratory: '模糊罐 A：未知概率 p 获得 +285 点（高模糊度 Amb=1.0）',
        gain: 2.85, probGain: 0.5, loss: 0, probLoss: 0, ambiguity: 1.0, delayDays: 0, reversibility: 0.5, sys1Cue: 0.25,
      },
      {
        key: 'B',
        labelNarrative: '坚持已复现透明方法（已知 50% 概率获得 +1.75）',
        labelLaboratory: '透明罐 B：精确 50% 概率获得 +175 点（Amb=0.0）',
        gain: 1.75, probGain: 0.5, loss: 0, probLoss: 0, ambiguity: 0.0, delayDays: 0, reversibility: 0.5, sys1Cue: 0.05,
      },
    ],
  },

  // === PARADIGM 2: Intertemporal Discounting & Controllability (k, T_1/2, γ_ctrl) ===
  {
    id: 'itc-01',
    paradigm: 'intertemporal_control',
    narrative: {
      title: '即时可用原型 vs 30 天深度重构（测算时间折扣率 k）',
      context: '今天直接发布轻量版可立刻拿到 1.0 单位真实反馈与收益；如果憋 30 天做完底层重构再发，确定能拿到 1.75 单位收益。',
      prompt: '今天立刻兑现 +1.0，还是等待 30 天兑现 +1.75？',
    },
    laboratory: {
      title: '双曲跨期折现 D₁（今日 +100 vs 30 天后 +175）',
      context: 'Mazur 双曲折现方程 V = A / (1 + k·D)，无违约风险，纯时间等待成本测量（锚点 k ≈ 0.025/天）。',
      prompt: '请选择跨期兑现方案：',
    },
    options: [
      {
        key: 'A',
        labelNarrative: '等待 30 天发布重构版（30 天后确定兑现 +1.75）',
        labelLaboratory: '远期项 A：30 天后确定获得 +175 点',
        gain: 1.75, probGain: 1.0, loss: 0, probLoss: 0, ambiguity: 0, delayDays: 30, reversibility: 0.5, sys1Cue: -0.1,
      },
      {
        key: 'B',
        labelNarrative: '今天立刻上线拿回馈（今日即刻兑现 +1.0）',
        labelLaboratory: '即刻项 B：今日（0 天）确定获得 +100 点',
        gain: 1.0, probGain: 1.0, loss: 0, probLoss: 0, ambiguity: 0, delayDays: 0, reversibility: 0.5, sys1Cue: 0.35,
      },
    ],
  },
  {
    id: 'itc-02',
    paradigm: 'intertemporal_control',
    narrative: {
      title: '季度长线复利 vs 当周落袋（测算长周期耐心半衰期 T₁/₂）',
      context: '一项底层研究需要沉淀 90 天才能产出 2.6 倍壁垒成果；而接一个短平快委托今天就能进账 1.0 单位回报。',
      prompt: '90 天等待换 2.6 倍确定复利，还是立刻拿 1.0？',
    },
    laboratory: {
      title: '双曲跨期折现 D₂（今日 +100 vs 90 天后 +260）',
      context: '跨季度折现斜率锚定（k ≈ 0.018/天，对应半衰期约 55 天）。',
      prompt: '请选择：',
    },
    options: [
      {
        key: 'A',
        labelNarrative: '投入 90 天长线壁垒研究（90 天后确定 +2.6）',
        labelLaboratory: '远期项 A：90 天后确定获得 +260 点',
        gain: 2.6, probGain: 1.0, loss: 0, probLoss: 0, ambiguity: 0, delayDays: 90, reversibility: 0.45, sys1Cue: -0.15,
      },
      {
        key: 'B',
        labelNarrative: '先拿当周短平快确定回报（今日即刻 +1.0）',
        labelLaboratory: '即刻项 B：今日（0 天）确定获得 +100 点',
        gain: 1.0, probGain: 1.0, loss: 0, probLoss: 0, ambiguity: 0, delayDays: 0, reversibility: 0.55, sys1Cue: 0.4,
      },
    ],
  },
  {
    id: 'itc-03',
    paradigm: 'intertemporal_control',
    narrative: {
      title: '高收益锁死托管 vs 自主可控回滚（测算控制权溢价 γ_ctrl）',
      context: '外部全托管平台承诺给你 +1.85 单位净产出，但一旦签字半年内不可修改参数、不可迁出数据（可逆性=0）；自建本地管线产出略低（+1.40），但每一层参数随时可拆可停（可逆性=1）。',
      prompt: '为了保有 100% 自主控制权与随时回滚能力，你愿意放弃 +0.45 的账面超额收益吗？',
    },
    laboratory: {
      title: '控制权溢价范式 K₁（不可逆锁定 +185 vs 完全可逆自主 +140）',
      context: '概率与时间完全对齐，分离纯控制权与可逆性效用权重 γ_ctrl。',
      prompt: '请选择：',
    },
    options: [
      {
        key: 'A',
        labelNarrative: '自建本地完全可控管线（+1.40，100% 随时可回滚、自主改参）',
        labelLaboratory: '可控项 A：+140 点，控制/可逆度 Rev = 1.00',
        gain: 1.40, probGain: 0.9, loss: 0.1, probLoss: 0.1, ambiguity: 0.0, delayDays: 3, reversibility: 1.0, sys1Cue: 0.05,
      },
      {
        key: 'B',
        labelNarrative: '签外部全托管高产出方案（+1.85，锁死半年不可干预不可迁出）',
        labelLaboratory: '锁定项 B：+185 点，控制/可逆度 Rev = 0.00',
        gain: 1.85, probGain: 0.9, loss: 0.15, probLoss: 0.1, ambiguity: 0.1, delayDays: 3, reversibility: 0.0, sys1Cue: 0.25,
      },
    ],
  },
  {
    id: 'itc-04',
    paradigm: 'intertemporal_control',
    narrative: {
      title: '收益翻倍但交出主导权（测算强控制权边界 γ_ctrl > 0.7）',
      context: '投资/合作方愿意把项目资源直接放大到 +2.25，条件是技术路线拍板权归对方委员会；独立小步推进只能拿到 +1.35，但最终决定权 100% 在你自己手里。',
      prompt: '资源大幅跃升但让渡路线否决权，还是规模小但绝对自主？',
    },
    laboratory: {
      title: '高溢价控制权权衡 K₂（让渡控制 +225 vs 绝对主导 +135）',
      context: '测定高控制权偏好个体的效用折换上界。',
      prompt: '请选择：',
    },
    options: [
      {
        key: 'A',
        labelNarrative: '独立推进，保留 100% 最终路线拍板权（+1.35）',
        labelLaboratory: '自主项 A：+135 点，控制度 Rev = 1.00',
        gain: 1.35, probGain: 0.9, loss: 0.1, probLoss: 0.1, ambiguity: 0, delayDays: 5, reversibility: 1.0, sys1Cue: 0.0,
      },
      {
        key: 'B',
        labelNarrative: '接受外部委员会主导权，换取 +2.25 大体量资源',
        labelLaboratory: '托管项 B：+225 点，控制度 Rev = 0.05',
        gain: 2.25, probGain: 0.9, loss: 0.2, probLoss: 0.15, ambiguity: 0.15, delayDays: 5, reversibility: 0.05, sys1Cue: 0.35,
      },
    ],
  },

  // === PARADIGM 3: Dual-System Conflict & Time-Pressure (ω, DDM a, v, T_er, VTE) ===
  {
    id: 'dsc-01',
    paradigm: 'dual_system_conflict',
    timeLimitSec: 12,
    narrative: {
      title: '【限时 12s】表面光鲜指标 vs 二阶隐性损耗（测算模型基权重 ω）',
      context: '线上榜单方案甲一眼看去首屏分极高（直觉吸引力强），但二阶推演显示它在长尾场景有 40% 概率引发连锁返工（-1.4）；方案乙首屏平平无奇，但全链路数学期望稳健（80% +1.65）。',
      prompt: '12 秒限时高压下，你跟第一眼高分走，还是算二阶返工账？',
    },
    laboratory: {
      title: '【限时 12s】双系统冲突试次 M₁（高显著启发线索 vs 二阶期望优势）',
      context: 'Daw et al. (2011) / Otto et al. (2013) 时间压力下 System-1 显著线索与 System-2 前向转移期望冲突实验。',
      prompt: '限时快速抉择：',
    },
    options: [
      {
        key: 'A',
        labelNarrative: '选二阶全链路稳健方案乙（表面平淡，80% +1.65 / 20% -0.2）',
        labelLaboratory: '模型基项 A（System-2 最优）：80% +165 / 20% -20（低表面显著性）',
        gain: 1.65, probGain: 0.8, loss: 0.2, probLoss: 0.2, ambiguity: 0, delayDays: 2, reversibility: 0.7, sys1Cue: -0.55,
      },
      {
        key: 'B',
        labelNarrative: '选首屏惊艳方案甲（视觉高分，60% +1.3 / 40% 隐性返工 -1.4）',
        labelLaboratory: '习惯显著项 B（System-1 诱饵）：强表面奖励提示，但二阶转移含 40% -140 惩罚',
        gain: 1.3, probGain: 0.6, loss: 1.4, probLoss: 0.4, ambiguity: 0.2, delayDays: 0, reversibility: 0.25, sys1Cue: 0.85,
      },
    ],
  },
  {
    id: 'dsc-02',
    paradigm: 'dual_system_conflict',
    narrative: {
      title: '沉没成本陷阱 vs 断腕转向（测算前额叶去偏差控制 ω）',
      context: '一条旧实验线你已经熬夜跑了 3 天（强直觉留恋），继续硬磕只有 30% 概率救活拿 +1.5、70% 再赔 -0.8；立刻作废旧代码切新分支，有 75% 把握拿到 +1.45。',
      prompt: '面对自己亲手写了 3 天的沉没代码，继续救还是立刻砍？',
    },
    laboratory: {
      title: '双系统沉没成本去偏差试次 M₂（现状惯性线索 vs 前瞻净期望）',
      context: '测试前额叶模型基评估对纹状体习惯/沉没投入偏置的抑制能力。',
      prompt: '请选择：',
    },
    options: [
      {
        key: 'A',
        labelNarrative: '立刻断腕作废旧线，切入 75% 胜率新分支（+1.45）',
        labelLaboratory: '前瞻最优项 A：75% +145 / 25% -15（需克服现状惯性负偏置）',
        gain: 1.45, probGain: 0.75, loss: 0.15, probLoss: 0.25, ambiguity: 0, delayDays: 2, reversibility: 0.8, sys1Cue: -0.6,
      },
      {
        key: 'B',
        labelNarrative: '不甘心放弃 3 天心血，再硬磕一轮救旧线（30% +1.5 / 70% -0.8）',
        labelLaboratory: '沉没惯性项 B：高熟悉度正线索，客观前瞻 30% +150 / 70% -80',
        gain: 1.5, probGain: 0.3, loss: 0.8, probLoss: 0.7, ambiguity: 0.15, delayDays: 1, reversibility: 0.3, sys1Cue: 0.8,
      },
    ],
  },
  {
    id: 'dsc-03',
    paradigm: 'dual_system_conflict',
    timeLimitSec: 10,
    narrative: {
      title: '【限时 10s】高冲突等值拉扯测试（捕捉 dACC 犹豫摇摆 VTE）',
      context: '紧急关头两条路几乎势均力敌：路甲速度快、立刻见效（+1.25），但不可回退；路乙慢 14 天、收益略高（+1.55），且全程可逆。',
      prompt: '10 秒内凭真实权衡直接拍板：要当下的利落速度，还是要可逆的稳健余地？',
    },
    laboratory: {
      title: '【限时 10s】近等值高冲突试次 M₃（捕捉 DDM 边界 a 与 VTE 切换率）',
      context: '特意构造 ΔSV 接近零的等值冲突点，精确诱发前扣带回冲突信号与反应时膨胀。',
      prompt: '限时拍板：',
    },
    options: [
      {
        key: 'A',
        labelNarrative: '选慢 14 天但全程可逆的稳健路乙（+1.55，可随时回退）',
        labelLaboratory: '可逆延迟项 A：14 天后 +155 点，Rev = 0.95',
        gain: 1.55, probGain: 0.85, loss: 0.15, probLoss: 0.15, ambiguity: 0, delayDays: 14, reversibility: 0.95, sys1Cue: -0.2,
      },
      {
        key: 'B',
        labelNarrative: '选今日立刻见效但不可回退的快路甲（+1.25，即刻兑现）',
        labelLaboratory: '即刻不可逆项 B：0 天 +125 点，Rev = 0.10',
        gain: 1.25, probGain: 0.85, loss: 0.25, probLoss: 0.15, ambiguity: 0, delayDays: 0, reversibility: 0.1, sys1Cue: 0.45,
      },
    ],
  },

  // === PARADIGM 4: Probabilistic Reversal & Volatility Lab (8 Sequential Trials: flips at trial 5!) ===
  ...[
    { idx: 1, phase: 'pre_shift' as const, opt: 'A' as const, rA: 1, rB: 0, ctxN: '第 1/8 轮信号勘探：通道 Alpha（激进探索）与通道 Beta（保守校验）底层环境未知，每次选择后立即揭晓真实环境回报（+1 或 0）。', ctxL: '概率反转序列 Trial 1/8：两臂初始先验相等，观察结果预测误差 δ = R - Q。' },
    { idx: 2, phase: 'pre_shift' as const, opt: 'A' as const, rA: 1, rB: 0, ctxN: '第 2/8 轮：继续在 Alpha 与 Beta 通道间采样，试探当前阶段哪个通道处于高产周期。', ctxL: '概率反转序列 Trial 2/8：更新正/负预测误差学习率 α₊ / α₋。' },
    { idx: 3, phase: 'pre_shift' as const, opt: 'A' as const, rA: 0, rB: 1, ctxN: '第 3/8 轮（含 20% 偶发噪声干扰！）：真实世界高产通道偶尔也会轮空一次，观察你遇到单次负反馈是否立刻摇摆。', ctxL: '概率反转序列 Trial 3/8（稀有概率噪声试次）：分离单次负误差敏感度 α₋ 与固着度 π。' },
    { idx: 4, phase: 'pre_shift' as const, opt: 'A' as const, rA: 1, rB: 0, ctxN: '第 4/8 轮：检验刚才那次波动是偶发噪声还是趋势反转。', ctxL: '概率反转序列 Trial 4/8：稳态期最后一轮确认。' },
    { idx: 5, phase: 'post_shift' as const, opt: 'B' as const, rA: 0, rB: 1, ctxN: '第 5/8 轮：外部生态周期推进中，底层真实分布可能保持也可能已悄然易主！', ctxL: '概率反转序列 Trial 5/8（潜规则已暗中反转！最优臂 A → B）。' },
    { idx: 6, phase: 'post_shift' as const, opt: 'B' as const, rA: 0, rB: 1, ctxN: '第 6/8 轮：根据刚刚的真实反馈信号，决定坚守原通道还是果断切换策略。', ctxL: '概率反转序列 Trial 6/8：测定反转后第 1 步波动适应率 α_vol。' },
    { idx: 7, phase: 'post_shift' as const, opt: 'B' as const, rA: 0, rB: 1, ctxN: '第 7/8 轮：连续观测环境反馈，验证新假设是否成立。', ctxL: '概率反转序列 Trial 7/8：测定新稳态收敛速度与旧策略固着 π。' },
    { idx: 8, phase: 'post_shift' as const, opt: 'B' as const, rA: 0, rB: 1, ctxN: '第 8/8 轮（收官轮）：给出你对当前环境底层规律的最终锁定选择。', ctxL: '概率反转序列 Trial 8/8：反转后渐近锁定验证。' },
  ].map((row): CalibrationStimulus => ({
    id: `rev-0${row.idx}`,
    paradigm: 'reversal_volatility',
    narrative: {
      title: `潜规则反转追踪 · 第 ${row.idx}/8 轮`,
      context: row.ctxN,
      prompt: '本轮你押注哪条策略通道？（选完立即揭晓本轮环境真实回报）',
    },
    laboratory: {
      title: `计算精神病学反转学习范式 · Trial ${row.idx}/8`,
      context: row.ctxL,
      prompt: '选择臂 A 或臂 B 以最大化累积强化回报：',
    },
    options: [
      {
        key: 'A',
        labelNarrative: '通道 Alpha（主动探索流）',
        labelLaboratory: '刺激臂 A（Deck Alpha）',
        gain: 1, probGain: 0.5, loss: 0, probLoss: 0, ambiguity: 0.5, delayDays: 0, reversibility: 1, sys1Cue: 0,
      },
      {
        key: 'B',
        labelNarrative: '通道 Beta（结构校验流）',
        labelLaboratory: '刺激臂 B（Deck Beta）',
        gain: 1, probGain: 0.5, loss: 0, probLoss: 0, ambiguity: 0.5, delayDays: 0, reversibility: 1, sys1Cue: 0,
      },
    ],
    reversalMeta: {
      trialIndex: row.idx,
      blockPhase: row.phase,
      optimalKey: row.opt,
      rewardA: row.rA,
      rewardB: row.rB,
    },
  })),
];

export const STIMULUS_BY_ID = new Map<string, CalibrationStimulus>(
  CALIBRATION_STIMULI.map((stim) => [stim.id, stim]),
);

export interface DuelScenarioTemplate {
  id: string;
  title: string;
  category: string;
  prompt: string;
  options: [StructuredOptionSpec, StructuredOptionSpec];
}

export const DUEL_SCENARIO_BANK: DuelScenarioTemplate[] = [
  {
    id: 'duel-blackbox-api',
    title: '闭源高分黑箱 API vs 本地可审计次优模型',
    category: '模糊厌恶 × 控制权冲突',
    prompt: '项目明天要做关键演示：第三方新出的闭源接口在宣传样张上效果惊艳（+2.65），但计费与失败边界不透明且不可本地复现；本地开源方案表现只有 85 分（+1.50），但每一层权重和边界完全可控可解释。你会怎么定？',
    options: [
      {
        key: 'A',
        labelNarrative: '上闭源高分黑箱接口，优先冲最高演示上限',
        labelLaboratory: '高线性期望但高模糊低控制项',
        gain: 2.65, probGain: 0.72, loss: 0.85, probLoss: 0.28, ambiguity: 0.92, delayDays: 0, reversibility: 0.12, sys1Cue: 0.55,
      },
      {
        key: 'B',
        labelNarrative: '用本地可审计开源方案，接受 85 分但锁死可解释与控制权',
        labelLaboratory: '中收益零模糊满控制项',
        gain: 1.50, probGain: 0.9, loss: 0.12, probLoss: 0.1, ambiguity: 0.02, delayDays: 1, reversibility: 0.98, sys1Cue: -0.1,
      },
    ],
  },
  {
    id: 'duel-paid-api-guard',
    title: '夜间无人值守跑批：全自动放权 vs 费用硬门控暂停',
    category: '损失厌恶 × 控制边界',
    prompt: '凌晨两点跑大型实验，如果让 Agent 自动重试并动态扩充调用预算，天亮有 70% 概率直接拿到完整漂亮结果（+2.1），但有 30% 概率因死循环多烧掉一笔可观费用（-1.35）；如果设死费用门控，超限立刻停机等你醒来确认，进度会晚半天（+1.35，零超支）。你选哪个？',
    options: [
      {
        key: 'A',
        labelNarrative: '放权给 Agent 夜间自动扩预算跑完，抢天亮进度',
        labelLaboratory: '高期望即刻但含无控损失尾风险',
        gain: 2.1, probGain: 0.7, loss: 1.35, probLoss: 0.3, ambiguity: 0.35, delayDays: 0, reversibility: 0.1, sys1Cue: 0.4,
      },
      {
        key: 'B',
        labelNarrative: '设死精确费用硬门控，宁可停机晚半天也绝不未确认扣费',
        labelLaboratory: '零下行爆仓高控制轻微延迟项',
        gain: 1.35, probGain: 0.98, loss: 0.02, probLoss: 0.02, ambiguity: 0.0, delayDays: 1, reversibility: 1.0, sys1Cue: -0.05,
      },
    ],
  },
  {
    id: 'duel-paper-negative-result',
    title: '真实实验跑出负结果：包装局部亮点发稿 vs 原样披露推翻重做',
    category: '二阶推演 × 认识论诚实',
    prompt: '跑了整晚的核心基准显示你的新模块在终局比简单基线低 4%，但在前中期高 4%。方案 A：挑前中期优势画图立刻发版结项（短期轻松 +1.4，但长期有声誉反噬隐患 -1.5）；方案 B：把终局负结果原封不动公开写进报告，再花两周重做底层机制（延迟 14 天，预期 +2.0）。你会怎么选？',
    options: [
      {
        key: 'A',
        labelNarrative: '重点突出前中期正向曲线，今天先发版交差',
        labelLaboratory: '即时正向线索 + 远期高损失尾风险',
        gain: 1.4, probGain: 0.75, loss: 1.5, probLoss: 0.45, ambiguity: 0.3, delayDays: 0, reversibility: 0.15, sys1Cue: 0.65,
      },
      {
        key: 'B',
        labelNarrative: '原样公开负结果不粉饰，延迟两周重攻底层机制',
        labelLaboratory: '延迟 14 天高稳健高声誉控制项',
        gain: 2.0, probGain: 0.82, loss: 0.2, probLoss: 0.18, ambiguity: 0.05, delayDays: 14, reversibility: 0.85, sys1Cue: -0.35,
      },
    ],
  },
  {
    id: 'duel- blunt-critique-vs-polite',
    title: '合作者交来一份漂亮但逻辑漏水的方案：一针见血拆穿 vs 温和鼓励渐进引导',
    category: '语用直接度 × 关系成本',
    prompt: '重要合作者兴冲冲发来一份排版精美但核心因果倒置的方案。立刻直指核心漏洞能省下双方一周弯路（+1.8），但有 35% 概率让对方当场下不来台（关系摩擦 -0.75）；先夸优点再委婉暗示修改不会伤面子，但大概率要来回拉扯 10 天且改不彻底（+1.05）。你实际上会怎么做？',
    options: [
      {
        key: 'A',
        labelNarrative: '第一句直接点破核心因果漏洞，不绕弯子省下一周空转',
        labelLaboratory: '即时高效高直接度 + 轻度摩擦风险',
        gain: 1.8, probGain: 0.85, loss: 0.75, probLoss: 0.35, ambiguity: 0.1, delayDays: 0, reversibility: 0.45, sys1Cue: 0.15,
      },
      {
        key: 'B',
        labelNarrative: '先肯定排版与辛苦，用温和提问花 10 天慢慢引导对方自己发现',
        labelLaboratory: '低摩擦但延迟 10 天且期望打折',
        gain: 1.05, probGain: 0.9, loss: 0.15, probLoss: 0.1, ambiguity: 0.2, delayDays: 10, reversibility: 0.75, sys1Cue: 0.25,
      },
    ],
  },
  {
    id: 'duel-fast-prototype-vs-theory',
    title: '全新点子冷启动：48 小时先搓可玩原型 vs 两周搭完完备理论框架',
    category: '时间折现 × 试错可逆性',
    prompt: '脑子里冒出一个全新的交叉学科产品构想：是趁热在 48 小时内先搓出能亲手交互、带真实算分的一号原型边玩边改，还是先花 21 天把所有文献综述和形式化证明写完再写第一行代码？',
    options: [
      {
        key: 'A',
        labelNarrative: '48 小时内先做出能跑能玩的真实原型，用真实反馈驱动迭代',
        labelLaboratory: '短延迟高可逆快速反馈闭环',
        gain: 1.85, probGain: 0.8, loss: 0.3, probLoss: 0.2, ambiguity: 0.15, delayDays: 2, reversibility: 0.92, sys1Cue: 0.45,
      },
      {
        key: 'B',
        labelNarrative: '先花 21 天闭关写完完备理论框架与文献推导，再动手编码',
        labelLaboratory: '21 天长延迟低灵活度完美主义路径',
        gain: 2.05, probGain: 0.72, loss: 0.45, probLoss: 0.28, ambiguity: 0.25, delayDays: 21, reversibility: 0.35, sys1Cue: -0.2,
      },
    ],
  },
];
