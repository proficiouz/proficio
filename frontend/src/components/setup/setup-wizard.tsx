"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, SkipForward } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/feedback";
import { Field, Input, Textarea } from "@/components/ui/input";
import { PageHeader } from "@/components/app/page-header";
import { CenterLogoUpload } from "@/components/settings/center-logo-upload";
import { parseBulkCsv, parseNameLines } from "@/components/users/bulk-import-dialog";
import { CredentialsSheet } from "@/components/users/credentials-sheet";
import { useCreateGroup } from "@/hooks/use-groups";
import { useMe } from "@/hooks/use-me";
import { useSettings, useUpdateSettings } from "@/hooks/use-settings";
import { useBulkCreateUsers } from "@/hooks/use-users";
import { useCompleteSetup, useUpdateMyCenter } from "@/hooks/use-centers";
import { ApiError } from "@/lib/api-client";
import type { BulkUserRow, CredentialsEntry } from "@/lib/types";
import { cn } from "@/lib/utils";

const STEPS = ["stepInfo", "stepDefaults", "stepTeachers", "stepGroup", "stepStudents"] as const;

/**
 * Phase 4 (§8.4): first-admin onboarding wizard at /setup.
 * Every step is skippable; "Skip all" completes setup. Finishing calls
 * POST /centers/me/complete-setup (setupCompletedAt) and lands on /dashboard.
 */
export function SetupWizard() {
  const t = useTranslations("setup");
  const tc = useTranslations("common");
  const qc = useQueryClient();
  const router = useRouter();
  const me = useMe();
  const completeSetup = useCompleteSetup();

  const [step, setStep] = React.useState(0);
  const [createdGroupName, setCreatedGroupName] = React.useState("");
  const [sheetCredentials, setSheetCredentials] = React.useState<CredentialsEntry[] | null>(null);
  const [issuedCount, setIssuedCount] = React.useState(0);

  const center = me.data?.user.center ?? null;

  const finish = React.useCallback(() => {
    completeSetup.mutate(undefined, {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ["me"] });
        qc.invalidateQueries({ queryKey: ["my-center"] });
        router.replace("/dashboard");
      },
      onError: (e) =>
        toast.error(e instanceof ApiError ? e.message : tc("unknownError")),
    });
  }, [completeSetup, qc, router, tc]);

  function handleIssued(entries: CredentialsEntry[]) {
    setIssuedCount((n) => n + entries.length);
    setSheetCredentials(entries);
  }

  if (me.isLoading) {
    return (
      <div className="mx-auto max-w-3xl">
        <Skeleton className="h-96" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <Button variant="outline" size="sm" onClick={finish} loading={completeSetup.isPending}>
            <SkipForward />
            {t("skipAll")}
          </Button>
        }
      />

      <ol className="mb-5 flex flex-wrap gap-1.5">
        {STEPS.map((key, i) => (
          <li key={key}>
            <button
              type="button"
              onClick={() => setStep(i)}
              aria-current={i === step ? "step" : undefined}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium",
                i === step
                  ? "border-fg bg-highlight text-fg"
                  : i < step
                    ? "border-border text-fg-muted hover:bg-surface"
                    : "border-border text-fg-subtle",
              )}
            >
              <span className="inline-flex size-5 items-center justify-center rounded-full bg-surface text-xs font-bold">
                {i < step ? <Check className="size-3" /> : i + 1}
              </span>
              {t(key)}
            </button>
          </li>
        ))}
      </ol>

      <Card className="p-5">
        {step === 0 && <InfoStep onNext={() => setStep(1)} center={center} />}
        {step === 1 && <DefaultsStep onNext={() => setStep(2)} onBack={() => setStep(0)} />}
        {step === 2 && (
          <TeachersStep onNext={() => setStep(3)} onBack={() => setStep(1)} onIssued={handleIssued} />
        )}
        {step === 3 && (
          <GroupStep
            onNext={() => setStep(4)}
            onBack={() => setStep(2)}
            onCreated={setCreatedGroupName}
          />
        )}
        {step === 4 && (
          <StudentsStep
            initialGroupName={createdGroupName}
            onBack={() => setStep(3)}
            onIssued={handleIssued}
            onFinish={finish}
            finishing={completeSetup.isPending}
            issuedCount={issuedCount}
          />
        )}
      </Card>

      <CredentialsSheet credentials={sheetCredentials} onClose={() => setSheetCredentials(null)} />
    </div>
  );
}

