import Link from "next/link";

import type { Locale } from "@/i18n/config";
import { PublicIntro, PublicPage, PublicRows } from "./public-page";
import styles from "./public-page.module.css";

type Kind = "methodology" | "security" | "privacy" | "terms" | "refunds" | "changelog" | "benchmarks" | "case-studies";

const content: Record<Kind, Record<Locale, { title: string; intro: string; sections: Array<{ title: string; body: string }> }>> = {
  methodology: {
    "zh-CN": { title: "方法论与限制", intro: "Answerprint 观察指定模型在指定问题、参数和时间下的抽样回答；它不读取模型内部状态，也不把单次回答当作事实。", sections: [
      { title: "证据等级", body: "少于 20 条回答时，证据不足。达到 20 条后，可给出方向性判断。多模型交叉支持要求至少两个模型，且每个参与模型至少有 20 条回答。" },
      { title: "事实与来源", body: "链接可达只表示来源存在。来源类别和机器判断不等于独立事实认证；关键事实应回到一手资料或人工复核。" },
      { title: "准实验", body: "处理/对照结果使用问题级聚合、分层随机分组和差分估计。未预注册、未达功效或配置发生变化时只报告方向性结果。" },
      { title: "已知限制", body: "模型输出具有随机性，并受模型版本、地区、时间、提示语和供应商策略影响；任何报告都是有时间边界的抽样快照。" },
    ] },
    en: { title: "Methodology and limitations", intro: "Answerprint observes sampled answers from specified models, questions, settings, and times. It does not inspect hidden model state or treat one answer as fact.", sections: [
      { title: "Evidence grades", body: "Fewer than 20 answers yields insufficient evidence. A total of 20 answers meets the directional threshold. Cross-model corroboration requires at least two models, each contributing at least 20 answers." },
      { title: "Facts and sources", body: "A reachable link proves only that a source exists. Source class and machine-assessed support are not independent certification of truth." },
      { title: "Quasi-experiments", body: "Treatment and control results use question-level aggregation, seeded stratified assignment, and difference estimates. Preregistration, sample size, configuration stability, and failure rates determine whether results can advance beyond a directional estimate." },
      { title: "Known limits", body: "Outputs vary with model version, geography, time, prompts, and provider policy. Every report is a time-bounded sample." },
    ] },
  },
  security: {
    "zh-CN": { title: "安全说明", intro: "安全声明仅描述本产品实现的控制，不声称已获得 SOC 2 或 ISO 认证。", sections: [{ title: "访问控制", body: "客户数据按组织和项目隔离；私有证据接口需要有效会话，公开分享使用不可猜测、可撤销、限时令牌。" }, { title: "密钥与完整性", body: "Provider 密钥加密保存。公开报告使用 Ed25519 签名和 SHA-256 清单哈希，签名私钥来自部署密钥系统。" }, { title: "外部抓取", body: "来源核验限制协议、重定向、响应大小和超时，并阻止私网、环回、链路本地与云元数据地址。" }] },
    en: { title: "Security", intro: "These controls describe the product implementation. Answerprint does not claim SOC 2 or ISO certification.", sections: [{ title: "Access control", body: "Customer data is scoped by organization and project. Private evidence requires a session; public shares use unguessable, revocable, time-limited tokens." }, { title: "Keys and integrity", body: "Provider credentials are encrypted. Public reports use Ed25519 signatures and SHA-256 manifest hashes." }, { title: "Outbound verification", body: "Source checks restrict protocols, redirects, size, and time while blocking private, loopback, link-local, and cloud metadata addresses." }] },
  },
  privacy: {
    "zh-CN": {
      title: "隐私政策与数据保留",
      intro: "Answerprint（answerprint.dev）由 Mosiken LLC（数据控制方，注册办公地址：30 N Gould St Ste R, Sheridan, WY 82801, USA；联系邮箱：contact@mosiken.org）运营。本政策说明我们如何收集、使用、共享、保留和保护您的数据。",
      sections: [
        { title: "数据控制方与联系方式", body: "数据控制方为 Mosiken LLC（Wyoming Filing ID: 2026-002137028），注册办公地址为 30 N Gould St Ste R, Sheridan, WY 82801, USA。如有任何隐私问题或权利请求，请联系 contact@mosiken.org。" },
        { title: "收集的数据类型", body: "我们收集您提供的账户与联系信息（如邮箱地址和组织名称）、您在运行审计时提交的问题与必要上下文、生成的模型回答与来源快照、系统安全与审计日志，以及由支付处理方返回的订单和订阅状态元数据。Mosiken LLC 不存储您的完整银行卡号或支付卡安全码。" },
        { title: "处理目的", body: "我们使用上述数据来提供并运行 Answerprint 服务、向配置的模型供应商发送审计问题以生成报告、维护账户认证与权限隔离、处理直接网站订单与订阅交付，以及保障平台安全与防止滥用。" },
        { title: "数据共享与第三方处理方", body: "运行审计会把用户提供的问题和必要上下文发送给配置的模型供应商。对于网站直接订单，我们的线上经销商与记录商户（Merchant of Record）Paddle.com 作为支付处理方处理付款、税务与账单合规。我们仅在提供服务所必需的范围内与基础架构及模型服务提供方共享数据，不出售个人数据。" },
        { title: "默认保留与删除", body: "原始回答与来源快照保留 180 天，审计日志保留 365 天，报告和派生快照保留至项目删除。项目删除后立即停止访问，并在 30 天内完成主存储删除；备份按 7 天生命周期淘汰。" },
        { title: "公开分享", body: "公开验证页只包含脱敏摘要和完整性数据，不公开完整 prompt、客户上下文、完整回答或网页快照。" },
        { title: "安全措施与 Cookie / 本地存储", body: "Provider 密钥加密保存，客户数据按组织和项目隔离，公开报告使用 Ed25519 签名与 SHA-256 清单哈希。本网站使用必要的 Cookie 与本地存储（如会话令牌与语言偏好）以维持登录状态和基本功能。" },
        { title: "您的权利", body: "在适用法律允许的范围内，您有权访问、更正、删除您的个人数据，或对特定处理提出限制或异议。如需行使相关权利，请发送邮件至 contact@mosiken.org。" },
      ],
    },
    en: {
      title: "Privacy policy and data retention",
      intro: "Answerprint (answerprint.dev) is operated by Mosiken LLC (data controller, Registered Office: 30 N Gould St Ste R, Sheridan, WY 82801, USA; email: contact@mosiken.org). This policy explains what data we collect, how we use and share it, and how long we retain it.",
      sections: [
        { title: "Data controller and contact", body: "The data controller is Mosiken LLC (Wyoming Filing ID: 2026-002137028), Registered Office: 30 N Gould St Ste R, Sheridan, WY 82801, USA. For privacy inquiries or rights requests, contact contact@mosiken.org." },
        { title: "Data collected", body: "We collect account and contact details (such as email address and organization name), audit inputs (submitted questions and necessary context), sampled model responses and source snapshots, security and audit logs, and order or subscription status metadata. Mosiken LLC does not store full payment card numbers." },
        { title: "Purposes of processing", body: "We process data to operate Answerprint, run AI answer visibility audits, maintain account authentication and project isolation, fulfill direct website orders and subscriptions, and protect service security and integrity." },
        { title: "Data sharing and payment processing", body: "Running an audit sends submitted questions and necessary context to configured model providers. For direct website purchases, payments, tax calculation, and order fulfillment are processed by Paddle.com as our Merchant of Record and payment processor. We also use essential infrastructure sub-processors to host and operate the service. We do not sell personal data." },
        { title: "Default retention and deletion", body: "Raw answers and source snapshots are retained for 180 days, audit logs for 365 days, and reports until project deletion. Access stops immediately after project deletion; primary storage is removed within 30 days and backups expire after 7 days." },
        { title: "Public sharing", body: "Verification pages expose a redacted manifest, not full prompts, customer context, full answers, or archived pages." },
        { title: "Security and cookies / storage", body: "Provider credentials are encrypted, customer data is scoped by organization and project, and public reports use Ed25519 signatures and SHA-256 manifest hashes. We use essential cookies and browser storage for session authentication and locale preferences." },
        { title: "Your rights", body: "Depending on your jurisdiction, you may request access to, correction of, deletion of, or restriction/objection to processing of your personal data by emailing contact@mosiken.org." },
      ],
    },
  },
  terms: {
    "zh-CN": {
      title: "服务条款",
      intro: "本服务条款适用于您对 Answerprint（answerprint.dev）的访问与使用。本服务由 Mosiken LLC（Wyoming Filing ID: 2026-002137028；注册办公地址：30 N Gould St Ste R, Sheridan, WY 82801, USA；联系邮箱：contact@mosiken.org）运营。",
      sections: [
        { title: "服务说明与账户", body: "Answerprint 提供基于指定模型、问题与时间的 AI 答案可见性抽样与证据追溯工具。您须对账户凭证安全及在您账户下提交的审计内容与合法合规性负责，不得将本服务用于违法、侵权或破坏系统安全的用途。" },
        { title: "订单处理与记录商户（Paddle.com）", body: "网站直接购买的付费方案均由我们的线上经销商 Paddle.com 处理。英文原文声明如下：Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all our orders. Paddle provides all customer service inquiries and handles returns." },
        { title: "订阅、退款与取消", body: "付费方案的价格与额度以定价页面为准。所有通过 Paddle 进行的网站直接购买均适用我们的 30 天退款保证，详情请参阅退款政策页面（/zh-CN/refunds）。" },
        { title: "知识产权与客户数据", body: "Answerprint 平台软件、界面与方法论相关权利归 Mosiken LLC 或其许可方所有。您保留对您提交的问题、项目配置及导出报告内容的所有权，并授权我们在提供服务所必需的范围内处理上述数据。" },
        { title: "免责声明与责任限制", body: "第三方 AI 模型输出具有随机性且受模型版本与供应商策略影响，Answerprint 按“现状”提供抽样观察结果，不构成对特定商业结果或模型事实准确性的保证。在适用法律允许的最大范围内，Mosiken LLC 不对任何间接、附带或后果性损害承担责任。" },
        { title: "适用法律与联系", body: "本条款受美国怀俄明州（State of Wyoming, USA）法律管辖并依其解释（不适用冲突法原则）。如有任何疑问，请联系 contact@mosiken.org。" },
      ],
    },
    en: {
      title: "Terms of service",
      intro: "These Terms of Service govern your access to and use of Answerprint (answerprint.dev), operated by Mosiken LLC (Wyoming Filing ID: 2026-002137028; Registered Office: 30 N Gould St Ste R, Sheridan, WY 82801, USA; email: contact@mosiken.org).",
      sections: [
        { title: "Service scope and accounts", body: "Answerprint provides AI answer visibility sampling and evidence-tracing tools across specified models, questions, and timeframes. You are responsible for safeguarding your account credentials and ensuring that your submitted prompts and use of the service comply with applicable laws." },
        { title: "Merchant of Record (Paddle.com)", body: "Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all our orders. Paddle provides all customer service inquiries and handles returns." },
        { title: "Plans and refunds", body: "Plan limits and pricing are listed on the pricing page. Direct website purchases via Paddle are covered by our 30-day money-back guarantee as described in our Refunds policy (/en/refunds)." },
        { title: "Intellectual property and customer data", body: "Mosiken LLC and its licensors retain all rights in the Answerprint platform, software, and documentation. You retain ownership of your submitted questions, project data, and exported reports, and grant us a limited license to process them solely to deliver the service." },
        { title: "Disclaimers and limitation of liability", body: "Third-party AI model outputs are stochastic and vary by model version and provider policy. Answerprint is provided on an as-is basis as a time-bounded sampling tool. To the maximum extent permitted by law, Mosiken LLC is not liable for indirect, incidental, or consequential damages." },
        { title: "Governing law and contact", body: "These Terms are governed by the laws of the State of Wyoming, USA, without regard to conflict-of-law principles. Questions may be sent to contact@mosiken.org." },
      ],
    },
  },
  refunds: {
    "zh-CN": {
      title: "退款政策",
      intro: "Mosiken LLC 为通过 Paddle.com 在 answerprint.dev 直接购买的付费方案提供透明、友好的退款保障（联系邮箱：contact@mosiken.org；注册办公地址：30 N Gould St Ste R, Sheridan, WY 82801, USA）。",
      sections: [
        { title: "30 天退款保证", body: "对于通过 Paddle 在本网站直接购买的所有订单，自购买之日起 30 天内，您可申请全额退款，无需说明复杂理由。" },
        { title: "如何申请退款", body: "请访问 Paddle 买家支持门户 https://paddle.net 提交退款申请。您也可以发送邮件至 contact@mosiken.org 并附上您的订单号或购买邮箱，我们将协助您与 Paddle 对接处理。" },
        { title: "法定消费者权利不受影响", body: "本政策不会削弱或影响您在适用法律下享有的任何法定消费者权利，包括但不限于所购数字服务与描述不符、存在缺陷或不具备约定适用性的情形。" },
        { title: "应用商店内购说明", body: "如果您是通过 Apple App Store 或 Google Play 进行的应用内购买（如适用），相关退款需遵循各自应用商店的退款规则，不由 Paddle 处理。" },
      ],
    },
    en: {
      title: "Refund policy",
      intro: "Mosiken LLC provides a straightforward refund policy for direct website purchases on answerprint.dev processed through Paddle.com (contact: contact@mosiken.org; Registered Office: 30 N Gould St Ste R, Sheridan, WY 82801, USA).",
      sections: [
        { title: "30-day money-back guarantee", body: "All direct website purchases processed through Paddle are covered by a 30-day money-back guarantee from the date of purchase." },
        { title: "How to request a refund", body: "Buyers can request a refund directly through Paddle at https://paddle.net. You may also contact contact@mosiken.org with your order reference if you need assistance." },
        { title: "Statutory consumer rights", body: "Nothing in this policy affects your mandatory statutory consumer rights under applicable law, including rights relating to digital services or goods that do not match their description, are defective, or are not fit for purpose." },
        { title: "App Store and Google Play purchases", body: "Any in-app purchases made through the Apple App Store or Google Play (where applicable) are governed by the refund policies of Apple or Google rather than Paddle." },
      ],
    },
  },
  changelog: {
    "zh-CN": { title: "方法变更记录", intro: "影响指标解释、证据等级或实验结论的变更会在这里公开。", sections: [{ title: "2026-09-09 · Evidence v1", body: "新增结构化证据链、样本门槛、来源快照、签名验证和准实验限制；历史报告标记为证据不完整。" }] },
    en: { title: "Method changelog", intro: "Changes that affect metrics, evidence grades, or experimental conclusions are published here.", sections: [{ title: "2026-09-09 · Evidence v1", body: "Added structured provenance, sample gates, source snapshots, signed verification, and quasi-experiment constraints. Legacy reports are marked incomplete." }] },
  },
  benchmarks: {
    "zh-CN": { title: "公开基准", intro: "目前没有满足发布标准的公开基准。", sections: [{ title: "发布门槛", body: "只有具备真实数据集、标注协议、复核人信息、版本化结果和可下载证据包时才会发布；不会用演示数据冒充评测结果。" }] },
    en: { title: "Public benchmarks", intro: "No benchmark currently meets the publication standard.", sections: [{ title: "Publication gate", body: "A benchmark is published only with a real dataset, labeling protocol, reviewer disclosure, versioned results, and downloadable evidence bundle. Demo data is never presented as evaluation evidence." }] },
  },
  "case-studies": {
    "zh-CN": { title: "可验证案例", intro: "目前没有公开、已授权且附签名证据清单的客户案例。", sections: [{ title: "发布原则", body: "案例必须取得客户授权、说明时间范围与样本限制，并链接到可验证报告。Logo、评价和结果数字不会在无法核实时出现。" }] },
    en: { title: "Verifiable case studies", intro: "There are currently no public customer cases with consent and a signed evidence manifest.", sections: [{ title: "Publication rule", body: "Cases require customer consent, disclosed time and sampling limits, and a verifiable report. Logos, testimonials, and outcome figures remain hidden until substantiated." }] },
  },
};

