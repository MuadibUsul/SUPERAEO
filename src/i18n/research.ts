import type { Locale } from "@/i18n/config";

const research = {
  "zh-CN": {
    pageTitle: "大模型答案可见性审计 · Answerprint",
    skip: "跳到主要内容",
    kicker: "大模型答案可见性研究",
    headline: ["你的品牌会出现在", "AI 的答案里吗？"],
    description: "把同一组问题交给多个模型，比较品牌在哪些回答里被提及、推荐或引用。看见差异，再打开原始回答核对。",
    start: "开始免费审计",
    methodology: "查看研究方法",
    scroll: "向下滚动探索",
    figure: {
      title: "认知星云",
      demo: "演示数据",
      sample: "公开词图",
      demoSubject: "示例品牌",
      terms: "查看代表术语",
      groups: ["语义关联", "应用场景", "潜在风险", "竞争关系"],
      demoCaption: "示例数据用于说明如何归类回答中的术语。位置仅表示语义分组。",
      sampleCaption: "术语源自模型抽样回答。位置表示语义分组，圆点大小表示语义引力。",
    },
    workflowLabel: "研究流程",
    workflowTitle: "从一次提问，到可复测的结论。",
    workflowBody: "先固定观察条件，再记录模型回答。每一步都留下材料，方便检查和复测。",
    steps: [
      ["采样", "记录问题、模型、参数和时间，按相同条件收集回答。"],
      ["理解", "按语义关系整理回答，查看关联、应用场景、风险和竞争。"],
      ["行动", "检查原始回答，为有证据支持的缺口确定下一步。"],
      ["验证", "复测或设置处理组和对照组。样本不足时，结论保留为方向性观察。"],
    ],
    evidenceLabel: "证据标准",
    evidenceTitle: "每个判断都有出处。",
    readStandard: "阅读证据标准",
    evidence: [
      ["回看原始回答", "保留问题、回答、模型参数、时间和响应哈希。"],
      ["读出模型分歧", "分别展示模型的回答，记录观察条件与样本边界。"],
      ["验证分享报告", "可分享的脱敏摘要支持 Ed25519 签名、到期和撤销。"],
    ],
    closeTitle: "从你的第一个研究问题开始。",
    closeBody: "选择一个研究对象，记录第一轮回答作为以后复测的基线。",
  },
  en: {
    pageTitle: "AI Answer Visibility Audit · Answerprint",
    skip: "Skip to main content",
    kicker: "AI answer visibility research",
    headline: ["Is your brand", "in AI answers?"],
    description: "Ask several models the same questions. See which answers mention, recommend, or cite your brand, then check the original responses.",
    start: "Start a free audit",
    methodology: "Read the methodology",
    scroll: "Scroll to dive in",
    figure: {
      title: "Cognition nebula",
      demo: "Demo data",
      sample: "Published term map",
      demoSubject: "Example entity",
      terms: "View example terms",
      groups: ["Associations", "Use cases", "Risks", "Competition"],
      demoCaption: "Illustrative data shows how terms are organized. Position represents semantic grouping.",
      sampleCaption: "Terms come from sampled model answers. Position shows the group, and dot size shows semantic gravity.",
    },
    workflowLabel: "Research process",
    workflowTitle: "From a question to a repeatable finding.",
    workflowBody: "Set the observation conditions, then record what the models say. Keep the source material at each step so someone can check or repeat the study.",
    steps: [
      ["Sample", "Record the questions, models, settings, and time, then collect answers under consistent conditions."],
      ["Understand", "Group the answers by association, use case, risk, and competition."],
      ["Act", "Inspect the original answers and decide what to address where the evidence supports it."],
      ["Validate", "Retest or compare treatment and control groups. With limited evidence, keep findings directional."],
    ],
    evidenceLabel: "Evidence standard",
    evidenceTitle: "Every finding has a source.",
    readStandard: "Read the evidence standard",
    evidence: [
      ["Revisit the original answers", "Keep questions, answers, model settings, timestamps, and response hashes."],
      ["See where models disagree", "Show each model’s answers alongside its observation conditions and sample limits."],
      ["Verify a shared report", "Share redacted summaries with Ed25519 signatures, expiry, and revocation."],
    ],
    closeTitle: "Start with your first research question.",
    closeBody: "Choose a subject and collect an initial set of answers as a baseline for future tests.",
  },
};

export type ResearchFigureCopy = (typeof research)[Locale]["figure"];

export function getResearchCopy(locale: Locale) {
  return research[locale];
}
