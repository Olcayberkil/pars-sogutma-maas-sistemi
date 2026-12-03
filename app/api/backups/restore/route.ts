import { authorize, apiFailure, json } from '@/lib/personnel-server';
import { restoreBackup, readBackupInput } from '@/lib/backup-server';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try { const { db, user } = await authorize(request); return json(await restoreBackup(db, user.userId, await readBackupInput(request))); }
  catch (error) { return apiFailure(error); }
}
