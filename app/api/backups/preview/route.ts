import { authorize, apiFailure, json } from '@/lib/personnel-server';
import { previewBackup, readBackupInput } from '@/lib/backup-server';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try { const { db } = await authorize(request); return json(await previewBackup(db, await readBackupInput(request))); }
  catch (error) { return apiFailure(error); }
}
