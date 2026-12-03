import { authorize, apiFailure, json } from '@/lib/personnel-server';
import { recoveryBackup } from '@/lib/backup-server';
export const dynamic = 'force-dynamic';
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try { const { db } = await authorize(request); return json(await recoveryBackup(db, (await context.params).id)); }
  catch (error) { return apiFailure(error); }
}
