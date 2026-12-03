import { getLocalUser } from "./local-auth";
import PersonnelApp from "./personnel-app";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getLocalUser();
  return <PersonnelApp user={user ? { displayName: user.displayName, email: user.email, role: user.role } : null} signInUrl="/giris" signOutUrl="/cikis" />;
}
