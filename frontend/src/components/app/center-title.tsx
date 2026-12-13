"use client";

import * as React from "react";
import { useMe } from "@/hooks/use-me";
import { usePlatformBranding } from "@/hooks/use-acting-center";

/**
 * Phase 4 (§8.6): after login the tab title reflects the user's center
 * (acting center name wins). Public pages keep platform metadata from
 * the root layout; this only updates the title inside the app shell.
 */
export function CenterTitle() {
  const me = useMe();
  const { displayName } = usePlatformBranding(me.data?.user.role);

  React.useEffect(() => {
    if (displayName) document.title = displayName;
  }, [displayName]);

  return null;
}
