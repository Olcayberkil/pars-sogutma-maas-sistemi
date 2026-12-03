import { cookies } from "next/headers";
import { z } from "zod";
import { authorize, json, apiFailure, ApiError } from "@/lib/personnel-server";
import { COOKIE_NAME, changeOwnPassword } from "@/lib/cf-auth";

export const dynamic = "force-dynamic";

const schema = z
  .object({
    currentPassword: z.string().min(1, "Mevcut şifrenizi girin.").max(256),
    newPassword: z.string().min(8, "Yeni şifre en az 8 karakter olmalıdır.").max(256),
  })
  .strict();

export async function POST(request: Request) {
  try {
    const { user } = await authorize(request);
    const text = await request.text();
    if (text.length > 4096) throw new ApiError(413, "İstek çok büyük.");
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new ApiError(400, "Şifre bilgileri okunamadı.");
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0].message);
    const token = (await cookies()).get(COOKIE_NAME)?.value;
    const result = await changeOwnPassword(user.userId, parsed.data.currentPassword, parsed.data.newPassword, token);
    if (!result.ok) throw new ApiError(result.status, result.message);
    return json({ ok: true });
  } catch (error) {
    return apiFailure(error);
  }
}