const trustLinks: Array<[Kind, string, string]> = [
  ["methodology", "方法论", "Methodology"],
  ["security", "安全", "Security"],
  ["privacy", "隐私", "Privacy"],
  ["terms", "服务条款", "Terms"],
  ["refunds", "退款政策", "Refunds"],
  ["changelog", "变更记录", "Changelog"],
  ["benchmarks", "基准", "Benchmarks"],
  ["case-studies", "案例", "Case studies"],
];

export function TrustPage({ locale, kind }: { locale: Locale; kind: Kind }) {
  const copy = content[kind][locale];
  const zh = locale === "zh-CN";
  const centerLabel = zh ? "信任中心" : "Trust center";

  return (
    <PublicPage locale={locale} page={kind} showPrimaryCta={false}>
      <div className={styles.trust}>
        <PublicIntro title={copy.title} body={copy.intro} label={kind === "methodology" ? (zh ? "证据协议 v1" : "Evidence protocol v1") : undefined} />
        <nav aria-label={centerLabel} className={styles.trustNav}>
          <p className={styles.label}>{centerLabel}</p>
          <ul>
            {trustLinks.map(([id, zhLabel, enLabel]) => (
              <li key={id}>
                <Link href={`/${locale}/${id}`} prefetch={false} aria-current={id === kind ? "page" : undefined}>
                  {zh ? zhLabel : enLabel}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <PublicRows items={copy.sections} />
      </div>
    </PublicPage>
  );
}
