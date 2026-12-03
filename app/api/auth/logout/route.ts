import { cookies } from "next/headers";
import { COOKIE_NAME, signOut } from "@/lib/cf-auth";
import { isSameOrigin } from "@/lib/local-origin";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return new Response("İşleme izin verilmedi.", { status: 403 });
  const store = await cookies();
  await signOut(store.get(COOKIE_NAME)?.value);
  store.delete(COOKIE_NAME);
  return new Response(null, { status: 303, headers: { Location: "/giris", "Cache-Control": "no-store" } });
}
