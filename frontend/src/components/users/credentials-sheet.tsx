"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Download, Printer, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMe } from "@/hooks/use-me";
import { WEB_URL } from "@/lib/config";
import type { CredentialsEntry } from "@/lib/types";

/**
 * Phase 4 (§8.5): one-time credentials sheet after create / bulk / reset.
 * Passwords exist only here (server-returned); nothing is persisted.
 * Login URL comes from env (WEB_URL) — printed cards always show the
 * domain that works today, never a hardcoded host.
 */
export function CredentialsSheet({
  credentials,
  centerName,
  onClose,
}: {
  credentials: CredentialsEntry[] | null;
  centerName?: string;
  onClose: () => void;
}) {
  const t = useTranslations("credentials");
  const tr = useTranslations("roles");
  const me = useMe();
  const resolvedCenterName =
    centerName ?? me.data?.user.center?.name ?? "Proficio";

  const entries = credentials ?? [];

  function downloadCsv() {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [
      ["name", "role", "username", "password", "login_url"].map(esc).join(","),
      ...entries.map((e) =>
        [e.name, e.role, e.username, e.temporaryPassword, WEB_URL].map(esc).join(","),
      ),
    ];
    const blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "credentials.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast.success(t("downloaded"));
  }

  return (
    <Dialog open={credentials !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <div className="mb-4 flex gap-2 rounded-[10px] border border-warning-border bg-warning-bg px-3 py-2.5 text-sm text-warning">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p>{t("warning")}</p>
          </div>

          <div className="credentials-print space-y-3">
            {entries.map((e) => (
              <div key={e.username} className="credentials-card rounded-[10px] border border-border p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-semibold text-fg">{e.name}</p>
                  <p className="text-xs font-medium text-fg-muted">{tr(e.role)}</p>
                </div>
                <dl className="mt-2 space-y-1 text-sm">
                  <div className="flex gap-2">
                    <dt className="w-24 shrink-0 text-fg-muted">{t("loginUrl")}</dt>
                    <dd className="font-mono text-fg">{WEB_URL}</dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="w-24 shrink-0 text-fg-muted">{t("username")}</dt>
                    <dd className="font-mono font-semibold text-fg">{e.username}</dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="w-24 shrink-0 text-fg-muted">{t("password")}</dt>
                    <dd className="font-mono font-semibold text-fg">{e.temporaryPassword}</dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="w-24 shrink-0 text-fg-muted">{t("center")}</dt>
                    <dd className="text-fg">{resolvedCenterName}</dd>
                  </div>
                </dl>
                <p className="mt-2 text-xs text-fg-muted">{t("changeHint")}</p>
              </div>
            ))}
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={downloadCsv} disabled={entries.length === 0}>
            <Download />
            {t("downloadCsv")}
          </Button>
          <Button size="sm" onClick={() => window.print()} disabled={entries.length === 0}>
            <Printer />
            {t("print")}
          </Button>
          <Button variant="ghost" size="sm" onClick={onClose}>
            {t("close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
