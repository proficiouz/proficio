"use client";

import * as React from "react";
import { ImagePlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useUploadCenterLogo } from "@/hooks/use-centers";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

/** Mirrors the backend POST /centers/me/logo guard: jpg/png/webp, ≤5 MB. */
export const CENTER_LOGO_MAX_BYTES = 5 * 1024 * 1024;
export const CENTER_LOGO_ACCEPT = "image/jpeg,image/png,image/webp";
const CENTER_LOGO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/**
 * Center logo picker + upload (current preview, client-side type/size guard,
 * immediate upload via the existing FormData pattern in `api.post`).
 * Used by the Settings page and the /setup wizard info step.
 */
export function CenterLogoUpload({
  logoUrl,
  centerName,
  idSuffix,
  className,
}: {
  logoUrl?: string | null;
  centerName?: string | null;
  /** Unique suffix so the same component can mount twice on one page feel. */
  idSuffix?: string;
  className?: string;
}) {
  const t = useTranslations("settings");
  const tc = useTranslations("common");
  const upload = useUploadCenterLogo();

  const inputId = idSuffix ? `center-logo-${idSuffix}` : "center-logo";
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [file, setFile] = React.useState<File | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [localPreview, setLocalPreview] = React.useState<string | null>(null);
  const previewUrlRef = React.useRef<string | null>(null);

  // Revoke the last object URL on unmount (no setState in the effect body).
  React.useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  const preview = localPreview ?? logoUrl ?? null;

  function revokePreview() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setLocalPreview(null);
  }

  function clearFile() {
    setFile(null);
    setError(null);
    revokePreview();
    if (inputRef.current) inputRef.current.value = "";
  }

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const next = e.target.files?.[0] ?? null;
    setError(null);
    if (!next) {
      setFile(null);
      revokePreview();
      return;
    }
    if (!CENTER_LOGO_TYPES.has(next.type)) {
      setError(t("logoInvalidType"));
      setFile(null);
      revokePreview();
      e.target.value = "";
      return;
    }
    if (next.size > CENTER_LOGO_MAX_BYTES) {
      setError(t("logoTooLarge"));
      setFile(null);
      revokePreview();
      e.target.value = "";
      return;
    }
    revokePreview();
    const url = URL.createObjectURL(next);
    previewUrlRef.current = url;
    setLocalPreview(url);
    setFile(next);
  }

  function onUpload() {
    if (!file || error) return;
    const form = new FormData();
    form.set("file", file);
    upload.mutate(form, {
      onSuccess: () => {
        toast.success(t("logoSaved"));
        clearFile();
      },
      onError: (e) =>
        toast.error(e instanceof ApiError ? e.message : tc("unknownError")),
    });
  }

  return (
    <div className={cn("space-y-3", className)}>
      <Field label={t("logo")} htmlFor={inputId} hint={t("logoHint")} error={error ?? undefined}>
        <div className="flex flex-wrap items-center gap-3">
          {preview ? (
            <span className="inline-flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-bg-subtle">
              {/* eslint-disable-next-line @next/next/no-img-element -- dynamic center logo / local file preview URL; next/image optimizer cannot handle, plain img is intentional (matches gallery previews) */}
              <img
                src={preview}
                alt={centerName ?? t("logo")}
                className="max-h-full max-w-full object-contain"
              />
            </span>
          ) : (
            <span
              aria-hidden
              className="inline-flex size-14 shrink-0 items-center justify-center rounded-xl border border-dashed border-border-strong bg-bg-subtle text-fg-subtle"
            >
              <ImagePlus className="size-5" />
            </span>
          )}
          <Input
            ref={inputRef}
            id={inputId}
            type="file"
            accept={CENTER_LOGO_ACCEPT}
            onChange={onFileChange}
            className="h-auto min-w-0 flex-1 cursor-pointer border-0 bg-transparent px-0 py-1 shadow-none file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-brand-subtle file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-brand-subtle-fg hover:file:opacity-80 focus-visible:ring-0"
          />
        </div>
      </Field>
      <div className="flex justify-end">
        <Button size="sm" onClick={onUpload} loading={upload.isPending} disabled={!file || !!error}>
          {t("logoUpload")}
        </Button>
      </div>
    </div>
  );
}
