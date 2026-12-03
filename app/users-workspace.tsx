"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { UserPlus, KeyRound, ShieldCheck, CircleAlert, RefreshCw, Check, LoaderCircle, UserX, UserCheck } from "lucide-react";
import { api } from "@/lib/client-api";

type AppUser = {
  id: string;
  username: string;
  displayName: string;
  role: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

type Props = {
  authenticated: boolean;
  onNotice: (message: string) => void;
};

export default function UsersWorkspace({ authenticated, onNotice }: Props) {
  const [users, setUsers] = useState<AppUser[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string>("");
  const [loading, setLoading] = useState(authenticated);
  const [error, setError] = useState("");

  // Create form
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [passwordAgain, setPasswordAgain] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  // Password reset inline state
  const [resetTarget, setResetTarget] = useState<AppUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordAgain, setNewPasswordAgain] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [resetError, setResetError] = useState("");

  const load = useCallback(async () => {
    if (!authenticated) return;
    setLoading(true);
    setError("");
    try {
      const data = await api<{ currentUserId: string; users: AppUser[] }>("/api/users");
      setUsers(data.users);
      setCurrentUserId(data.currentUserId);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Kullanıcılar yüklenemedi.");
    } finally {
      setLoading(false);
    }
  }, [authenticated]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (creating) return;
    setCreateError("");
    if (password !== passwordAgain) {
      setCreateError("Şifreler birbiriyle eşleşmiyor.");
      return;
    }
    setCreating(true);
    try {
      const res = await api<{ user: AppUser }>("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName, username, password }),
      });
      setUsers((prev) => [...prev, res.user]);
      setDisplayName("");
      setUsername("");
      setPassword("");
      setPasswordAgain("");
      onNotice(`${res.user.displayName} (${res.user.username}) kullanıcısı eklendi.`);
    } catch (caught) {
      setCreateError(caught instanceof Error ? caught.message : "Kullanıcı oluşturulamadı.");
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(target: AppUser) {
    if (updatingId) return;
    setUpdatingId(target.id);
    try {
      const res = await api<{ user: AppUser }>(`/api/users/${encodeURIComponent(target.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !target.active }),
      });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? { ...u, active: res.user.active, updatedAt: res.user.updatedAt } : u)));
      onNotice(res.user.active ? `${target.displayName} tekrar aktif edildi.` : `${target.displayName} pasife alındı ve oturumları kapatıldı.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Kullanıcı durumu güncellenemedi.");
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleResetPassword(event: FormEvent) {
    event.preventDefault();
    if (!resetTarget || updatingId) return;
    setResetError("");
    if (newPassword !== newPasswordAgain) {
      setResetError("Yeni şifreler birbiriyle eşleşmiyor.");
      return;
    }
    setUpdatingId(resetTarget.id);
    try {
      await api(`/api/users/${encodeURIComponent(resetTarget.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword }),
      });
      onNotice(`${resetTarget.displayName} şifresi güncellendi ve açık oturumları kapatıldı.`);
      setResetTarget(null);
      setNewPassword("");
      setNewPasswordAgain("");
    } catch (caught) {
      setResetError(caught instanceof Error ? caught.message : "Şifre güncellenemedi.");
    } finally {
      setUpdatingId(null);
    }
  }

  if (!authenticated) return null;

  return (
    <div style={{ display: "grid", gap: 24 }}>
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Yeni kullanıcı ekle</h2>
            <p>Muhasebe veya ofis çalışanları için ayrı giriş hesabı oluşturun. Yeni kullanıcılar maaş, mesai, izin, ödeme ve raporlarda tam yetkilidir; ancak Kullanıcılar ekranını göremez ve başkalarının şifresini değiştiremez.</p>
          </div>
        </div>
        <form onSubmit={handleCreate} style={{ padding: 24 }}>
          <div className="form-grid">
            <label className="form-field">
              Ad soyad <span className="required">*</span>
              <input
                required
                minLength={2}
                maxLength={80}
                placeholder="Örn. Ayşe Yılmaz (Muhasebe)"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </label>
            <label className="form-field">
              Kullanıcı adı <span className="required">*</span>
              <input
                required
                minLength={3}
                maxLength={40}
                placeholder="Örn. muhasebe"
                autoComplete="off"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
              <small>Küçük İngilizce harf, rakam, nokta, tire veya alt çizgi.</small>
            </label>
            <label className="form-field">
              Şifre <span className="required">*</span>
              <input
                type="password"
                required
                minLength={8}
                maxLength={256}
                autoComplete="new-password"
                placeholder="En az 8 karakter"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <label className="form-field">
              Şifre tekrar <span className="required">*</span>
              <input
                type="password"
                required
                minLength={8}
                maxLength={256}
                autoComplete="new-password"
                placeholder="Şifreyi tekrar yazın"
                value={passwordAgain}
                onChange={(e) => setPasswordAgain(e.target.value)}
              />
            </label>
          </div>
          {createError && (
            <p className="form-error" role="alert" style={{ marginTop: 16 }}>
              <CircleAlert size={16} /> {createError}
            </p>
          )}
          <div style={{ marginTop: 18, display: "flex", justifyContent: "flex-end" }}>
            <button type="submit" className="btn primary" disabled={creating}>
              {creating ? <LoaderCircle size={17} className="spin" /> : <UserPlus size={17} />}
              {creating ? "Ekleniyor…" : "Kullanıcı oluştur"}
            </button>
          </div>
        </form>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Kayıtlı kullanıcılar</h2>
            <p>{users.filter((u) => u.active).length} aktif hesap · Tüm veriler Cloudflare D1 bulut veritabanında saklanır.</p>
          </div>
          <button className="icon-btn refresh-btn" aria-label="Kullanıcıları yenile" disabled={loading} onClick={() => void load()}>
            <RefreshCw size={17} className={loading ? "spin" : ""} />
          </button>
        </div>

        {error && (
          <div className="error-banner" role="alert" style={{ margin: 20 }}>
            <CircleAlert size={18} /> <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div style={{ padding: 28, textAlign: "center" }} className="muted">Kullanıcılar yükleniyor…</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="employee-table" style={{ width: "100%" }}>
              <thead>
                <tr>
                  <th>Ad soyad</th>
                  <th>Kullanıcı adı</th>
                  <th>Yetki</th>
                  <th>Durum</th>
                  <th style={{ textAlign: "right" }}>İşlemler</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isSelf = u.id === currentUserId;
                  return (
                    <tr key={u.id}>
                      <td>
                        <strong>{u.displayName}</strong>
                        {isSelf && <span className="current-tag" style={{ marginLeft: 8, padding: "2px 8px", borderRadius: 999, fontSize: 11 }}>Bu oturum</span>}
                      </td>
                      <td><code>{u.username}</code></td>
                      <td>{u.role === "admin" ? "Ana yönetici" : "Kullanıcı"}</td>
                      <td>
                        <span className={`status-tag ${u.active ? "active" : "inactive"}`}>
                          {u.active ? "Aktif" : "Pasif"}
                        </span>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div style={{ display: "inline-flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            className="btn secondary"
                            style={{ minHeight: 34, padding: "6px 12px" }}
                            disabled={updatingId === u.id}
                            onClick={() => {
                              setResetTarget(u);
                              setNewPassword("");
                              setNewPasswordAgain("");
                              setResetError("");
                            }}
                          >
                            <KeyRound size={14} /> Şifre değiştir
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              className="btn secondary"
                              style={{ minHeight: 34, padding: "6px 12px" }}
                              disabled={updatingId === u.id}
                              onClick={() => void handleToggleActive(u)}
                            >
                              {u.active ? <><UserX size={14} /> Pasife al</> : <><UserCheck size={14} /> Aktif et</>}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {resetTarget && (
          <form onSubmit={handleResetPassword} style={{ padding: 24, borderTop: "1px solid var(--line)" }}>
            <div className="form-section-heading" style={{ marginTop: 0 }}>
              <KeyRound size={17} />
              <h3>{resetTarget.displayName} ({resetTarget.username}) — Şifre yenile</h3>
              <span>Açık oturumlar kapatılır</span>
            </div>
            <div className="form-grid" style={{ marginTop: 12 }}>
              <label className="form-field">
                Yeni şifre <span className="required">*</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  maxLength={256}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </label>
              <label className="form-field">
                Yeni şifre tekrar <span className="required">*</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  maxLength={256}
                  autoComplete="new-password"
                  value={newPasswordAgain}
                  onChange={(e) => setNewPasswordAgain(e.target.value)}
                />
              </label>
            </div>
            {resetError && (
              <p className="form-error" role="alert" style={{ marginTop: 14 }}>
                <CircleAlert size={16} /> {resetError}
              </p>
            )}
            <div style={{ marginTop: 16, display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button type="button" className="btn secondary" onClick={() => setResetTarget(null)}>Vazgeç</button>
              <button type="submit" className="btn primary" disabled={updatingId === resetTarget.id}>
                {updatingId === resetTarget.id ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}
                Şifreyi kaydet
              </button>
            </div>
          </form>
        )}

        <div className="table-footer">
          <span>{users.length} kullanıcı kayıtlı</span>
          <span><ShieldCheck size={13} /> Her işlem yapan kullanıcının kimliğiyle denetim geçmişine işlenir</span>
        </div>
      </section>
    </div>
  );
}
