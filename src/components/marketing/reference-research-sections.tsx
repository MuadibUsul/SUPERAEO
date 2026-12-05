import Link from "next/link";
import type { ReactNode } from "react";

import type { Locale } from "@/i18n/config";
import { getResearchCopy } from "@/i18n/research";
import { formatLimit, getPlan, getPlanCopy, getPlanStartHref, PLAN_ORDER, PUBLIC_PLAN_LIMITS } from "@/server/billing/plans";
import { AsciiSphere } from "./ascii-sphere";
import { AmbientAsciiField, AsciiDissolveSeam, RevealLine, TicketButton } from "./motion-primitives";
import { ReferenceLedgerInteractive } from "./reference-ledger-interactive";
import { ReferencePricingTicket, type PricingTicketPlan } from "./reference-pricing-ticket";
import { ReferenceShowcaseInteractive } from "./reference-showcase-interactive";
import { ReferenceVortexCanvas } from "./reference-vortex-canvas";
import { ReferenceWorkbenchIde } from "./reference-workbench-ide";
import closing from "./reference-close.module.css";
import styles from "./reference-research-sections.module.css";

const localized = {
  "zh-CN": {
    ledgerTitle: ["记录今天的回答。", "为下一次测量留一条基线。"],
    ledgerBody: "准备一个研究对象和想追踪的问题。Answerprint 会保存观察条件和原始回答，便于将来按相同条件比较。",
    ledgerCount: "可核验检查点",
    ledgerNote: "4 阶段 · 12 项记录",
    ledgerHeader: ["研究流程", "可追溯记录"],
    ledgerEnd: ["每次审计", "保留研究条件"],
    ledgerRows: [
      ["确定研究对象", "记录模型和参数", "固定问题并记录时间"],
      ["归类常见关联", "识别风险及竞品", "比较模型分歧"],
      ["回看原始结果", "核对样本边界", "确定优先问题"],
      ["保持条件一致", "复测或设对照组", "保存结果和依据"],
    ],
    featureTitle: ["从一次观察，", "找到值得做的下一步。"],
    featureIntro: "品牌、内容和研究团队可用同一组问题建立基线，按需补测、调整内容或复核证据。",
    features: [
      ["品牌监测", "逐个模型查看品牌在哪些问题里被提及、推荐或引用，定位值得补测的缺口。"],
      ["内容规划", "回看真实回答，找出用户会问的长尾问题和需要补全的资料，给下一轮更新排序。"],
      ["干预评估", "以相同设置复测，判断可见性是否变化。需要估计干预净效果时，用处理组和对照组。"],
      ["团队复核", "让同事从结论回到提问、回答和模型配置，或用可核验的脱敏报告分享授权结果。"],
    ],
    editorHeading: "研究工作台演示",
    workspaceTabs: ["研究", "证据"],
    files: "研究文件",
    terminal: "终端",
    editorStart: "开始认知审计",
    editorProtocol: "查看证据协议",
    editorFoot: ["设置观察条件", "对照样本"],
    showcaseTitle: "先看一张词图。再核对它的来源。",
    showcaseIntro: "下面的演示展示回答如何按语义分组。要判断结论能否复用，可查看研究标准和公开样本状态。",
    gallery: [["公开研究样本", "查看是否已有获准公开的样本。"], ["研究与证据标准", "了解如何采样、复测和界定结论。"]],
    pricingTitle: ["从免费审计开始。", "按研究规模升级。"],
    pricingNote: "选择方案，查看额度和开通方式",
    pricingDetails: "对比全部方案",
    planActions: { free: ["开始", "免费审计"], pro: ["专业版", "开通方式"], scale: ["规模版", "开通方式"] },
    planDisclosure: "免费版可直接注册。付费方案按 30 天购买。",
    faqTitle: "开始前常见问题",
    faq: [
      ["免费版能试到什么？", "创建一个项目，采集第一轮回答，在词图和证据抽屉核对结果，再用同一组问题复测。定价区展示当期额度。"],
      ["开始前要准备什么？", "选定品牌、网站、产品或人物，带上想让模型回答的几个问题。你可以在工作台整理问题并确认观察条件。"],
      ["怎样解读不同模型或不同时间的差异？", "用相同设置比较样本覆盖和回答。样本不足时保持方向性解读，要估计干预效果时使用对照组。"],
      ["能否给同事查看采样结果？", "组织成员按权限访问项目。经授权可分享脱敏报告，接收方可以核验签名、有效期和撤销状态。"],
      ["怎么买付费方案？", "在定价区选择专业版或规模版，查看当前开通方式。注册会先创建免费空间，便于团队验证研究流程。"],
    ],
    close: ["从问题开始。", "让回答可复测。"],
  },
  en: {
    ledgerTitle: ["Record today’s answers.", "Keep a baseline for the next study."],
    ledgerBody: "Bring a subject and the questions you want to track. Answerprint keeps the observation conditions and source answers available for a later comparison.",
    ledgerCount: "Verifiable checkpoints",
    ledgerNote: "4 phases · 12 records",
    ledgerHeader: ["Research process", "Traceable record"],
    ledgerEnd: ["Every audit", "Keep its conditions"],
    ledgerRows: [
      ["Set the subject", "Record models and settings", "Fix questions and record time"],
      ["Group associations", "Flag risks and competitors", "Compare model responses"],
      ["Read the source answers", "Review sample limits", "Choose the next question"],
      ["Keep conditions consistent", "Retest or use a control", "Keep the supporting record"],
    ],
    featureTitle: ["Take an observation", "to the next decision."],
    featureIntro: "Brand, content, and research teams can start from the same evidence and decide what to measure again, update, or review.",
    features: [
      ["Brand monitoring", "Compare mentions, recommendations, and citations model by model. Find the questions where your brand is missing and worth retesting."],
      ["Content planning", "Read the answers behind long-tail questions and missing details. Use that evidence to prioritize the next content update."],
      ["Intervention analysis", "Repeat the study under matching settings. Use treatment and control groups when you need to estimate the net effect of a change."],
      ["Team review", "Trace a finding to its question, answer, and settings. Share authorized results in a redacted, verifiable report."],
    ],
    editorHeading: "Research workspace demo",
    workspaceTabs: ["Research", "Evidence"],
    files: "Research files",
    terminal: "Terminal",
    editorStart: "Start a cognition audit",
    editorProtocol: "Read the evidence protocol",
    editorFoot: ["Observation conditions", "Comparable samples"],
    showcaseTitle: "Read a term map. Then check its source.",
    showcaseIntro: "The demo below shows how terms are grouped. Use the research standard and the published sample page to see how a finding can be checked.",
    gallery: [["Published study sample", "Check whether a sample is available for public review."], ["Methodology and evidence", "Read how Answerprint samples, retests, and qualifies findings."]],
    pricingTitle: ["Start with a free audit.", "Upgrade as your studies grow."],
    pricingNote: "Select a plan to see limits and how to start",
    pricingDetails: "Compare all plans",
    planActions: { free: ["Start", "Free audit"], pro: ["Pro", "Enrollment"], scale: ["Scale", "Enrollment"] },
    planDisclosure: "Start with Free or choose 30 days of paid access.",
    faqTitle: "Before you begin",
    faq: [
      ["What can I learn on Free?", "Start with one project. Collect a baseline, review the term map and source answers, then retest the questions. The pricing section lists the current limits."],
      ["What do I need before I start?", "Pick a brand, website, product, or person and a few questions you want the models to answer. Set and review the study conditions in the workspace."],
      ["How should I interpret a change?", "Compare like settings and check sample coverage. Treat small samples as directional. Use a control group when estimating the effect of an intervention."],
      ["Can teammates review the results?", "Organization members access projects under their permissions. Authorized redacted reports expose a verifiable signature, expiry, and revocation status."],
      ["How are paid plans activated?", "Select Pro or Scale under pricing to see the current enrollment route. Signup creates a Free workspace so your team can try the workflow first."],
    ],
    close: ["Ask a question.", "Measure it again."],
  },
} satisfies Record<Locale, {
  ledgerTitle: string[];
  ledgerBody: string;
  ledgerCount: string;
  ledgerNote: string;
  ledgerHeader: string[];
  ledgerEnd: string[];
  ledgerRows: string[][];
  featureTitle: string[];
  featureIntro: string;
  features: [string, string][];
  editorHeading: string;
  workspaceTabs: string[];
  files: string;
  terminal: string;
  editorStart: string;
  editorProtocol: string;
  editorFoot: string[];
  showcaseTitle: string;
  showcaseIntro: string;
  gallery: [string, string][];
  pricingTitle: string[];
  pricingNote: string;
  pricingDetails: string;
  planActions: Record<(typeof PLAN_ORDER)[number], [string, string]>;
  planDisclosure: string;
  faqTitle: string;
  faq: [string, string][];
  close: string[];
}>;

