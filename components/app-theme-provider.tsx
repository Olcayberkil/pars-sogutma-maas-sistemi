"use client";

import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";

export default function AppThemeProvider({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="data-theme" storageKey="pars-ui-theme" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
      {children}
    </ThemeProvider>
  );
}
