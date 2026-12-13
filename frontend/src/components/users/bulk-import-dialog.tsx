"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { FileUp, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/input";
import { CredentialsSheet } from "@/components/users/credentials-sheet";
import { useBulkCreateUsers } from "@/hooks/use-users";
import { ApiError } from "@/lib/api-client";
import type { BulkUserRow, CredentialsEntry } from "@/lib/types";

/** Split CSV text into a grid, honoring quoted fields with "" escapes. */
function parseCsvGrid(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  row.push(field);
  rows.push(row);
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/**
 * Parse bulk-import CSV. With a header row (name,role,group,parentName,
 * parentKey,email,username — case-insensitive) columns map by name;
 * without one, columns are positional name,role,group.
 */
export function parseBulkCsv(text: string): BulkUserRow[] {
  const grid = parseCsvGrid(text);
  if (grid.length === 0) return [];
  const header = grid[0].map((h) => h.trim().toLowerCase());
  const hasHeader = header.includes("name");
  const col = (k: string) => header.indexOf(k);
  const pick = (r: string[], k: string) => {
    const i = col(k);
    const v = i >= 0 ? r[i]?.trim() : undefined;
    return v ? v : undefined;
  };
  const dataRows = hasHeader ? grid.slice(1) : grid;
  return dataRows
    .map((r) =>
      hasHeader
        ? {
            name: pick(r, "name"),
            role: pick(r, "role"),
            group: pick(r, "group"),
            parentName: pick(r, "parentname") ?? pick(r, "parent"),
            parentKey: pick(r, "parentkey"),
            email: pick(r, "email"),
            username: pick(r, "username"),
          }
        : {
            name: r[0]?.trim() || undefined,
            role: r[1]?.trim() || undefined,
            group: r[2]?.trim() || undefined,
          },
    )
    .filter((r) => r.name || r.role || r.email);
}

/** Names-only paste (wizard step): one full name per line. */
export function parseNameLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2);
}

