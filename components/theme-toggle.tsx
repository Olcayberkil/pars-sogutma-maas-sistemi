"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

export default function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const dark = mounted && resolvedTheme === "dark";
  const label = dark ? "Açık temaya geç" : "Gece moduna geç";

  return (
    <button type="button" className="icon-btn theme-toggle" aria-label={label} title={label} aria-pressed={dark} disabled={!mounted} onClick={() => setTheme(dark ? "light" : "dark")}>
      {dark ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
    </button>
  );
}
