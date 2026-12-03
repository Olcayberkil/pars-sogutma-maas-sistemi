import { authorize, apiFailure, json } from '@/lib/personnel-server';
import { readBusinessSnapshot } from '@/lib/backup-server';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try { const { db } = await authorize(request); return json((await readBusinessSnapshot(db)).backup); }
  catch (error) { return apiFailure(error); }
}
