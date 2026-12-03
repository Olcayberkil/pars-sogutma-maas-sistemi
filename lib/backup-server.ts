import { z } from 'zod';
import { ApiError } from './personnel-server';
import { backupDigest, backupDifferences, emptyBackup, insertChunks, MAX_BACKUP_BYTES, MAX_BACKUP_RECORDS, TABLES, tableColumns, utf8Bytes, validateBackup, type BackupRecord, type PayrollBackup, type BackupPreview } from './backup-format';

const guard = 'EXISTS (SELECT 1 FROM backup_state WHERE id = 1 AND mutation_key = ?)';
const stale = () => new ApiError(409, 'Kayıtlar önizlemeden sonra değişti. Yedeği yeniden kontrol edip farkları inceleyin.');
const tooLarge = () => new ApiError(413, 'Tam yedek 4 MB veya 40.000 kayıt sınırını aşıyor. İşlem yapılmadı.');
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const restoreSchema = z.object({ backup: z.unknown(), digest: hash, expectedRevision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1_000_000), operationId: z.string().uuid(), confirmation: z.literal('GERİ YÜKLE') }).strict();
const previewSchema = z.object({ backup: z.unknown() }).strict();
export type RecoveryPoint = { id: string; createdAt: string; completedAt: string; byteCount: number };
export type BackupStatus = {
  counts: { table: string; count: number }[];
  revision: number;
  recoveryPoints: RecoveryPoint[];
  lastExportedAt?: string | null;
  lastExportedBy?: string | null;
};

export async function readBackupInput(request: Request): Promise<unknown> {
  const limit = MAX_BACKUP_BYTES + 65_536;
  if (Number(request.headers.get('content-length')) > limit) throw tooLarge();
  if (!request.body) throw new ApiError(400, 'Yedek dosyası gönderilmedi.');
  const reader = request.body.getReader(), pieces: Uint8Array[] = []; let size = 0;
  try {
    while (true) {
      const part = await reader.read(); if (part.done) break;
      size += part.value.byteLength;
      if (size > limit) { await reader.cancel(); throw tooLarge(); }
      pieces.push(part.value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const piece of pieces) { bytes.set(piece, offset); offset += piece.byteLength; }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw new ApiError(400, 'Yedek dosyası okunamadı.'); }
}
function validated(value: unknown) {
  try { return validateBackup(value); }
  catch (error) { throw new ApiError(400, error instanceof Error ? error.message : 'Yedek doğrulanamadı.'); }
}
function parsed<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new ApiError(400, 'İstek geçersiz. Yedeği kontrol edin ve geri yükleme onayını yazın.');
  return result.data;
}
const revisionOf = (result: D1Result) => Number((result.results[0] as { revision?: number } | undefined)?.revision);
export async function backupStatus(db: D1Database): Promise<BackupStatus> {
  // D1 limits the number of terms in compound SELECTs more strictly than
  // desktop SQLite. Keep the reads in one coherent batch without UNION ALL.
  const result = await db.batch([
    ...TABLES.map(table => db.prepare(`SELECT COUNT(*) AS count FROM ${table}`)),
    db.prepare('SELECT revision FROM backup_state WHERE id = 1'),
    db.prepare('SELECT id, created_at AS createdAt, completed_at AS completedAt, byte_count AS byteCount FROM backup_snapshots WHERE completed_at IS NOT NULL ORDER BY completed_at DESC, id DESC LIMIT 20'),
    db.prepare("SELECT key, value FROM app_config WHERE key IN ('last_backup_exported_at', 'last_backup_exported_by')"),
  ]);
  const metaRows = (result[TABLES.length + 2]?.results || []) as { key: string; value: string }[];
  const meta = new Map(metaRows.map((r) => [r.key, r.value]));
  return {
    counts: TABLES.map((table, i) => ({ table, count: Number((result[i].results[0] as { count: number }).count) })),
    revision: revisionOf(result[TABLES.length]),
    recoveryPoints: result[TABLES.length + 1].results as RecoveryPoint[],
    lastExportedAt: meta.get('last_backup_exported_at') ?? null,
    lastExportedBy: meta.get('last_backup_exported_by') ?? null,
  };
}

