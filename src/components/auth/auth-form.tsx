"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Loader2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { CipMark } from "@/components/brand/cip-mark";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

export function AuthForm({ mode, locale, billingPlan }: { mode: "login" | "signup"; locale: Locale; billingPlan?: "pro" | "scale" }) {
  const dictionary = getDictionary(locale);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isSignup = mode === "signup";
  const isChinese = locale === "zh-CN";
  const context = isChinese
    ? {
        title: "大模型可见性研究",
        body: "在工作台里采集模型回答、查看来源证据，并比较不同模型和采样批次的结果。",
        methodology: "阅读研究方法",
        conflict: "这个邮箱已注册，可以直接登录。",
        limited: "尝试次数过多，请稍后再试。",
        unavailable: "账号服务暂时不可用，请稍后再试。",
        passwordHelp: "至少 8 个字符。",
      }
    : {
        title: "AI visibility research",
        body: "Collect model answers, inspect source evidence, and compare results across models and sampling runs.",
        methodology: "Read the methodology",
        conflict: "This email is already registered. You can log in.",
        limited: "Too many attempts. Try again in a few minutes.",
        unavailable: "The account service is temporarily unavailable. Try again shortly.",
        passwordHelp: "At least 8 characters.",
      };
  const failure = isSignup ? dictionary.auth.signupError : dictionary.auth.loginError;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: formData.get("email"),
          password: formData.get("password"),
          name: formData.get("name"),
          organizationName: formData.get("organizationName"),
          locale,
        }),
      });
      if (!response.ok) {
        const knownErrors: Record<number, string> = {
          409: context.conflict,
          429: context.limited,
          503: context.unavailable,
        };
        setError(knownErrors[response.status] ?? failure);
        return;
      }

      const payload = await response.json().catch(() => null);
      const next = billingPlan && payload?.user?.role === "customer_owner"
        ? `/${locale}/app/billing?plan=${billingPlan}`
        : payload?.redirectTo ?? `/${locale}/app/projects`;
      router.push(next);
    } catch {
      setError(context.unavailable);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="grid w-full max-w-[900px] rounded-sm border border-border bg-card md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]" aria-labelledby="auth-title">
      <aside className="hidden border-r border-border bg-secondary p-8 md:flex md:flex-col md:justify-between lg:p-10">
        <div>
          <span className="grid size-10 place-items-center rounded-sm bg-foreground text-background"><CipMark size={25} /></span>
          <p className="mt-7 text-4xl font-semibold leading-[1.09] tracking-[-0.045em] text-balance">{context.title}</p>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">{context.body}</p>
        </div>
        <Link href={`/${locale}/methodology`} className="mt-8 inline-flex items-center justify-between gap-3 border-t border-border py-4 text-sm font-medium hover:underline">
          {context.methodology}<ArrowUpRight className="size-4" aria-hidden />
        </Link>
      </aside>
      <div className="min-w-0 p-5 sm:p-9 md:p-10 lg:p-12">
        <h1 id="auth-title" className="text-3xl font-semibold leading-tight tracking-[-0.04em] text-foreground">{isSignup ? dictionary.auth.signupTitle : dictionary.auth.loginTitle}</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{isSignup ? dictionary.auth.signupDescription : dictionary.auth.loginDescription}</p>
        <form method="post" onSubmit={submit} className="mt-7 space-y-4 border-t border-border pt-6">
          {isSignup ? (
            <>
              <div className="grid gap-2">
                <Label htmlFor="name">{dictionary.auth.name}</Label>
                <Input id="name" name="name" autoComplete="name" className="rounded-sm" required />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="organizationName">{dictionary.auth.organization}</Label>
                <Input
                  id="organizationName"
                  name="organizationName"
                  autoComplete="organization"
                  placeholder={dictionary.auth.organizationPlaceholder}
                  className="rounded-sm"
                />
              </div>
            </>
          ) : null}
          <div className="grid gap-2">
            <Label htmlFor="email">{dictionary.auth.email}</Label>
            <Input id="email" name="email" type="email" autoComplete="email" className="rounded-sm" required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="password">{dictionary.auth.password}</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={isSignup ? "new-password" : "current-password"}
              required
              minLength={isSignup ? 8 : undefined}
              aria-describedby={isSignup ? "auth-password-hint" : undefined}
              className="rounded-sm"
            />
            {isSignup ? <p id="auth-password-hint" className="text-xs text-muted-foreground">{context.passwordHelp}</p> : null}
          </div>
          {error ? <p role="alert" className="border-l-2 border-danger bg-danger/5 px-3 py-2 text-sm text-danger">{error}</p> : null}
          <Button type="submit" size="lg" className="w-full rounded-sm shadow-none" disabled={isSubmitting} aria-busy={isSubmitting}>
            {isSubmitting ? <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden /> : null}
            {isSignup ? dictionary.auth.submitSignup : dictionary.auth.submitLogin}
          </Button>
        </form>
        <Link href={`/${locale}/${isSignup ? "login" : "signup"}${billingPlan ? `?plan=${billingPlan}` : ""}`} className="mt-5 inline-flex min-h-10 items-center text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
          {isSignup ? dictionary.auth.hasAccount : dictionary.auth.noAccount}
        </Link>
      </div>
    </section>
  );
}