function StepNav({
  onBack,
  onSkip,
  onPrimary,
  primaryLabel,
  primaryLoading,
  primaryDisabled,
}: {
  onBack?: () => void;
  onSkip?: () => void;
  onPrimary?: () => void;
  primaryLabel: string;
  primaryLoading?: boolean;
  primaryDisabled?: boolean;
}) {
  const t = useTranslations("setup");
  return (
    <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
      {onBack && (
        <Button variant="outline" size="sm" onClick={onBack}>
          <ArrowLeft />
          <span>{t("back")}</span>
        </Button>
      )}
      <div className="ml-auto flex gap-2">
        {onSkip && (
          <Button variant="ghost" size="sm" onClick={onSkip}>
            <SkipForward />
            <span>{t("skipStep")}</span>
          </Button>
        )}
        <Button size="sm" onClick={onPrimary} loading={primaryLoading} disabled={primaryDisabled}>
          {primaryLabel}
          <ArrowRight />
        </Button>
      </div>
    </div>
  );
}

function InfoStep({
  center,
  onNext,
}: {
  center: { name: string; phone: string | null; address: string | null; telegramUrl: string | null; instagramUrl: string | null; logoUrl: string | null } | null;
  onNext: () => void;
}) {
  const t = useTranslations("setup");
  const tp = useTranslations("platform");
  const tc = useTranslations("common");
  const update = useUpdateMyCenter();

  const [name, setName] = React.useState(center?.name ?? "");
  const [phone, setPhone] = React.useState(center?.phone ?? "");
  const [address, setAddress] = React.useState(center?.address ?? "");
  const [telegramUrl, setTelegramUrl] = React.useState(center?.telegramUrl ?? "");
  const [instagramUrl, setInstagramUrl] = React.useState(center?.instagramUrl ?? "");

  function saveAndNext() {
    update.mutate(
      {
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        telegramUrl: telegramUrl.trim(),
        instagramUrl: instagramUrl.trim(),
      },
      {
        onSuccess: onNext,
        onError: (e) =>
          toast.error(e instanceof ApiError ? e.message : tc("unknownError")),
      },
    );
  }

  return (
    <div>
      <h2 className="mb-4 text-base font-semibold text-fg">{t("stepInfo")}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tp("centerName")} htmlFor="setup-name">
          <Input id="setup-name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={tp("phone")} htmlFor="setup-phone">
          <Input id="setup-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <Field label={tp("address")} htmlFor="setup-address">
          <Input id="setup-address" value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
        <Field label={tp("telegramUrl")} htmlFor="setup-telegram">
          <Input id="setup-telegram" value={telegramUrl} onChange={(e) => setTelegramUrl(e.target.value)} />
        </Field>
        <Field label={tp("instagramUrl")} htmlFor="setup-instagram">
          <Input id="setup-instagram" value={instagramUrl} onChange={(e) => setInstagramUrl(e.target.value)} />
        </Field>
      </div>
      <CenterLogoUpload
        className="mt-4"
        logoUrl={center?.logoUrl ?? null}
        centerName={center?.name ?? null}
        idSuffix="setup"
      />
      <StepNav onSkip={onNext} onPrimary={saveAndNext} primaryLabel={t("saveContinue")} primaryLoading={update.isPending} />
    </div>
  );
}

function DefaultsStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const settingsQ = useSettings();
  if (settingsQ.isLoading || !settingsQ.data) return <Skeleton className="h-48" />;
  return <DefaultsFields initial={settingsQ.data} onNext={onNext} onBack={onBack} />;
}

