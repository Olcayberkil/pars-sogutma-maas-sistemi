import { z } from "zod";
import { authorize, json, apiFailure, ApiError } from "@/lib/personnel-server";

export const dynamic = "force-dynamic";

const schema = z
  .object({
    phone: z.string().trim().max(40),
    name: z.string().trim().max(80).optional().default(""),
  })
  .strict();

export async function GET(request: Request) {
  try {
    const { db } = await authorize(request);
    const rows = await db
      .prepare("SELECT key, value FROM app_config WHERE key IN ('company_whatsapp_phone', 'company_whatsapp_name')")
      .all<{ key: string; value: string }>();
    const map = new Map((rows.results || []).map((r) => [r.key, r.value]));
    return json({
      phone: map.get("company_whatsapp_phone") ?? "",
      name: map.get("company_whatsapp_name") ?? "",
    });
  } catch (error) {
    return apiFailure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { db } = await authorize(request);
    const text = await request.text();
    if (text.length > 4096) throw new ApiError(413, "İstek çok büyük.");
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new ApiError(400, "WhatsApp bilgileri okunamadı.");
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0].message);
    await db.batch([
      db
        .prepare("INSERT INTO app_config (key, value) VALUES ('company_whatsapp_phone', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .bind(parsed.data.phone),
      db
        .prepare("INSERT INTO app_config (key, value) VALUES ('company_whatsapp_name', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .bind(parsed.data.name),
    ]);
    return json({ phone: parsed.data.phone, name: parsed.data.name });
  } catch (error) {
    return apiFailure(error);
  }
}
