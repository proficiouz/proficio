"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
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
import { Field, Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RefreshCw } from "lucide-react";
import { useMe } from "@/hooks/use-me";
import {
  useCreateUser,
  useManualVerifyUser,
  useSendUserVerification,
  useStudents,
  useUpdateUser,
} from "@/hooks/use-users";
import { ApiError } from "@/lib/api-client";
import type { CreateUserInput, GroupListItem, Role, UserListItem } from "@/lib/types";
import { cn } from "@/lib/utils";

type CreatableRole = Exclude<Role, "super_admin">;

export function UserFormDialog({
  open,
  onClose,
  editUser,
  roleOptions,
  groups = [],
}: {
  open: boolean;
  onClose: () => void;
  /** Berilsa — tahrirlash rejimi */
  editUser?: UserListItem | null;
  /** Yaratishda tanlanadigan rollar */
  roleOptions: CreatableRole[];
  groups?: GroupListItem[];
}) {
  const t = useTranslations("staff");
  const isEdit = !!editUser;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEdit ? t("updated") : t("create")}</DialogTitle>
        </DialogHeader>
        {open && (
          <UserFormFields
            key={editUser?.id ?? "new"}
            editUser={editUser}
            roleOptions={roleOptions}
            groups={groups}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

const TEMP_PASSWORD_ALPHABET =
  "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

/** Client-side temporary password (same alphabet as the backend generator). */
function generateTempPassword(): string {
  for (;;) {
    const bytes = new Uint8Array(10);
    crypto.getRandomValues(bytes);
    let out = "";
    for (const b of bytes) out += TEMP_PASSWORD_ALPHABET[b % TEMP_PASSWORD_ALPHABET.length];
    if (/[A-Za-z]/.test(out) && /[0-9]/.test(out)) return out;
  }
}

const PREVIEW_MAP: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z",
  и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
  с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "s", ч: "ch", ш: "sh", щ: "shch",
  ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya", ў: "o", қ: "q", ғ: "g", ҳ: "h",
};

/** Preview of the server-generated username: <slug>.<first><lastInitial>. */
function previewUsername(fullName: string, slug: string): string {
  const tokens = fullName
    .replace(/[‘’'`ʻʼ]/g, "")
    .toLowerCase()
    .split("")
    .map((ch) => PREVIEW_MAP[ch] ?? ch)
    .join("")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  const first = tokens[0] ?? "user";
  const lastInitial = tokens.length > 1 ? tokens[tokens.length - 1][0] : "";
  const prefix = `${slug}.`;
  return `${prefix}${first.slice(0, Math.max(1, 32 - prefix.length - lastInitial.length))}${lastInitial}`;
}

function UserFormFields({
  editUser,
  roleOptions,
  groups,
  onClose,
}: {
  editUser?: UserListItem | null;
  roleOptions: CreatableRole[];
  groups: GroupListItem[];
  onClose: () => void;
}) {
  const t = useTranslations("staff");
  const tc = useTranslations("common");
  const tr = useTranslations("roles");
  const ts = useTranslations("student");
  const isEdit = !!editUser;

  const create = useCreateUser();
  const update = useUpdateUser(editUser?.id ?? "");
  const sendVerification = useSendUserVerification();
  const manualVerify = useManualVerifyUser();
  const pending = create.isPending || update.isPending;

  const { data: me } = useMe();
  const centerSlug = me?.user.center?.slug ?? "proficio";
  const studentsQ = useStudents("");
  const [name, setName] = React.useState(editUser?.name ?? "");
  const [email, setEmail] = React.useState(editUser?.email ?? "");
  const [usernameOverride, setUsernameOverride] = React.useState<string | null>(null);
  const [studentIds, setStudentIds] = React.useState<string[]>([]);
  const [password, setPassword] = React.useState(() =>
    editUser ? "" : generateTempPassword(),
  );

  // Auto-preview until the admin types a custom username.
  const username =
    usernameOverride ?? (isEdit ? "" : previewUsername(name, centerSlug));
  const [role, setRole] = React.useState<CreatableRole>(
    editUser ? (editUser.role === "super_admin" ? "admin" : editUser.role) : (roleOptions[0] ?? "student"),
  );
  const [groupId, setGroupId] = React.useState(editUser?.student?.groupId ?? "none");
  const [isActive, setIsActive] = React.useState(editUser?.isActive ?? true);
  const [isApproved, setIsApproved] = React.useState(editUser?.student?.isApproved ?? false);
  const [error, setError] = React.useState<string | null>(null);

  const effectiveRole = isEdit ? editUser!.role : role;
  const isStudent = effectiveRole === "student";

  function submit() {
    setError(null);
    if (name.trim().length < 2) return setError(tc("unknownError"));
    const normalizedEmail = email.trim().toLowerCase();
    // Phase 3: email is optional on create.
    if (normalizedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return setError(t("emailInvalid"));
    }

    const onSettled = {
      onSuccess: () => {
        toast.success(isEdit ? t("updated") : t("created"));
        onClose();
      },
      onError: (e: unknown) =>
        setError(e instanceof ApiError ? e.message : tc("unknownError")),
    };

    if (isEdit) {
      const emailChanged =
        normalizedEmail !==
        (editUser?.pendingEmail ?? editUser?.email ?? "").toLowerCase();
      update.mutate(
        {
          name: name.trim(),
          isActive,
          ...(normalizedEmail && emailChanged ? { email: normalizedEmail } : {}),
          ...(password ? { password } : {}),
          ...(isStudent ? { isApproved, groupId: groupId === "none" ? null : groupId } : {}),
        },
        onSettled,
      );
    } else {
      if (password.length < 8) return setError(t("passwordShort"));
      if (role === "parent" && studentIds.length === 0) {
        return setError(t("studentRequired"));
      }
      const input: CreateUserInput = {
        name: name.trim(),
        ...(normalizedEmail ? { email: normalizedEmail } : {}),
        ...(username.trim() ? { username: username.trim().toLowerCase() } : {}),
        password,
        role,
        ...(role === "student" && groupId !== "none" ? { groupId } : {}),
        ...(role === "parent" && studentIds.length > 0 ? { studentIds } : {}),
      };
      create.mutate(input, onSettled);
    }
  }

  return (
    <>
      <DialogBody className="space-y-4">
        {error && (
          <div className="rounded-[8px] border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger">
            {error}
          </div>
        )}

        {!isEdit && roleOptions.length > 1 && (
          <Field label={t("role")}>
            <div className="flex flex-wrap gap-2">
              {roleOptions.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRole(r)}
                  aria-pressed={role === r}
                  className={cn(
                    "rounded-[8px] border px-3 py-2 text-sm font-medium transition-colors",
                    role === r
                      ? "border-brand bg-brand-subtle text-brand-subtle-fg"
                      : "border-border bg-surface text-fg-muted hover:bg-surface-hover",
                  )}
                >
                  {tr(r)}
                </button>
              ))}
            </div>
          </Field>
        )}

        <Field label={tc("name")} htmlFor="uname">
          <Input id="uname" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>

        {!isEdit && (
          <Field label={t("username")} hint={t("usernameHint")} htmlFor="uusername">
            <Input
              id="uusername"
              value={username}
              onChange={(e) => setUsernameOverride(e.target.value)}
              autoComplete="off"
            />
          </Field>
        )}

        <Field
          label={t("emailOptional")}
          hint={t("emailOptionalHint")}
          htmlFor="uemail"
        >
          <Input
            id="uemail"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t("emailPlaceholder")}
          />
        </Field>

        {isEdit && editUser && (editUser.email || editUser.pendingEmail) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-border bg-bg-subtle px-3 py-2">
            <div className="min-w-0 text-xs">
              <p className="truncate text-fg-muted">
                {editUser.pendingEmail ?? editUser.email}
              </p>
              <p className={cn("mt-0.5", editUser.emailVerified ? "text-success" : "text-warning")}>
                {editUser.pendingEmail
                  ? t("emailPending")
                  : editUser.emailVerified
                    ? t("emailVerified")
                    : t("emailUnverified")}
              </p>
            </div>
            {(!editUser.emailVerified || editUser.pendingEmail) && (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={sendVerification.isPending}
                  onClick={() =>
                    sendVerification.mutate(editUser.id, {
                      onSuccess: () => toast.success(t("verificationSent")),
                      onError: (e) =>
                        setError(e instanceof ApiError ? e.message : tc("unknownError")),
                    })
                  }
                >
                  {t("sendVerification")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={manualVerify.isPending}
                  onClick={() =>
                    manualVerify.mutate(editUser.id, {
                      onSuccess: () => {
                        toast.success(t("manualVerified"));
                        onClose();
                      },
                      onError: (e) =>
                        setError(e instanceof ApiError ? e.message : tc("unknownError")),
                    })
                  }
                >
                  {t("manualVerify")}
                </Button>
              </div>
            )}
          </div>
        )}

        <Field
          label={isEdit ? t("passwordReset") : t("password")}
          hint={isEdit ? undefined : t("passwordGeneratedHint")}
          htmlFor="upass"
        >
          <div className="flex gap-2">
            <Input
              id="upass"
              type={isEdit ? "password" : "text"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              placeholder={isEdit ? "••••••" : tc("save")}
              className="font-mono"
            />
            {!isEdit && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setPassword(generateTempPassword())}
                aria-label={t("regeneratePassword")}
                title={t("regeneratePassword")}
              >
                <RefreshCw className="size-4" />
              </Button>
            )}
          </div>
        </Field>

        {!isEdit && role === "parent" && (
          <Field label={t("children")} hint={t("childrenHint")}>
            <div className="max-h-44 space-y-1 overflow-y-auto rounded-[8px] border border-border p-2">
              {(studentsQ.data ?? []).map((s) => (
                <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-surface-hover">
                  <input
                    type="checkbox"
                    checked={studentIds.includes(s.id)}
                    onChange={(e) =>
                      setStudentIds((prev) =>
                        e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id),
                      )
                    }
                  />
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  {s.student?.groupName && (
                    <span className="text-xs text-fg-subtle">{s.student.groupName}</span>
                  )}
                </label>
              ))}
              {studentsQ.isLoading && <p className="px-1.5 py-1 text-sm text-fg-subtle">…</p>}
            </div>
          </Field>
        )}

        {isStudent && groups.length > 0 && (
          <Field label={tc("group")}>
            <Select value={groupId} onValueChange={setGroupId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{tc("notSelected")}</SelectItem>
                {groups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}

        {isEdit && (
          <div className="flex flex-wrap gap-2">
            <ToggleChip active={isActive} onClick={() => setIsActive((v) => !v)}>
              {isActive ? t("active") : t("inactive")}
            </ToggleChip>
            {isStudent && (
              <ToggleChip active={isApproved} onClick={() => setIsApproved((v) => !v)}>
                {ts("approved")}
              </ToggleChip>
            )}
          </div>
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {tc("cancel")}
        </Button>
        <Button onClick={submit} loading={pending}>
          {tc("save")}
        </Button>
      </DialogFooter>
    </>
  );
}

function ToggleChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
        active
          ? "border-success bg-success-bg text-success"
          : "border-border bg-surface text-fg-muted hover:bg-surface-hover",
      )}
    >
      {children}
    </button>
  );
}
