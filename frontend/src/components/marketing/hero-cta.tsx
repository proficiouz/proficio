"use client";

import { ArrowRight } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { SpecularButton } from "@/components/ui/specular-button";
import { useMe } from "@/hooks/use-me";

export function HeroCta({ label }: { label: string }) {
  const router = useRouter();
  const { data: me, isLoading } = useMe();
  const isLoggedIn = !!me?.user;

  if (isLoading) {
    return <span className="inline-flex h-12 w-44 animate-pulse rounded-[14px] bg-border/40" aria-hidden />;
  }

  if (isLoggedIn) return null;

  return (
    <SpecularButton
      size="md"
      radius={14}
      tint="#4D7CFF"
      tintOpacity={1}
      textColor="#06122E"
      lineColor="#A9BAFF"
      baseColor="#1E3A8A"
      intensity={1.2}
      shineSize={10}
      shineFade={40}
      thickness={1.2}
      followMouse
      proximity={250}
      onClick={() => router.push("/register")}
      className="shadow-lg shadow-brand/20"
    >
      {label}
      <ArrowRight className="size-5" />
    </SpecularButton>
  );
}
