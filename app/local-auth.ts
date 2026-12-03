import { cookies } from "next/headers";
import { COOKIE_NAME, readSession } from "@/lib/cf-auth";

export async function getLocalUser() {
  return readSession((await cookies()).get(COOKIE_NAME)?.value);
}
