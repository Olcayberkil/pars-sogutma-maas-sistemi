import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { getSqlite } from './local-db.mjs';

export const COOKIE_NAME = 'pars_session';
export const SESSION_SECONDS = 8 * 60 * 60;
const tokenHash = token => createHash('sha256').update(token).digest('hex');
const passwordKey = (password, salt) => scryptSync(password, salt, 64);
export function hasAdministrator() { return Boolean(getSqlite().prepare('SELECT id FROM local_admin WHERE id=1').get()); }

export function setAdministrator(username, password) {
  username = username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new Error('Kullanıcı adı 3–40 karakter olmalı; küçük İngilizce harf, rakam, nokta, tire veya alt çizgi kullanın.');
  if (typeof password !== 'string' || password.length < 12 || password.length > 256) throw new Error('Şifre 12–256 karakter olmalı.');
  const salt = randomBytes(24).toString('hex'), hash = passwordKey(password, salt).toString('hex');
  const db = getSqlite(); db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('INSERT INTO local_admin(id,username,salt,password_hash) VALUES (1,?,?,?) ON CONFLICT(id) DO UPDATE SET username=excluded.username,salt=excluded.salt,password_hash=excluded.password_hash,failed_attempts=0,locked_until=0').run(username, salt, hash);
    db.exec('DELETE FROM local_sessions; COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

export function signIn(username, password) {
  const db = getSqlite(), account = db.prepare('SELECT * FROM local_admin WHERE id=1').get(), now = Date.now();
  if (!account) return { ok: false, status: 503, message: 'Sunucu bilgisayarda önce KURULUM.cmd dosyasını çalıştırın.' };
  if (Number(account.locked_until) > now) return { ok: false, status: 429, message: 'Çok sayıda hatalı giriş oldu. 15 dakika sonra tekrar deneyin.' };
  const matches = timingSafeEqual(passwordKey(password, account.salt), Buffer.from(account.password_hash, 'hex')) && username.trim().toLowerCase() === account.username;
  if (!matches) {
    const failures = Number(account.locked_until) ? 1 : Number(account.failed_attempts) + 1;
    db.prepare('UPDATE local_admin SET failed_attempts=?,locked_until=? WHERE id=1').run(failures, failures >= 8 ? now + 15 * 60 * 1000 : 0);
    return { ok: false, status: 401, message: 'Kullanıcı adı veya şifre hatalı.' };
  }
  const token = randomBytes(32).toString('base64url');
  db.prepare('UPDATE local_admin SET failed_attempts=0,locked_until=0 WHERE id=1').run();
  db.prepare('DELETE FROM local_sessions WHERE expires_at <= ?').run(now);
  db.prepare('INSERT INTO local_sessions(token_hash,expires_at) VALUES (?,?)').run(tokenHash(token), now + SESSION_SECONDS * 1000);
  return { ok: true, token };
}

export function readSession(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const db = getSqlite();
  const session = db.prepare('SELECT expires_at FROM local_sessions WHERE token_hash=?').get(tokenHash(token));
  if (!session || Number(session.expires_at) <= Date.now()) return null;
  const admin = db.prepare('SELECT username FROM local_admin WHERE id=1').get();
  return admin ? { userId: 'local-admin', displayName: admin.username, email: admin.username, fullName: null } : null;
}
export function signOut(token) { if (typeof token === 'string') getSqlite().prepare('DELETE FROM local_sessions WHERE token_hash=?').run(tokenHash(token)); }