const workspaceFiles = [
  { key: "readme", name: "README.MD", folder: "research" as const, lines: {
    "zh-CN": ["# 一次审计的产物", "", "- 可复用的问题集与观察条件", "- 提及、推荐和引用的语义词图", "- 可回查的回答和来源记录"],
    en: ["# What an audit leaves you with", "", "- Reusable questions and observation settings", "- A term map of mentions, recommendations, and citations", "- Reviewable answers and source records"],
  } },
  { key: "protocol", name: "SAMPLE.PROTOCOL", folder: "research" as const, lines: {
    "zh-CN": ["# 采样协议示例", "", "对象 = 品牌、网站、产品或人物", "问题 = 有哪些适合跨团队协作的工具？", "配置 = 模型、参数和采样时间", "产物 = 原始回答与响应哈希"],
    en: ["# Example sampling protocol", "", "Subject = brand, website, product, or person", "Question = Which tools work well for cross-team collaboration?", "Settings = models, parameters, and sampling time", "Output = original answers and response hashes"],
  } },
  { key: "terms", name: "TERMS.MD", folder: "research" as const, lines: {
    "zh-CN": ["# 语义词图", "", "常见关联 / 应用场景 / 风险 / 竞品", "使用原始回答理解每个分组的上下文。"],
    en: ["# Semantic term map", "", "Associations / Use cases / Risks / Competitors", "Open the original answers for the context of each group."],
  } },
  { key: "trace", name: "EVIDENCE.MD", folder: "evidence" as const, lines: {
    "zh-CN": ["# 追溯一项发现", "", "发现 → 术语 → 原始回答 → 采样问题", "记录同时保留模型、设置与时间。"],
    en: ["# Trace a finding", "", "Finding → term → original answer → sampled question", "The record also keeps the model, settings, and time."],
  } },
  { key: "manifest", name: "REPORT.MANIFEST", folder: "evidence" as const, lines: {
    "zh-CN": ["# 可核验的公开报告", "", "范围 = 获准公开的脱敏摘要", "签名 = Ed25519", "核验 = 签名、有效期和撤销状态"],
    en: ["# Verifiable public report", "", "Scope = authorized redacted summary", "Signature = Ed25519", "Verification = signature, expiry, and revocation"],
  } },
  { key: "retest", name: "RETEST.MD", folder: "evidence" as const, lines: {
    "zh-CN": ["# 可复测的比较", "", "保持问题和观察设置相同。", "使用对照组估计干预的净效果。", "记录样本范围和不确定性。"],
    en: ["# A repeatable comparison", "", "Keep questions and observation settings the same.", "Use a control group to estimate the net effect of an intervention.", "Report sample limits and uncertainty."],
  } },
] as const;

