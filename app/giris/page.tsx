"use client";
import { useState, useEffect, type FormEvent } from 'react';
import { useTheme } from 'next-themes';
import { Moon, Sun } from 'lucide-react';

export default function Login() {
  const [username, setUsername] = useState(''), [password, setPassword] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);
  const isDark = mounted && resolvedTheme === 'dark';

  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return; setBusy(true); setError('');
    try {
      const response = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
      const data: unknown = await response.json();
      if (!response.ok) throw new Error(data && typeof data === 'object' && 'error' in data && typeof data.error === 'string' ? data.error : 'Giriş yapılamadı.');
      window.location.assign('/');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Sunucuya ulaşılamadı.'); setBusy(false); }
  }

  return (
    <main className="pars-login-shell">
      <button
        type="button"
        className="pars-login-theme-btn"
        aria-label={isDark ? 'Açık temaya geç' : 'Koyu temaya geç'}
        aria-pressed={isDark}
        onClick={() => setTheme(isDark ? 'light' : 'dark')}
      >
        {isDark ? <Sun size={18} /> : <Moon size={18} />}
      </button>
      <form onSubmit={submit} className="pars-login-card">
        <div className="pars-login-logo">
          <img src="/branding/pars-sogutma-logo.png" alt="Pars Soğutma" />
        </div>
        <h1>Personel ve maaş</h1>
        <p className="pars-login-subtitle">Ofis yönetici hesabınızla giriş yapın.</p>
        <fieldset disabled={busy} className="pars-login-fieldset">
          <label className="pars-login-field">
            Kullanıcı adı
            <input autoFocus required autoComplete="username" maxLength={40} value={username} onChange={e => setUsername(e.target.value)} />
          </label>
          <label className="pars-login-field">
            Şifre
            <input type="password" required autoComplete="current-password" maxLength={256} value={password} onChange={e => setPassword(e.target.value)} />
          </label>
          {error && <p role="alert" className="pars-login-error">{error}</p>}
          <button type="submit" className="pars-login-submit">{busy ? 'Giriş yapılıyor…' : 'Giriş yap'}</button>
        </fieldset>
        <p className="pars-login-footnote">Hesap bilgileri sunucu bilgisayarda kurulum sırasında belirlenir.</p>
      </form>
    </main>
  );
}