/** Header button + dialog + credentials sheet (staff/students views). */
export function BulkImportLauncher() {
  const t = useTranslations("bulk");
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Upload />
        {t("importButton")}
      </Button>
      <BulkImportDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function BulkImportDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  /** Optional: parent receives committed credentials (wizard steps). */
  onCreated?: (credentials: CredentialsEntry[]) => void;
}) {
  const t = useTranslations("bulk");
  const tc = useTranslations("common");
  const bulk = useBulkCreateUsers();

  const [text, setText] = React.useState("");
  const [rows, setRows] = React.useState<BulkUserRow[]>([]);
  const [createMissingGroups, setCreateMissingGroups] = React.useState(false);
  const [dry, setDry] = React.useState<{
    signature: string;
    valid: boolean;
    errors: Array<{ index: number; message: string }>;
  } | null>(null);
  const [sheetCredentials, setSheetCredentials] = React.useState<CredentialsEntry[] | null>(null);

  const signature = JSON.stringify(rows);
  const dryStale = dry != null && dry.signature !== signature;
  const canConfirm = Boolean(dry?.valid && !dryStale && rows.length > 0);

  function handleParse() {
    const parsed = parseBulkCsv(text);
    setRows(parsed);
    setDry(null);
    if (parsed.length === 0) toast.error(t("noRows"));
  }

  function handleDryRun() {
    if (rows.length === 0) return;
    bulk.mutate(
      { rows, dryRun: true, createMissingGroups },
      {
        onSuccess: (data) => {
          setDry({ signature, valid: data.valid, errors: data.errors });
          if (!data.valid) toast.error(t("validationFailed"));
        },
        onError: (e) =>
          toast.error(e instanceof ApiError ? e.message : tc("unknownError")),
      },
    );
  }

  function handleConfirm() {
    if (!canConfirm) return;
    bulk.mutate(
      { rows, dryRun: false, createMissingGroups },
      {
        onSuccess: (data) => {
          toast.success(t("commitDone", { count: data.created.length }));
          onClose();
          if (onCreated) {
            onCreated(data.credentials);
          } else {
            setSheetCredentials(data.credentials);
          }
        },
        onError: (e) =>
          toast.error(e instanceof ApiError ? e.message : tc("unknownError")),
      },
    );
  }

  function handleFile(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setText(reader.result);
        setRows(parseBulkCsv(reader.result));
        setDry(null);
      }
    };
    reader.readAsText(file);
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="flex max-h-[92dvh] max-w-3xl flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-4 overflow-y-auto">
            <p className="text-sm text-fg-muted">{t("description")}</p>
            <p className="font-mono text-xs text-fg-subtle">{t("columnHint")}</p>

            <Field label={t("pasteLabel")} htmlFor="bulk-csv">
              <Textarea
                id="bulk-csv"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setRows(parseBulkCsv(e.target.value));
                  setDry(null);
                }}
                rows={7}
                className="font-mono text-sm"
                placeholder={t("placeholder")}
              />
            </Field>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border-2 border-fg px-3 py-1.5 text-sm font-semibold hover:bg-surface">
                <FileUp className="size-4" />
                {t("chooseFile")}
                <input
                  type="file"
                  accept=".csv,text/csv,text/plain"
                  className="sr-only"
                  onChange={(e) => handleFile(e.target.files?.[0])}
                />
              </label>
              <Button variant="outline" size="sm" onClick={handleParse}>
                {t("parse")}
              </Button>
              <span className="text-sm text-fg-muted">
                {rows.length > 0 ? t("rowsCount", { count: rows.length }) : ""}
              </span>
            </div>

            {rows.length > 0 && (
              <div className="max-h-44 overflow-y-auto rounded-[8px] border border-border">
                <table className="w-full text-left text-sm">
                  <thead className="bg-bg-subtle text-xs text-fg-muted">
                    <tr>
                      <th className="px-3 py-1.5 font-medium">#</th>
                      <th className="px-3 py-1.5 font-medium">{t("colName")}</th>
                      <th className="px-3 py-1.5 font-medium">{t("colRole")}</th>
                      <th className="px-3 py-1.5 font-medium">{t("colGroup")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, 50).map((r, i) => (
                      <tr key={i} className="border-t border-border">
                        <td className="px-3 py-1.5 text-fg-subtle">{i + 1}</td>
                        <td className="px-3 py-1.5 text-fg">{r.name ?? "—"}</td>
                        <td className="px-3 py-1.5 text-fg">{r.role ?? "—"}</td>
                        <td className="px-3 py-1.5 text-fg">{r.group ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {rows.length > 50 && (
                  <p className="px-3 py-1.5 text-xs text-fg-muted">…{rows.length - 50} more</p>
                )}
              </div>
            )}

            {dry && !dryStale && dry.valid && (
              <div className="rounded-[8px] border border-success-border bg-success-bg px-3 py-2 text-sm text-success">
                {t("validHint", { count: rows.length })}
              </div>
            )}
            {dry && !dryStale && !dry.valid && (
              <div className="rounded-[8px] border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger">
                <p className="mb-1 font-semibold">{t("errorsTitle")}</p>
                <ul className="list-disc pl-5">
                  {dry.errors.slice(0, 20).map((e, i) => (
                    <li key={i}>
                      #{e.index + 1}: {e.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {dryStale && <p className="text-sm text-warning">{t("staleHint")}</p>}

            <label className="flex cursor-pointer items-center gap-2 text-sm text-fg">
              <input
                type="checkbox"
                checked={createMissingGroups}
                onChange={(e) => setCreateMissingGroups(e.target.checked)}
              />
              {t("createMissingGroups")}
            </label>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={onClose}>
              {tc("cancel")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleDryRun}
              loading={bulk.isPending}
              disabled={rows.length === 0}
            >
              {t("dryRun")}
            </Button>
            <Button size="sm" onClick={handleConfirm} loading={bulk.isPending} disabled={!canConfirm}>
              {t("confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CredentialsSheet
        credentials={sheetCredentials}
        onClose={() => setSheetCredentials(null)}
      />
    </>
  );
}
