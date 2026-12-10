"use client";

import * as React from "react";

// Keep the existing theme API while applying the shared Proficio palette.

interface UseThemeProps {
  themes: string[];
  forcedTheme?: string | undefined;
  setTheme: React.Dispatch<React.SetStateAction<string>>;
  theme?: string | undefined;
  resolvedTheme?: string | undefined;
  systemTheme?: undefined;
}

const ThemeContext = React.createContext<UseThemeProps | undefined>(undefined);

export function useTheme(): UseThemeProps {
  const ctx = React.useContext(ThemeContext);
  if (ctx) return ctx;
  return {
    themes: ["light"],
    setTheme: () => {},
    theme: "light",
    resolvedTheme: "light",
    systemTheme: undefined,
    forcedTheme: "light",
  };
}

interface ThemeProviderProps extends React.PropsWithChildren {
  forcedTheme?: string | undefined;
  defaultTheme?: string | undefined;
  enableSystem?: boolean | undefined;
  attribute?: unknown;
  storageKey?: string | undefined;
  themes?: string[] | undefined;
  disableTransitionOnChange?: boolean | undefined;
  enableColorScheme?: boolean | undefined;
  value?: unknown;
  nonce?: string;
}

export function ThemeProvider({
  children,
  storageKey = "theme",
}: ThemeProviderProps) {
  // Clear the previous dark preference so portalled UI shares the page theme.
  React.useEffect(() => {
    try {
      localStorage.removeItem(storageKey);
      localStorage.setItem(storageKey, "light");
    } catch {}
    const el = document.documentElement;
    el.classList.remove("dark");
    el.classList.add("light");
    el.style.colorScheme = "light";
  }, [storageKey]);

  const setTheme = React.useCallback(() => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.remove("dark");
      document.documentElement.classList.add("light");
      document.documentElement.style.colorScheme = "light";
    }
  }, []) as React.Dispatch<React.SetStateAction<string>>;

  const providerValue = React.useMemo<UseThemeProps>(
    () => ({
      theme: "light",
      setTheme,
      forcedTheme: "light",
      resolvedTheme: "light",
      systemTheme: undefined,
      themes: ["light"],
    }),
    [setTheme],
  );

  return (
    <ThemeContext.Provider value={providerValue}>
      {children}
    </ThemeContext.Provider>
  );
}
