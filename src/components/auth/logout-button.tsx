"use client";

import { LogOut } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";

export function LogoutButton({ locale, label }: { locale: Locale; label: string }) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function logout() {
    setPending(true);
    setFailed(false);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Logout request failed");
      window.location.assign(`/${locale}`);
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <div>
      <Button variant="ghost" onClick={logout} disabled={pending} aria-busy={pending} className="rounded-sm">
        <LogOut aria-hidden />
        {label}
      </Button>
      {failed ? <p role="alert" className="mt-1 text-xs text-danger">{locale === "zh-CN" ? "退出失败，请重试。" : "Could not log out. Try again."}</p> : null}
    </div>
  );
}
