import { authorize, apiFailure, json } from '@/lib/personnel-server';
import { backupStatus } from '@/lib/backup-server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { db } = await authorize(request);
    return json(await backupStatus(db));
  } catch (error) {
    return apiFailure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { db, user } = await authorize(request);
    const now = new Date().toISOString();
    const who = user.displayName || user.email || 'Kullanıcı';
    await db.batch([
      db
        .prepare("INSERT INTO app_config (key, value) VALUES ('last_backup_exported_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .bind(now),
      db
        .prepare("INSERT INTO app_config (key, value) VALUES ('last_backup_exported_by', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .bind(who),
    ]);
    return json({ lastExportedAt: now, lastExportedBy: who });
  } catch (error) {
    return apiFailure(error);
  }
}
