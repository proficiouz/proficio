"use client";

import * as React from "react";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { TiltCard } from "@/components/ui/tilt-card";
import { cn, safeHref } from "@/lib/utils";

/** All profiles and achievements come from the existing CMS. */
export interface TeacherProfile {
  id: string;
  name: string;
  title?: string | null;
  achievement?: string | null;
  photoUrl?: string | null;
  profileUrl?: string | null;
  badge?: string | null;
}

export function TeacherProfileCard({
  teacher,
  active = false,
}: {
  teacher: TeacherProfile;
  active?: boolean;
}) {
  const t = useTranslations("marketing");
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null);
  const showPhoto = !!teacher.photoUrl && failedUrl !== teacher.photoUrl;
  const profileUrl = safeHref(teacher.profileUrl);
  const initials = teacher.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  return (
    <TiltCard
      maxTilt={3}
      glare={false}
      className={cn(
        "teacher-profile group overflow-hidden rounded-[26px] border-2 border-fg bg-surface",
        active && "teacher-profile--active",
      )}
    >
      <div className="teacher-photo relative aspect-[4/4.3] overflow-hidden border-b-2 border-fg bg-brand-subtle">
        {showPhoto ? (
          // CMS image hosts vary; a native image also supports the error fallback.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={teacher.photoUrl!}
            alt={teacher.name}
            loading="lazy"
            decoding="async"
            onError={() => setFailedUrl(teacher.photoUrl!)}
            className="h-full w-full object-cover object-top transition-transform duration-700 group-hover:scale-105 motion-reduce:transform-none"
          />
        ) : (
          <div aria-hidden="true" className="teacher-monogram">
            <span className="teacher-monogram-ring" />
            <span>{initials}</span>
            <Sparkles className="absolute top-5 right-5 size-7" />
          </div>
        )}
        {teacher.badge && (
          <span className="absolute top-4 left-4 rounded-full border border-fg bg-highlight px-3 py-1 text-xs font-semibold text-fg">
            {teacher.badge}
          </span>
        )}
      </div>
      <div className="p-5 sm:p-6">
        <h3 className="text-xl leading-tight font-bold tracking-tight text-fg">
          {teacher.name}
        </h3>
        <p className="mt-2 text-sm text-fg-muted">
          {teacher.title || t("teacherRole")}
        </p>
        {teacher.achievement && (
          <p className="mt-4 inline-flex rounded-full border border-fg bg-highlight px-3 py-1.5 text-xs font-semibold text-fg">
            {teacher.achievement}
          </p>
        )}
        {profileUrl && (
          <a
            href={profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="editorial-link mt-4 w-full text-fg"
          >
            {t("teachersViewProfile")}
            <ArrowUpRight className="size-4" />
          </a>
        )}
      </div>
    </TiltCard>
  );
}
