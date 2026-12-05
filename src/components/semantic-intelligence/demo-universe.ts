import type { Locale } from "@/i18n/config";
import type { UniverseNode, UniverseType } from "./universe-adapter";

type DemoTerm = [english: string, chinese: string, strength: number];

const termsByType = {
  positive: [
    ["Developer platform", "开发者平台", 0.92],
    ["Fast integration", "快速集成", 0.84],
    ["Clear documentation", "文档清晰", 0.78],
    ["Reliable uptime", "稳定运行", 0.74],
    ["Open source", "开源", 0.70],
    ["Self-service", "自助接入", 0.52],
  ],
  opportunity: [
    ["Team collaboration", "团队协作", 0.66],
    ["Data pipelines", "数据管道", 0.64],
    ["Automation", "流程自动化", 0.62],
    ["Real-time sync", "实时同步", 0.58],
    ["Access control", "访问控制", 0.46],
    ["Migration", "系统迁移", 0.42],
  ],
  risk: [
    ["Name confusion", "名称混淆", 0.58],
    ["Unclear pricing", "定价不清晰", 0.50],
    ["Learning curve", "学习成本", 0.44],
    ["Enterprise readiness", "企业级交付", 0.38],
    ["Limited support", "支持范围有限", 0.34],
    ["Regional availability", "地区可用性", 0.32],
  ],
  competitor: [
    ["Incumbent suite", "主流套件", 0.44],
    ["All-in-one rival", "一体化平台", 0.40],
    ["Open-source rival", "开源替代方案", 0.38],
    ["Enterprise vendor", "企业服务商", 0.36],
    ["Lower-cost option", "低成本方案", 0.34],
    ["Legacy platform", "传统平台", 0.30],
  ],
} satisfies Partial<Record<UniverseType, DemoTerm[]>>;

export function demoUniverseNodes(locale: Locale): Pick<UniverseNode, "type" | "label" | "strength">[] {
  return (Object.keys(termsByType) as (keyof typeof termsByType)[]).flatMap((type) =>
    termsByType[type].map(([english, chinese, strength]) => ({
      type,
      label: locale === "zh-CN" ? chinese : english,
      strength,
    })),
  );
}
