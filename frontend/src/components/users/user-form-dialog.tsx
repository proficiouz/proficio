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
import {
  useCreateUser,
  useManualVerifyUser,
  useSendUserVerification,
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

  const [name, setName] = React.useState(editUser?.name ?? "");
  const [email, setEmail] = React.useState(editUser?.email ?? "");
  const [password, setPassword] = React.useState("");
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
    if (!isEdit && !normalizedEmail) return setError(t("emailRequired"));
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
      const input: CreateUserInput = {
        name: name.trim(),
        email: normalizedEmail,
        password,
        role,
        ...(role === "student" && groupId !== "none" ? { groupId } : {}),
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

        <Field
          label={isEdit ? t("emailOptional") : t("email")}
          hint={isEdit ? t("emailOptionalHint") : t("emailHint")}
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

        <Field label={isEdit ? t("passwordReset") : t("password")} htmlFor="upass">
          <Input
            id="upass"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            placeholder={isEdit ? "••••••" : tc("save")}
          />
        </Field>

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
