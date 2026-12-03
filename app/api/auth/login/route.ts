import { cookies } from "next/headers";
import { COOKIE_NAME, SESSION_SECONDS, signIn } from "@/lib/cf-auth";
import { isSameOrigin } from "@/lib/local-origin";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return Response.json({ error: "İşleme izin verilmedi." }, { status: 403 });
  let input: unknown;
  try {
    const text = await request.text();
    if (text.length > 4096) throw new Error();
    input = JSON.parse(text);
  } catch {
    return Response.json({ error: "Giriş bilgileri okunamadı." }, { status: 400 });
  }
  if (
    !input ||
    typeof input !== "object" ||
    !("username" in input) ||
    !("password" in input) ||
    typeof input.username !== "string" ||
    typeof input.password !== "string" ||
    input.username.length > 40 ||
    input.password.length > 256
  ) {
    return Response.json({ error: "Kullanıcı adı ve şifreyi kontrol edin." }, { status: 400 });
  }
  const result = await signIn(input.username, input.password);
  if (!result.ok) return Response.json({ error: result.message }, { status: result.status });
  (await cookies()).set(COOKIE_NAME, result.token, {
    httpOnly: true,
    sameSite: "strict",
    secure: new URL(request.url).protocol === "https:",
    maxAge: SESSION_SECONDS,
    path: "/",
  });
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
