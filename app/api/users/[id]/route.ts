import { z } from "zod";
import { authorize, json, apiFailure, ApiError } from "@/lib/personnel-server";
import { createPasswordCredentials, validatePassword } from "@/lib/cf-auth";

export const dynamic = "force-dynamic";

const updateUserSchema = z
  .object({
    displayName: z.string().trim().min(2, "Ad soyad en az 2 karakter olmalıdır.").max(80).optional(),
    active: z.boolean().optional(),
    newPassword: z.string().min(8, "Yeni şifre en az 8 karakter olmalıdır.").max(256).optional(),
  })
  .strict();

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { db, user } = await authorize(request);
    if (user.role !== "admin") throw new ApiError(403, "Kullanıcı düzenleme ve şifre değiştirme yalnızca ana yöneticiye açıktır.");
    const { id } = await context.params;
    const target = await db
      .prepare("SELECT id, username, display_name, role, active FROM app_users WHERE id = ?")
      .bind(id)
      .first<{ id: string; username: string; display_name: string; role: string; active: number }>();
    if (!target) throw new ApiError(404, "Kullanıcı bulunamadı.");

    const text = await request.text();
    if (text.length > 8192) throw new ApiError(413, "İstek çok büyük.");
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new ApiError(400, "Güncelleme bilgileri okunamadı.");
    }
    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0].message);

    const nextActive = parsed.data.active !== undefined ? parsed.data.active : Boolean(target.active);
    if (!nextActive && target.id === user.userId) {
      throw new ApiError(400, "Kendi oturumunuzdaki hesabı pasife alamazsınız.");
    }
    if (!nextActive && target.active) {
      const countRow = await db.prepare("SELECT COUNT(*) AS count FROM app_users WHERE active = 1").first<{ count: number }>();
      if (Number(countRow?.count ?? 0) <= 1) {
        throw new ApiError(400, "Sistemde en az bir aktif kullanıcı kalmalıdır.");
      }
    }

    const nextDisplayName = parsed.data.displayName ?? target.display_name;
    const now = new Date().toISOString();
    const statements = [];

    if (parsed.data.newPassword) {
      const passErr = validatePassword(parsed.data.newPassword);
      if (passErr) throw new ApiError(400, passErr);
      const { salt, hash } = createPasswordCredentials(parsed.data.newPassword);
      statements.push(
        db
          .prepare(
            "UPDATE app_users SET display_name = ?, active = ?, salt = ?, password_hash = ?, failed_attempts = 0, locked_until = 0, updated_at = ? WHERE id = ?",
          )
          .bind(nextDisplayName, Number(nextActive), salt, hash, now, target.id),
      );
      statements.push(db.prepare("DELETE FROM app_sessions WHERE user_id = ?").bind(target.id));
    } else {
      statements.push(
        db
          .prepare("UPDATE app_users SET display_name = ?, active = ?, updated_at = ? WHERE id = ?")
          .bind(nextDisplayName, Number(nextActive), now, target.id),
      );
      if (!nextActive) {
        statements.push(db.prepare("DELETE FROM app_sessions WHERE user_id = ?").bind(target.id));
      }
    }

    await db.batch(statements);

    return json({
      user: {
        id: target.id,
        username: target.username,
        displayName: nextDisplayName,
        role: target.role,
        active: nextActive,
        updatedAt: now,
      },
    });
  } catch (error) {
    return apiFailure(error);
  }
}
