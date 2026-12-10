"use client";

import * as React from "react";
import { Mail, Send, TriangleAlert } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/feedback";
import {
  useArticleEmailAudience,
  useSendArticleEmail,
} from "@/hooks/use-articles";
import { ApiError } from "@/lib/api-client";
import type { Article } from "@/lib/types";

export function ArticleEmailDialog({
  open,
  onClose,
  article,
}: {
  open: boolean;
  onClose: () => void;
  article: Article | null;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        {open && article && (
          <ArticleEmailFields key={article.id} article={article} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ArticleEmailFields({
  article,
  onClose,
}: {
  article: Article;
  onClose: () => void;
}) {
  const t = useTranslations("articles");
  const tc = useTranslations("common");
  const format = useFormatter();
  const audience = useArticleEmailAudience(article.id, true);
  const send = useSendArticleEmail(article.id);
  const [resend, setResend] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const latest = audience.data?.latestCampaign ?? null;
  const total = audience.data?.totalRecipients ?? 0;
  const alreadySent = Boolean(latest && latest.status !== "failed");
  const canSend = total > 0 && (!alreadySent || resend);

  function submit() {
    setError(null);
    if (!canSend) return;
    send.mutate(resend, {
      onSuccess: () => {
        toast.success(t("emailQueued"));
        onClose();
      },
      onError: (err) => {
        if (err instanceof ApiError && err.code === "CAMPAIGN_ALREADY_SENT") {
          setError(t("emailAlreadySent"));
          return;
        }
        setError(err instanceof ApiError ? err.message : tc("unknownError"));
      },
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Mail className="size-4 text-brand" />
          {t("emailTitle")}
        </DialogTitle>
      </DialogHeader>
      <DialogBody className="space-y-4">
        <p className="line-clamp-2 text-sm font-medium text-fg">{article.title}</p>

        {audience.isLoading ? (
          <Skeleton className="h-20" />
        ) : audience.isError ? (
          <div className="rounded-[8px] border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger">
            {tc("unknownError")}
          </div>
        ) : (
          <>
            <div className="rounded-[10px] border border-border bg-bg-subtle px-3 py-3">
              <p className="text-sm font-medium text-fg">
                {t("emailAudience", { count: total })}
              </p>
              <p className="mt-1 text-xs text-fg-muted">{t("emailHint")}</p>
            </div>

            {latest && (
              <div className="rounded-[10px] border border-border px-3 py-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-fg-muted">{t("emailLastCampaign")}</span>
                  <Badge
                    variant={
                      latest.status === "completed"
                        ? "success"
                        : latest.status === "failed"
                          ? "danger"
                          : "info"
                    }
                  >
                    {t(`emailStatus.${latest.status}`)}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-fg-muted">
                  {format.dateTime(new Date(latest.createdAt), {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  {" · "}
                  {t("emailResult", {
                    sent: latest.sentCount,
                    failed: latest.failedCount,
                  })}
                </p>
              </div>
            )}

            {alreadySent && (
              <div className="space-y-2 rounded-[10px] border border-warning-border bg-warning-bg px-3 py-3 text-sm text-warning">
                <div className="flex items-start gap-2">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                  <p>{t("emailAlreadySent")}</p>
                </div>
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={resend}
                    onChange={(e) => setResend(e.target.checked)}
                    className="size-4 accent-[var(--color-brand)]"
                  />
                  {t("emailResendHint")}
                </label>
              </div>
            )}

            {total === 0 && (
              <div className="rounded-[10px] border border-warning-border bg-warning-bg px-3 py-2 text-sm text-warning">
                {t("emailNoRecipients")}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-[8px] border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger"
              >
                {error}
              </div>
            )}
          </>
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {tc("cancel")}
        </Button>
        <Button loading={send.isPending} disabled={!canSend} onClick={submit}>
          <Send />
          {resend ? t("emailResend") : t("emailSend")}
        </Button>
      </DialogFooter>
    </>
  );
}