function DefaultsFields({
  initial,
  onNext,
  onBack,
}: {
  initial: { monthlyFee: number; initialPoints: number; gameThreshold: number; teacherPointLimit: number };
  onNext: () => void;
  onBack: () => void;
}) {
  const t = useTranslations("setup");
  const tc = useTranslations("common");
  const update = useUpdateSettings();

  const [monthlyFee, setMonthlyFee] = React.useState(String(initial.monthlyFee));
  const [initialPoints, setInitialPoints] = React.useState(String(initial.initialPoints));
  const [gameThreshold, setGameThreshold] = React.useState(String(initial.gameThreshold));
  const [teacherPointLimit, setTeacherPointLimit] = React.useState(String(initial.teacherPointLimit));

  function num(v: string, fallback: number): number {
    const n = Number.parseInt(v.replace(/\s/g, ""), 10);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  }

  function saveAndNext() {
    update.mutate(
      {
        monthlyFee: num(monthlyFee, initial.monthlyFee),
        initialPoints: num(initialPoints, initial.initialPoints),
        gameThreshold: num(gameThreshold, initial.gameThreshold),
        teacherPointLimit: num(teacherPointLimit, initial.teacherPointLimit),
      },
      {
        onSuccess: onNext,
        onError: (e) =>
          toast.error(e instanceof ApiError ? e.message : tc("unknownError")),
      },
    );
  }

  return (
    <div>
      <h2 className="mb-1 text-base font-semibold text-fg">{t("stepDefaults")}</h2>
      <p className="mb-4 text-sm text-fg-muted">{t("defaultsHint")}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("monthlyFee")} htmlFor="setup-fee">
          <Input id="setup-fee" inputMode="numeric" value={monthlyFee} onChange={(e) => setMonthlyFee(e.target.value)} />
        </Field>
        <Field label={t("initialPoints")} htmlFor="setup-points">
          <Input id="setup-points" inputMode="numeric" value={initialPoints} onChange={(e) => setInitialPoints(e.target.value)} />
        </Field>
        <Field label={t("gameThreshold")} htmlFor="setup-threshold">
          <Input id="setup-threshold" inputMode="numeric" value={gameThreshold} onChange={(e) => setGameThreshold(e.target.value)} />
        </Field>
        <Field label={t("teacherPointLimit")} htmlFor="setup-limit">
          <Input id="setup-limit" inputMode="numeric" value={teacherPointLimit} onChange={(e) => setTeacherPointLimit(e.target.value)} />
        </Field>
      </div>
      <StepNav onBack={onBack} onSkip={onNext} onPrimary={saveAndNext} primaryLabel={t("saveContinue")} primaryLoading={update.isPending} />
    </div>
  );
}

function TeachersStep({
  onNext,
  onBack,
  onIssued,
}: {
  onNext: () => void;
  onBack: () => void;
  onIssued: (entries: CredentialsEntry[]) => void;
}) {
  const t = useTranslations("setup");
  const tc = useTranslations("common");
  const bulk = useBulkCreateUsers();
  const [text, setText] = React.useState("");

  function create() {
    const names = parseNameLines(text);
    if (names.length === 0) return;
    bulk.mutate(
      { rows: names.map((name) => ({ name, role: "teacher" })), dryRun: false },
      {
        onSuccess: (data) => {
          onIssued(data.credentials);
          onNext();
        },
        onError: (e) =>
          toast.error(e instanceof ApiError ? e.message : tc("unknownError")),
      },
    );
  }

  return (
    <div>
      <h2 className="mb-1 text-base font-semibold text-fg">{t("stepTeachers")}</h2>
      <p className="mb-4 text-sm text-fg-muted">{t("teachersHint")}</p>
      <Field label={t("teachersLabel")} htmlFor="setup-teachers">
        <Textarea
          id="setup-teachers"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          placeholder={t("teachersPlaceholder")}
        />
      </Field>
      <StepNav
        onBack={onBack}
        onSkip={onNext}
        onPrimary={create}
        primaryLabel={t("createTeachers")}
        primaryLoading={bulk.isPending}
        primaryDisabled={parseNameLines(text).length === 0}
      />
    </div>
  );
}

