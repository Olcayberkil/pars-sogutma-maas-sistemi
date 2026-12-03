"use client";
import { useEffect } from 'react';

export function usePersonnelRefresh(load: () => Promise<void>) {
  useEffect(() => {
    const refresh = () => { void load(); };
    window.addEventListener('focus', refresh);
    window.addEventListener('pars-personnel-updated', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pars-personnel-updated', refresh);
    };
  }, [load]);
}