const galleryPaths = ["benchmarks/sample", "methodology"] as const;

export function ReferenceResearchSections({ locale, semanticFigure }: { locale: Locale; semanticFigure: ReactNode }) {
  const copy = localized[locale];
  const research = getResearchCopy(locale);
  const plans = getPlanCopy(locale);

  const ideFiles = workspaceFiles.map((file) => ({
    key: file.key,
    name: file.name,
    folder: file.folder,
    lines: file.lines[locale],
  }));

  const ticketPlans: PricingTicketPlan[] = PLAN_ORDER.map((id) => {
    const plan = getPlan(id);
    const [actionLeft, actionRight] = copy.planActions[id];
    return {
      id,
      name: plans[id],
      priceDisplay: plan.priceUsd === null ? plans.contact : `$${plan.priceUsd}`,
      perMonth: plan.priceUsd === null ? "" : plans.perMonth,
      tagline: plans.taglines[id],
      href: getPlanStartHref(locale, id),
      actionLeft,
      actionRight,
      limits: PUBLIC_PLAN_LIMITS.map((key) => ({
        key,
        label: plans.limitLabels[key],
        value: formatLimit(plan.limits[key], locale),
      })),
    };
  });

  const [freeLeft, freeRight] = copy.planActions.free;

  return (
    <div className={styles.sections}>
      <ReferenceLedgerInteractive
        title={copy.ledgerTitle}
        body={copy.ledgerBody}
        countLabel={copy.ledgerCount}
        note={copy.ledgerNote}
        header={copy.ledgerHeader}
        end={copy.ledgerEnd}
        phases={research.steps.map(([title]) => title)}
        rows={copy.ledgerRows}
      />

      <AsciiDissolveSeam />
      <section id="research-features" className={styles.darkSection} aria-labelledby="research-features-heading">
        <AmbientAsciiField focused />
        <div className={`${styles.content} ${styles.features}`}>
          <div className={styles.featuresGrid}>
            <div className={styles.featuresLeft}>
              <div className={styles.featureIntro}>
                <h2 id="research-features-heading">
                  {copy.featureTitle.map((line, i) => (
                    <RevealLine key={line} delayMs={i * 90}>
                      {line}
                    </RevealLine>
                  ))}
                </h2>
                <p>{copy.featureIntro}</p>
              </div>
              <ul className={styles.featureList}>
                {copy.features.map(([title, description], index) => (
                  <li key={title}>
                    <span className={styles.featureIndex}>
                      {String(index + 1).padStart(3, "0")}
                    </span>
                    <h3>{title}</h3>
                    <p>{description}</p>
                  </li>
                ))}
              </ul>
            </div>
            <div className={styles.featuresRight}>
              <AsciiSphere locale={locale} />
            </div>
          </div>
        </div>
      </section>

      <AsciiDissolveSeam reverse />
      <section className={styles.repo} aria-label={copy.editorHeading}>
        <div className={styles.content}>
          <ReferenceWorkbenchIde
            locale={locale}
            heading={copy.editorHeading}
            tabs={copy.workspaceTabs}
            filesLabel={copy.files}
            terminalLabel={copy.terminal}
            startLabel={copy.editorStart}
            protocolLabel={copy.editorProtocol}
            foot={copy.editorFoot}
            files={ideFiles}
          />
        </div>
      </section>

      <AsciiDissolveSeam />
      <section id="research-evidence" className={styles.darkSection} aria-labelledby="research-showcase-heading">
        <AmbientAsciiField />
        <div className={`${styles.content} ${styles.showcase}`}>
          <div className={styles.showcaseIntro}>
            <h2 id="research-showcase-heading">
              <RevealLine>{copy.showcaseTitle}</RevealLine>
            </h2>
            <p>{copy.showcaseIntro}</p>
          </div>
          <div id="research-sample" className={styles.sample}>{semanticFigure}</div>
          <ReferenceShowcaseInteractive
            locale={locale}
            gallery={copy.gallery}
            paths={galleryPaths}
          />
        </div>
      </section>

      <AsciiDissolveSeam reverse />
      <section id="research-pricing" className={styles.pricing} aria-labelledby="research-pricing-heading">
        <div className={styles.content}>
          <div className={styles.pricingIntro}>
            <h2 id="research-pricing-heading">
              {copy.pricingTitle.map((line, i) => (
                <RevealLine key={line} delayMs={i * 90}>
                  {line}
                </RevealLine>
              ))}
            </h2>
            <div className={styles.pricingAnnotation}>
              <span className={styles.avatarStack} aria-hidden="true">
                {PLAN_ORDER.map((id, idx) => (
                  <i key={id} data-tier={idx} />
                ))}
              </span>
              <p>{copy.pricingNote}</p>
            </div>
          </div>
          <ReferencePricingTicket plans={ticketPlans} legend={copy.pricingNote} />
          <div className={styles.pricingFooter}>
            <p>{copy.planDisclosure}</p>
            <Link href={`/${locale}/pricing`} prefetch={false} className={styles.pricingLink}>{copy.pricingDetails}</Link>
          </div>
        </div>
      </section>

      <AsciiDissolveSeam />
      <section id="research-faq" className={styles.darkSection} aria-labelledby="research-faq-heading">
        <AmbientAsciiField />
        <div className={`${styles.content} ${styles.faq}`}>
          <div className={styles.faqIntro}>
            <h2 id="research-faq-heading">
              <RevealLine>{copy.faqTitle}</RevealLine>
            </h2>
            <div className={styles.faqCta}>
              <TicketButton
                href={getPlanStartHref(locale, "free")}
                left={freeLeft}
                right={freeRight}
                variant="paper"
                showSignal
              />
            </div>
          </div>
          <div className={styles.faqList}>
            {copy.faq.map(([question, answer], index) => (
              <details key={question} name="cip-research-faq" open={index === 0}>
                <summary>
                  <span className={styles.faqQuestion}>
                    <span className={styles.faqIndex}>Q.{String(index + 1).padStart(3, "0")}</span>
                    <span>{question}</span>
                  </span>
                  <i aria-hidden="true" />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className={closing.track} data-reference-close="" aria-labelledby="research-close-heading">
        <div className={closing.frame}>
          <div className={closing.rings} aria-hidden="true">
            <ReferenceVortexCanvas locale={locale} interactive={false} />
          </div>
          <div className={closing.paper} data-reference-eye="">
            <div className={closing.copy}>
              <h2 id="research-close-heading">{copy.close.join("\n")}</h2>
              <TicketButton
                href={getPlanStartHref(locale, "free")}
                left={freeLeft}
                right={freeRight}
                variant="dark"
                showSignal
              />
            </div>
          </div>
        </div>
      </section>
      <AsciiDissolveSeam reverse />
    </div>
  );
}
