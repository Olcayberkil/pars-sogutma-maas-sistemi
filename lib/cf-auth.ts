import { randomBytes, scryptSync, timingSafeEqual, createHash } from "node:crypto";
import { env } from "./local-env";

export const COOKIE_NAME = "pars_session";
export const SESSION_SECONDS = 8 * 60 * 60;

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
const passwordKey = (password: string, salt: string) => scryptSync(password, salt, 64);

export function createPasswordCredentials(password: string) {
  const salt = randomBytes(24).toString("hex");
  const hash = passwordKey(password, salt).toString("hex");
  return { salt, hash };
}

export function normalizeUsername(raw: string) {
  return raw.trim().toLowerCase();
}

export function validateUsername(username: string): string | null {
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
    return "Kullanıcı adı 3–40 karakter olmalı; küçük İngilizce harf, rakam, nokta, tire veya alt çizgi kullanın.";
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (typeof password !== "string" || password.length < 8 || password.length > 256) {
    return "Şifre en az 8, en fazla 256 karakter olmalıdır.";
  }
  return null;
}

type UserRow = {
  id: string;
  username: string;
  display_name: string;
  role: string;
  salt: string;
  password_hash: string;
  active: number;
  failed_attempts: number;
  locked_until: number;
};

export async function signIn(username: string, password: string): Promise<
  | { ok: true; token: string }
  | { ok: false; status: number; message: string }
> {
  const db = env.DB;
  if (!db) return { ok: false, status: 503, message: "Veritabanı bağlantısı henüz hazır değil." };
  const normalized = normalizeUsername(username);
  const account = await db
    .prepare("SELECT * FROM app_users WHERE username = ?")
    .bind(normalized)
    .first<UserRow>();
  const now = Date.now();

  if (!account) {
    // Constant-time dummy scrypt to avoid username enumeration timing leaks
    passwordKey(password, "00000000000000000000000000000000");
    return { ok: false, status: 401, message: "Kullanıcı adı veya şifre hatalı." };
  }
  if (!account.active) {
    return { ok: false, status: 403, message: "Bu kullanıcı hesabı pasif durumda. Yöneticiyle iletişime geçin." };
  }
  if (Number(account.locked_until) > now) {
    return { ok: false, status: 429, message: "Çok sayıda hatalı giriş oldu. 15 dakika sonra tekrar deneyin." };
  }

  const matches = timingSafeEqual(
    passwordKey(password, account.salt),
    Buffer.from(account.password_hash, "hex"),
  );

  if (!matches) {
    const failures = Number(account.locked_until) ? 1 : Number(account.failed_attempts) + 1;
    await db
      .prepare("UPDATE app_users SET failed_attempts = ?, locked_until = ? WHERE id = ?")
      .bind(failures, failures >= 8 ? now + 15 * 60 * 1000 : 0, account.id)
      .run();
    return { ok: false, status: 401, message: "Kullanıcı adı veya şifre hatalı." };
  }

  const token = randomBytes(32).toString("base64url");
  await db.batch([
    db.prepare("UPDATE app_users SET failed_attempts = 0, locked_until = 0 WHERE id = ?").bind(account.id),
    db.prepare("DELETE FROM app_sessions WHERE expires_at <= ?").bind(now),
    db
      .prepare("INSERT INTO app_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
      .bind(tokenHash(token), account.id, now + SESSION_SECONDS * 1000),
  ]);
  return { ok: true, token };
}

export async function readSession(token: string | undefined) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const db = env.DB;
  if (!db) return null;
  const row = await db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.role, u.active, s.expires_at
       FROM app_sessions s
       JOIN app_users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .bind(tokenHash(token))
    .first<{
      id: string;
      username: string;
      display_name: string;
      role: string;
      active: number;
      expires_at: number;
    }>();
  if (!row || !row.active || Number(row.expires_at) <= Date.now()) return null;
  return {
    userId: row.id,
    displayName: row.display_name || row.username,
    email: row.username,
    fullName: row.display_name || null,
    role: row.role,
  };
}

export async function signOut(token: string | undefined) {
  if (typeof token !== "string") return;
  const db = env.DB;
  if (!db) return;
  await db.prepare("DELETE FROM app_sessions WHERE token_hash = ?").bind(tokenHash(token)).run();
}

export async function changeOwnPassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  currentToken?: string,
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  const db = env.DB;
  if (!db) return { ok: false, status: 503, message: "Veritabanı bağlantısı henüz hazır değil." };
  const passErr = validatePassword(newPassword);
  if (passErr) return { ok: false, status: 400, message: passErr };
  if (currentPassword === newPassword) {
    return { ok: false, status: 400, message: "Yeni şifre mevcut şifreden farklı olmalıdır." };
  }
  const account = await db
    .prepare("SELECT id, salt, password_hash, active FROM app_users WHERE id = ?")
    .bind(userId)
    .first<{ id: string; salt: string; password_hash: string; active: number }>();
  if (!account || !account.active) {
    return { ok: false, status: 403, message: "Aktif kullanıcı hesabı bulunamadı." };
  }
  const matches = timingSafeEqual(
    passwordKey(currentPassword, account.salt),
    Buffer.from(account.password_hash, "hex"),
  );
  if (!matches) {
    return { ok: false, status: 401, message: "Mevcut şifreniz hatalı." };
  }
  const { salt, hash } = createPasswordCredentials(newPassword);
  const now = new Date().toISOString();
  const keepHash = typeof currentToken === "string" ? tokenHash(currentToken) : "";
  await db.batch([
    db
      .prepare(
        "UPDATE app_users SET salt = ?, password_hash = ?, failed_attempts = 0, locked_until = 0, updated_at = ? WHERE id = ?",
      )
      .bind(salt, hash, now, userId),
    keepHash
      ? db.prepare("DELETE FROM app_sessions WHERE user_id = ? AND token_hash != ?").bind(userId, keepHash)
      : db.prepare("DELETE FROM app_sessions WHERE user_id = ?").bind(userId),
  ]);
  return { ok: true };
}