function GroupStep({
  onNext,
  onBack,
  onCreated,
}: {
  onNext: () => void;
  onBack: () => void;
  onCreated: (name: string) => void;
}) {
  const t = useTranslations("setup");
  const tc = useTranslations("common");
  const createGroup = useCreateGroup();
  const [name, setName] = React.useState("");

  function create() {
    if (name.trim().length < 2) return;
    createGroup.mutate(
      { name: name.trim() },
      {
        onSuccess: (group) => {
          onCreated(group.name);
          onNext();
        },
        onError: (e) =>
          toast.error(e instanceof ApiError ? e.message : tc("unknownError")),
      },
    );
  }

  return (
    <div>
      <h2 className="mb-1 text-base font-semibold text-fg">{t("stepGroup")}</h2>
      <p className="mb-4 text-sm text-fg-muted">{t("groupHint")}</p>
      <Field label={t("groupName")} htmlFor="setup-group">
        <Input
          id="setup-group"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("groupNamePlaceholder")}
        />
      </Field>
      <StepNav
        onBack={onBack}
        onSkip={onNext}
        onPrimary={create}
        primaryLabel={t("createGroupStep")}
        primaryLoading={createGroup.isPending}
        primaryDisabled={name.trim().length < 2}
      />
    </div>
  );
}

function StudentsStep({
  initialGroupName,
  onBack,
  onIssued,
  onFinish,
  finishing,
  issuedCount,
}: {
  initialGroupName: string;
  onBack: () => void;
  onIssued: (entries: CredentialsEntry[]) => void;
  onFinish: () => void;
  finishing: boolean;
  issuedCount: number;
}) {
  const t = useTranslations("setup");
  const tc = useTranslations("common");
  const bulk = useBulkCreateUsers();
  const [text, setText] = React.useState("");
  const [group, setGroup] = React.useState(initialGroupName);

  function buildRows(): BulkUserRow[] {
    if (text.includes(",")) {
      return parseBulkCsv(text).map((r) => ({
        ...r,
        role: r.role ?? "student",
        group: r.group ?? (group.trim() || undefined),
      }));
    }
    return parseNameLines(text).map((name) => ({
      name,
      role: "student",
      group: group.trim() || undefined,
    }));
  }

  function create() {
    const rows = buildRows();
    if (rows.length === 0) return;
    bulk.mutate(
      { rows, dryRun: false, createMissingGroups: true },
      {
        onSuccess: (data) => onIssued(data.credentials),
        onError: (e) =>
          toast.error(e instanceof ApiError ? e.message : tc("unknownError")),
      },
    );
  }

  return (
    <div>
      <h2 className="mb-1 text-base font-semibold text-fg">{t("stepStudents")}</h2>
      <p className="mb-4 text-sm text-fg-muted">{t("studentsHint")}</p>
      <div className="space-y-4">
        <Field label={t("groupOptional")} htmlFor="setup-students-group">
          <Input
            id="setup-students-group"
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            placeholder={t("groupNamePlaceholder")}
          />
        </Field>
        <Field label={t("studentsLabel")} htmlFor="setup-students">
          <Textarea
            id="setup-students"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={6}
            placeholder={t("studentsPlaceholder")}
          />
        </Field>
      </div>
      {issuedCount > 0 && <p className="mt-3 text-sm text-fg-muted">{t("issuedHint", { count: issuedCount })}</p>}
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <Button variant="outline" size="sm" onClick={onBack}>
          <ArrowLeft />
          <span>{t("back")}</span>
        </Button>
        <div className="ml-auto flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={create}
            loading={bulk.isPending}
            disabled={buildRows().length === 0}
          >
            {t("createStudents")}
          </Button>
          <Button size="sm" onClick={onFinish} loading={finishing}>
            <Check />
            {t("finish")}
          </Button>
        </div>
      </div>
    </div>
  );
}