export async function readBusinessSnapshot(db: D1Database): Promise<{ backup: PayrollBackup; revision: number; versionFloor: number }> {
  // Count exact JSON values before fetching rows. json_array stays below D1's
  // function-argument limit; object property names are accounted for separately.
  const estimateQueries = TABLES.map(table => {
    const columns = tableColumns(table), overhead = columns.reduce((n, name) => n + utf8Bytes(name) + 3, 0) + 1;
    return db.prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(LENGTH(CAST(json_array(${columns.join(',')}) AS BLOB)) + ${overhead}), 0) AS bytes FROM ${table}`);
  });
  const estimates = await db.batch([db.prepare('SELECT revision, version_floor FROM backup_state WHERE id = 1'), ...estimateQueries]);
  const revision = revisionOf(estimates[0]), stats = estimates.slice(1).map(result => result.results[0] as { count: number; bytes: number });
  if (!Number.isSafeInteger(revision)) throw new ApiError(503, 'Yedekleme hizmeti henüz hazır değil.');
  if (stats.reduce((n, row) => n + row.count, 0) > MAX_BACKUP_RECORDS || stats.reduce((n, row) => n + row.bytes, 1024) > MAX_BACKUP_BYTES) throw tooLarge();
  const results = await db.batch([
    db.prepare('SELECT revision FROM backup_state WHERE id = 1'),
    ...TABLES.map(table => db.prepare(`SELECT ${tableColumns(table).join(',')} FROM ${table} WHERE (SELECT revision FROM backup_state WHERE id = 1) = ?`).bind(revision)),
  ]);
  if (revisionOf(results[0]) !== revision) throw stale();
  const data = emptyBackup();
  TABLES.forEach((table, i) => { (data.tables as Record<string, unknown>)[table] = results[i + 1].results; });
  return { backup: validated(data), revision, versionFloor: Number((estimates[0].results[0] as { version_floor: number }).version_floor) };
}
export async function previewBackup(db: D1Database, body: unknown): Promise<BackupPreview> {
  const candidate = validated(parsed(previewSchema, body).backup), current = await readBusinessSnapshot(db);
  return { digest: await backupDigest(candidate), expectedRevision: current.revision, exportedAt: candidate.exportedAt, differences: backupDifferences(current.backup, candidate), people: candidate.tables.employees.length, months: candidate.tables.payroll_periods.map(row => row.month) };
}

function snapshotChunks(text: string): string[] {
  const result: string[] = [];
  for (let i = 0; i < text.length;) {
    let end = Math.min(i + 64_000, text.length);
    // Never split a Unicode surrogate pair into separate SQLite string values.
    if (end < text.length && text.charCodeAt(end - 1) >= 0xD800 && text.charCodeAt(end - 1) <= 0xDBFF) end--;
    result.push(text.slice(i, end)); i = end;
  }
  return result;
}
function maxVersion(data: PayrollBackup) {
  let max = 1;
  for (const name of TABLES) for (const row of data.tables[name] as BackupRecord[]) if (typeof row.version === 'number') max = Math.max(max, row.version);
  return max;
}
function rebased(candidate: PayrollBackup, current: PayrollBackup, versionFloor: number) {
  const result = structuredClone(candidate), max = Math.max(maxVersion(current), maxVersion(candidate), versionFloor);
  if (max >= Number.MAX_SAFE_INTEGER - 1) throw new ApiError(400, 'Yedekteki kayıt sürümleri desteklenen aralığı aşıyor.');
  const next = max + 1;
  for (const table of TABLES) for (const row of result.tables[table] as BackupRecord[]) {
    if ('version' in row) row.version = next;
    if ('mutation_key' in row) row.mutation_key = crypto.randomUUID();
  }
  return { data: result, versionFloor: next };
}
export async function restoreBackup(db: D1Database, actorId: string, body: unknown) {
  const request = parsed(restoreSchema, body), candidate = validated(request.backup);
  if (await backupDigest(candidate) !== request.digest) throw new ApiError(400, 'Yedek içeriği önizlemeyle uyuşmuyor. Dosyayı yeniden kontrol edin.');
  const previous = await db.prepare('SELECT source_digest, actor_id, completed_at FROM backup_snapshots WHERE id = ?').bind(request.operationId).first<{ source_digest: string; actor_id: string; completed_at: string | null }>();
  if (previous) {
    if (previous.source_digest === request.digest && previous.actor_id === actorId && previous.completed_at) return { operationId: request.operationId, restored: true, repeated: true };
    throw new ApiError(409, 'Bu işlem numarası daha önce kullanıldı. Yeni önizleme oluşturun.');
  }
  const current = await readBusinessSnapshot(db);
  if (current.revision !== request.expectedRevision) throw stale();
  const before = JSON.stringify(current.backup), chunks = snapshotChunks(before), now = new Date().toISOString(), key = crypto.randomUUID();
  const imported = rebased(candidate, current.backup, current.versionFloor);
  const statements = [
    db.prepare('UPDATE backup_state SET revision = revision + 1, mutation_key = ?, version_floor = ? WHERE id = 1 AND revision = ?').bind(key, imported.versionFloor, request.expectedRevision),
    db.prepare(`INSERT INTO backup_snapshots (id, actor_id, source_digest, snapshot_digest, chunk_count, byte_count, created_at) SELECT ?, ?, ?, ?, ?, ?, ? WHERE ${guard}`).bind(request.operationId, actorId, request.digest, await backupDigest(current.backup), chunks.length, utf8Bytes(before), now, key),
  ];
  for (let i = 0; i < chunks.length; i += 8) {
    const group = chunks.slice(i, i + 8), bindings: (string | number)[] = [];
    group.forEach((body, offset) => bindings.push(i + offset, body));
    statements.push(db.prepare(`WITH pieces (chunk_index, body) AS (VALUES ${group.map(() => '(?, ?)').join(',')}) INSERT INTO backup_snapshot_chunks (snapshot_id, chunk_index, body) SELECT ?, chunk_index, body FROM pieces WHERE ${guard}`).bind(...bindings, request.operationId, key));
  }
  // Explicit child-first deletion and parent-first insertion preserve all FKs.
  for (const table of [...TABLES].reverse()) statements.push(db.prepare(`DELETE FROM ${table} WHERE ${guard}`).bind(key));
  for (const table of TABLES) for (const chunk of insertChunks(imported.data.tables[table] as BackupRecord[])) {
    const columns = tableColumns(table);
    statements.push(db.prepare(`INSERT INTO ${table} (${columns.join(',')}) SELECT ${columns.map(column => `json_extract(value, '$.${column}')`).join(',')} FROM json_each(?) WHERE ${guard}`).bind(chunk, key));
  }
  statements.push(db.prepare(`UPDATE backup_snapshots SET completed_at = ? WHERE id = ? AND ${guard}`).bind(now, request.operationId, key));
  statements.push(db.prepare('UPDATE backup_state SET mutation_key = ? WHERE id = 1 AND mutation_key = ?').bind('', key));
  const results = await db.batch(statements);
  if (!results[0].meta.changes) throw stale();
  return { operationId: request.operationId, restored: true, repeated: false };
}
export async function recoveryBackup(db: D1Database, id: string): Promise<PayrollBackup> {
  if (!z.string().uuid().safeParse(id).success) throw new ApiError(400, 'Geri dönüş noktası geçersiz.');
  const results = await db.batch([
    db.prepare('SELECT snapshot_digest, chunk_count, byte_count FROM backup_snapshots WHERE id = ? AND completed_at IS NOT NULL').bind(id),
    db.prepare('SELECT chunk_index, body FROM backup_snapshot_chunks WHERE snapshot_id = ? ORDER BY chunk_index').bind(id),
  ]);
  const manifest = results[0].results[0] as { snapshot_digest: string; chunk_count: number; byte_count: number } | undefined;
  if (!manifest) throw new ApiError(404, 'Geri dönüş noktası bulunamadı.');
  const chunks = results[1].results as { chunk_index: number; body: string }[];
  if (chunks.length !== manifest.chunk_count || chunks.some((row, i) => row.chunk_index !== i)) throw new ApiError(500, 'Geri dönüş noktası eksik.');
  const text = chunks.map(row => row.body).join('');
  if (utf8Bytes(text) !== manifest.byte_count || utf8Bytes(text) > MAX_BACKUP_BYTES) throw new ApiError(500, 'Geri dönüş noktası doğrulanamadı.');
  let data: PayrollBackup;
  try { data = validated(JSON.parse(text)); } catch { throw new ApiError(500, 'Geri dönüş noktası doğrulanamadı.'); }
  if (await backupDigest(data) !== manifest.snapshot_digest) throw new ApiError(500, 'Geri dönüş noktası doğrulanamadı.');
  return data;
}
