import { z } from "zod";
import { authorize, json, apiFailure, ApiError } from "@/lib/personnel-server";
import { createPasswordCredentials, normalizeUsername, validatePassword, validateUsername } from "@/lib/cf-auth";

export const dynamic = "force-dynamic";

const createUserSchema = z
  .object({
    username: z.string().trim().min(3).max(40),
    displayName: z.string().trim().min(2, "Ad soyad en az 2 karakter olmalıdır.").max(80),
    password: z.string().min(8, "Şifre en az 8 karakter olmalıdır.").max(256),
  })
  .strict();

export async function GET(request: Request) {
  try {
    const { db, user } = await authorize(request);
    if (user.role !== "admin") throw new ApiError(403, "Kullanıcı listesi yalnızca ana yöneticiye açıktır.");
    const rows = await db
      .prepare(
        `SELECT id, username, display_name AS displayName, role, active, created_at AS createdAt, updated_at AS updatedAt
         FROM app_users
         ORDER BY active DESC, created_at ASC`,
      )
      .all<Record<string, unknown>>();
    return json({
      currentUserId: user.userId,
      users: rows.results.map((r) => ({
        id: String(r.id),
        username: String(r.username),
        displayName: String(r.displayName),
        role: String(r.role),
        active: Boolean(r.active),
        createdAt: String(r.createdAt),
        updatedAt: String(r.updatedAt),
      })),
    });
  } catch (error) {
    return apiFailure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { db, user } = await authorize(request);
    if (user.role !== "admin") throw new ApiError(403, "Yeni kullanıcı yalnızca ana yönetici tarafından eklenebilir.");
    const text = await request.text();
    if (text.length > 8192) throw new ApiError(413, "İstek çok büyük.");
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new ApiError(400, "Kullanıcı bilgileri okunamadı.");
    }
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0].message);

    const username = normalizeUsername(parsed.data.username);
    const usernameErr = validateUsername(username);
    if (usernameErr) throw new ApiError(400, usernameErr);
    const passErr = validatePassword(parsed.data.password);
    if (passErr) throw new ApiError(400, passErr);

    const existing = await db.prepare("SELECT id FROM app_users WHERE username = ?").bind(username).first();
    if (existing) throw new ApiError(409, "Bu kullanıcı adı zaten kayıtlı.");

    const id = `user-${crypto.randomUUID()}`;
    const { salt, hash } = createPasswordCredentials(parsed.data.password);
    const now = new Date().toISOString();

    await db
      .prepare(
        `INSERT INTO app_users (id, username, display_name, role, salt, password_hash, active, failed_attempts, locked_until, created_at, updated_at)
         VALUES (?, ?, ?, 'staff', ?, ?, 1, 0, 0, ?, ?)`,
      )
      .bind(id, username, parsed.data.displayName, salt, hash, now, now)
      .run();

    return json(
      {
        user: {
          id,
          username,
          displayName: parsed.data.displayName,
          role: "staff",
          active: true,
          createdAt: now,
          updatedAt: now,
        },
      },
      201,
    );
  } catch (error) {
    return apiFailure(error);
  }
}
