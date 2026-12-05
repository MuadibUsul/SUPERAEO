"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, Check, Globe2, Loader2, PackageCheck, UserRound } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { buildAuditNamePreview, detectAuditLanguage, getComparisonCategory, parseComparisonNames } from "@/components/project/project-form-helpers";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { cn } from "@/lib/utils";

type EntityType = "BRAND" | "PERSON" | "WEBSITE" | "PRODUCT";
type WizardLocale = "zh-CN" | "en";
type SubmissionError = { message: string; requiresCheck?: boolean };

const entityTypes: { key: EntityType; icon: typeof Building2 }[] = [
  { key: "BRAND", icon: Building2 },
  { key: "PERSON", icon: UserRound },
  { key: "WEBSITE", icon: Globe2 },
  { key: "PRODUCT", icon: PackageCheck },
];

export function ProjectForm({ locale = "zh-CN" }: { locale?: string }) {
  const safeLocale: Locale = locale === "en" ? "en" : "zh-CN";
  const dictionary = getDictionary(safeLocale);
  const copy = dictionary.projectWizard;
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [entityType, setEntityType] = useState<EntityType>("BRAND");
  const [projectName, setProjectName] = useState("");
  const [subjectName, setSubjectName] = useState("");
  const [domain, setDomain] = useState("");
  const [industry, setIndustry] = useState("");
  const [targetMarket, setTargetMarket] = useState("");
  const [desiredUnderstanding, setDesiredUnderstanding] = useState("");
  // Audit language follows what the user types (auto-detected) until they
  // explicitly override it.
  const [languageOverride, setLanguageOverride] = useState<string | null>(null);
  const [competitors, setCompetitors] = useState("");
  const [formError, setFormError] = useState<SubmissionError | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdProjectId, setCreatedProjectId] = useState<string | null>(null);
  const submissionPending = useRef(false);
  const requiresCheck = formError?.requiresCheck === true;
  const inputsLocked = isSubmitting || requiresCheck || createdProjectId !== null;
  const zh = safeLocale === "zh-CN";
  const projectsPath = `/${safeLocale}/app/projects`;
  const createUnconfirmed = zh
    ? "暂时无法确认项目是否已保存。请先到项目列表查看，再决定是否重新创建。"
    : "Could not confirm that the project was saved. Check your projects before creating it again.";
  const startError = zh
    ? "项目已保存，但采样启动请求被拒绝。你可以重试或打开项目。"
    : "The project was saved, but the sampling request was rejected. Retry or open the project.";
  const startUnconfirmed = zh
    ? "项目已保存，暂时无法确认采样是否已启动。请打开项目查看采样状态。"
    : "The project was saved. Open it to check whether sampling started.";

  const detectedLanguage = useMemo(
    () => detectAuditLanguage([subjectName, industry, targetMarket, desiredUnderstanding].join(" "), safeLocale),
    [subjectName, industry, targetMarket, desiredUnderstanding, safeLocale],
  );
  const language = languageOverride ?? detectedLanguage;

  const contextConfig = getEntityContextConfig(safeLocale, entityType, copy);
  const requiresWebsite = entityType === "WEBSITE";
  const generatedProjectName = generateProjectNamePreview(subjectName.trim(), language, copy);
  const comparisonCategory = getComparisonCategory(entityType);

  const canContinue = useMemo(() => {
    if (step === 0) return true;
    if (step === 1) {
      const hasCoreContext =
        subjectName.trim().length > 0 &&
        industry.trim().length > 0 &&
        targetMarket.trim().length > 0;
      return requiresWebsite ? hasCoreContext && domain.trim().length > 0 : hasCoreContext;
    }

    return subjectName.trim().length > 0;
  }, [domain, industry, requiresWebsite, step, subjectName, targetMarket]);

  async function createProject(): Promise<string | null> {
    const comparisonInputs = parseComparisonNames(competitors).map((name) => ({
      name,
      domain: "",
      category: comparisonCategory,
    }));

    const response = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entityType,
        name: projectName.trim(),
        subjectName: subjectName.trim(),
        websiteUrl: domain.trim(),
        category: industry.trim(),
        market: targetMarket.trim() || desiredUnderstanding.trim() || industry.trim(),
        comparisons: comparisonInputs,

        // Legacy aliases accepted by older API consumers.
        brandName: subjectName.trim(),
        domain: domain.trim(),
        industry: industry.trim(),
        targetMarket: targetMarket.trim() || desiredUnderstanding.trim() || industry.trim(),
        desiredUnderstanding: desiredUnderstanding.trim(),
        language,
        competitors: comparisonInputs,
      }),
    });
    const payload = await response.json().catch(() => null);
    if (response.status === 201 && typeof payload?.project?.id === "string" && payload.project.id.trim()) {
      return payload.project.id;
    }
    const error = getRejectedRequestError(response, payload);
    setFormError(error ? { message: error } : { message: createUnconfirmed, requiresCheck: true });
    return null;
  }

  async function submit() {
    if (submissionPending.current || requiresCheck) return;
    submissionPending.current = true;
    setFormError(null);
    setIsSubmitting(true);
    let projectId = createdProjectId;
    let navigating = false;
    try {
      if (projectId) {
        const statusResponse = await fetch(`/api/projects/${projectId}/diagnosis/status`, { cache: "no-store" });
        const status = await statusResponse.json().catch(() => null);
        if (statusResponse.ok && (typeof status?.job?.id === "string" || typeof status?.latestRun?.id === "string")) {
          router.push(`${projectsPath}/${projectId}/runs`);
          navigating = true;
          return;
        }
        if (!statusResponse.ok || status?.job !== null || status?.latestRun !== null) {
          setFormError({ message: startUnconfirmed, requiresCheck: true });
          return;
        }
      } else {
        projectId = await createProject();
        if (!projectId) return;
        setCreatedProjectId(projectId);
      }
      const diagnosis = await fetch(`/api/projects/${projectId}/diagnosis/start`, { method: "POST" });
      const payload = await diagnosis.json().catch(() => null);
      if (diagnosis.status !== 202 || typeof payload?.job?.id !== "string" || !payload.job.id.trim()) {
        const error = getRejectedRequestError(diagnosis, payload);
        setFormError(error ? { message: `${startError} ${error}` } : { message: startUnconfirmed, requiresCheck: true });
        return;
      }
      router.push(`${projectsPath}/${projectId}/dashboard`);
      navigating = true;
    } catch {
      setFormError({ message: projectId ? startUnconfirmed : createUnconfirmed, requiresCheck: true });
    } finally {
      if (!navigating) {
        submissionPending.current = false;
        setIsSubmitting(false);
      }
    }
  }

  return (
    <div className="mx-auto grid max-w-3xl items-start gap-6">
      <aside aria-label={safeLocale === "zh-CN" ? "创建进度" : "Setup progress"}>
        <p className="sr-only">
          {safeLocale === "zh-CN" ? "创建流程" : "Setup flow"}
        </p>
        <div className="grid grid-cols-3 gap-2">
        {copy.steps.map((label, index) => (
          <button
            key={label}
            type="button"
            aria-current={index === step ? "step" : undefined}
            disabled={index >= step || inputsLocked}
            onClick={() => index < step && setStep(index)}
            className={cn(
              "flex w-full items-center gap-2 rounded-sm border border-transparent px-2 py-3 text-left text-xs transition-[background-color,color] duration-150 disabled:cursor-default sm:gap-3 sm:px-3 sm:text-sm",
              index === step
                ? "border-border bg-accent text-accent-foreground"
                : index < step
                  ? "text-foreground hover:bg-accent"
                  : "text-faint",
            )}
          >
            <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-sm border font-mono text-[10px]", index === step ? "border-primary bg-primary text-primary-foreground" : index < step ? "border-success/30 bg-success/10 text-success" : "border-border")} aria-hidden>
              {index < step ? <Check className="size-3" /> : index + 1}
            </span>
            <span className="font-medium">{label}</span>
          </button>
        ))}
        </div>
        <p className="mt-3 px-3 text-xs leading-5 text-muted-foreground">
          {safeLocale === "zh-CN" ? "只需提供最少信息，系统会自动生成问题地图并开始采样。" : "Provide the minimum context. CIP builds the question map and starts sampling."}
        </p>
      </aside>

      <div className="rounded-sm border border-border bg-card">
        <div className="border-b border-border bg-secondary px-5 py-3 font-mono text-xs text-muted-foreground sm:px-7" aria-hidden>
          <span className="text-primary">{String(step + 1).padStart(2, "0")}</span>
          <span className="mx-2 text-border-strong">/</span>
          {String(copy.steps.length).padStart(2, "0")} · {copy.steps[step]}
        </div>
        <div className="p-5 sm:min-h-[360px] sm:p-7">
        {step === 0 ? (
          <section>
            <h2 className="text-lg font-semibold">{copy.entityType}</h2>
            <p className="mt-2 text-sm leading-6 text-dim">{copy.entityHelp}</p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {entityTypes.map((item) => {
                const Icon = item.icon;
                const active = item.key === entityType;
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={active}
                    className={cn(
                      "rounded-sm border p-4 text-left transition-[background-color,border-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                      active
                        ? "border-primary bg-accent text-accent-foreground"
                        : "border-border bg-card hover:border-border-strong hover:bg-muted",
                    )}
                    onClick={() => setEntityType(item.key)}
                  >
                    <Icon className={cn("h-5 w-5", active ? "text-primary" : "text-muted-foreground")} />
                    <div className="mt-4 font-medium">{copy.types[item.key]}</div>
                    <p className="mt-2 text-sm leading-6 text-dim">{copy.typeDescriptions[item.key]}</p>
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}

        {step === 1 ? (
          <section className="grid gap-5">
            <div>
              <h2 className="text-lg font-semibold">{copy.minimalContext}</h2>
              <p className="mt-2 text-sm leading-6 text-dim">{copy.contextGuides[entityType]}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={contextConfig.subjectLabel}>
                <Input
                  aria-label={contextConfig.subjectLabel}
                  value={subjectName}
                  onChange={(event) => setSubjectName(event.target.value)}
                  placeholder={contextConfig.subjectPlaceholder}
                />
              </Field>
              <Field label={contextConfig.websiteLabel} optional={!requiresWebsite} required={requiresWebsite} optionalLabel={contextConfig.optionalLabel}>
                <Input
                  aria-label={contextConfig.websiteLabel}
                  value={domain}
                  onChange={(event) => setDomain(event.target.value)}
                  placeholder={contextConfig.websitePlaceholder}
                />
              </Field>
              <Field label={contextConfig.categoryLabel}>
                <Input
                  aria-label={contextConfig.categoryLabel}
                  value={industry}
                  onChange={(event) => setIndustry(event.target.value)}
                  placeholder={contextConfig.categoryPlaceholder}
                />
              </Field>
              <Field label={copy.language}>
                <div className="flex items-center gap-2">
                  <Input
                    aria-label={copy.language}
                    value={language}
                    onChange={(event) => setLanguageOverride(event.target.value)}
                    placeholder="en"
                  />
                  {languageOverride === null ? (
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-primary/20 bg-accent px-2.5 py-1.5 text-xs text-primary">
                      <span className="size-1.5 rounded-full bg-primary" />
                      {safeLocale === "zh-CN" ? "自动检测" : "Auto"}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setLanguageOverride(null)}
                      className="shrink-0 rounded-full border border-border bg-secondary px-2.5 py-1.5 text-xs text-dim transition-colors hover:text-foreground"
                    >
                      {safeLocale === "zh-CN" ? "恢复自动" : "Reset to auto"}
                    </button>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-faint">
                  {safeLocale === "zh-CN" ? "根据你填写的内容自动检测，可手动修改。" : "Detected from what you type — edit to override."}
                </p>
              </Field>
            </div>
            <Field label={contextConfig.audienceLabel}>
              <Textarea
                aria-label={contextConfig.audienceLabel}
                value={targetMarket}
                onChange={(event) => setTargetMarket(event.target.value)}
                rows={3}
                placeholder={contextConfig.audiencePlaceholder}
              />
            </Field>
            <Field label={copy.desiredUnderstanding}>
              <Textarea
                aria-label={copy.desiredUnderstanding}
                value={desiredUnderstanding}
                onChange={(event) => setDesiredUnderstanding(event.target.value)}
                rows={4}
                placeholder={copy.desiredPlaceholder}
              />
            </Field>
          </section>
        ) : null}

        {step === 2 ? (
          <section className="grid gap-5">
            <div>
              <h2 className="text-lg font-semibold">{copy.startDiagnosis}</h2>
              <p className="mt-2 text-sm leading-6 text-dim">{copy.confirmBody}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={copy.projectName} optional optionalLabel={contextConfig.optionalLabel}>
                <Input
                  aria-label={copy.projectName}
                  disabled={inputsLocked}
                  value={projectName}
                  onChange={(event) => setProjectName(event.target.value)}
                  placeholder={generatedProjectName}
                />
                <p className="text-xs leading-5 text-faint">
                  {copy.generatedNamePreview}: <span className="text-dim">{generatedProjectName}</span>
                </p>
              </Field>
              <Field label={contextConfig.comparisonLabel} optional optionalLabel={contextConfig.optionalLabel}>
                <Input
                  aria-label={contextConfig.comparisonLabel}
                  disabled={inputsLocked}
                  value={competitors}
                  onChange={(event) => setCompetitors(event.target.value)}
                  placeholder={contextConfig.comparisonPlaceholder}
                />
                <p className="text-xs leading-5 text-faint">{contextConfig.comparisonHelp}</p>
              </Field>
            </div>
            <div className="rounded-sm border border-border bg-muted p-4">
              <Badge className="text-dim" variant="outline">
                {copy.types[entityType]}
              </Badge>
              <div className="mt-3 text-xl font-semibold">{subjectName || copy.subjectName}</div>
              <p className="mt-2 text-sm leading-6 text-dim">{desiredUnderstanding || targetMarket || industry}</p>
              {domain ? <p className="mt-2 font-mono text-xs text-faint">{domain}</p> : null}
            </div>
          </section>
        ) : null}
        </div>

        {formError ? <p role="alert" className="mx-5 mb-4 border-l-2 border-danger bg-danger/5 px-3 py-2 text-sm text-danger sm:mx-7">{formError.message}</p> : null}

        <div className="flex flex-wrap justify-between gap-3 border-t border-border bg-secondary px-5 py-4 sm:px-7">
        {createdProjectId ? (
          <Button asChild variant="outline" className="rounded-sm">
            <Link href={`${projectsPath}/${createdProjectId}/runs`}>{zh ? "打开项目" : "Open project"}</Link>
          </Button>
        ) : requiresCheck ? (
          <Button asChild variant="outline" className="rounded-sm">
            <Link href={projectsPath}>{zh ? "查看项目列表" : "View projects"}</Link>
          </Button>
        ) : (
        <Button
          type="button"
          variant="outline"
          className="rounded-sm"
          disabled={step === 0 || isSubmitting}
          onClick={() => setStep((current) => Math.max(0, current - 1))}
        >
          {copy.back}
        </Button>
        )}
        {step < 2 ? (
          <Button type="button" className="rounded-sm" disabled={!canContinue} onClick={() => setStep((current) => current + 1)}>
            {copy.next}
            <ArrowRight className="h-4 w-4" />
          </Button>
        ) : requiresCheck ? null : (
          <Button type="button" className="rounded-sm" disabled={!canContinue || isSubmitting} aria-busy={isSubmitting} onClick={submit}>
            {isSubmitting ? <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden /> : null}
            {isSubmitting ? (createdProjectId ? (zh ? "正在启动采样…" : "Starting sampling…") : copy.creating)
              : createdProjectId ? (zh ? "重试采样" : "Retry sampling") : copy.startDiagnosis}
          </Button>
        )}
        </div>
      </div>
    </div>
  );
}

function getRejectedRequestError(response: Response, payload: { error?: unknown } | null) {
  const definitiveStatuses = [400, 401, 402, 403, 404, 409, 422, 429];
  return definitiveStatuses.includes(response.status) && typeof payload?.error === "string" ? payload.error : null;
}

function Field({
  label,
  children,
  optional = false,
  required = false,
  optionalLabel = "Optional",
}: {
  label: string;
  children: React.ReactNode;
  optional?: boolean;
  required?: boolean;
  optionalLabel?: string;
}) {
  return (
    <div className="grid gap-2">
      <Label className="text-foreground">
        {label}
        {optional ? <span className="ml-2 text-xs text-faint">{optionalLabel}</span> : null}
        {required ? <span className="ml-2 text-xs text-danger">*</span> : null}
      </Label>
      {children}
    </div>
  );
}

function getEntityContextConfig(
  locale: WizardLocale,
  entityType: EntityType,
  copy: ReturnType<typeof getDictionary>["projectWizard"],
) {
  const fieldLabels = copy.fieldLabels[entityType];
  const placeholders = copy.placeholders[entityType];
  return {
    subjectLabel: fieldLabels.subjectName,
    websiteLabel: fieldLabels.website,
    categoryLabel: fieldLabels.category,
    audienceLabel: fieldLabels.targetAudience,
    subjectPlaceholder: placeholders.subjectName,
    websitePlaceholder: placeholders.website,
    categoryPlaceholder: placeholders.category,
    audiencePlaceholder: placeholders.targetAudience,
    comparisonLabel: copy.comparisonLabels[entityType],
    comparisonPlaceholder: copy.comparisonPlaceholders[entityType],
    comparisonHelp: copy.comparisonHelp[entityType],
    optionalLabel: copy.optional ?? (locale === "zh-CN" ? "可选" : "Optional"),
  };
}

function generateProjectNamePreview(
  subjectName: string,
  language: string,
  copy: ReturnType<typeof getDictionary>["projectWizard"],
) {
  return buildAuditNamePreview({ subjectName, language, fallbackSubject: copy.subjectName });
}
