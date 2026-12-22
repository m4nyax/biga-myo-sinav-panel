import type Database from 'better-sqlite3';

export interface AuditEntry {
  userId: number | null;
  userName: string;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  summary: string;
  diff?: unknown;
}

export function writeAuditLog(db: Database.Database, entry: AuditEntry): void {
  db.prepare(`
    INSERT INTO audit_logs (user_id, user_name, action, entity_type, entity_id, summary, diff_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    entry.userId,
    entry.userName,
    entry.action,
    entry.entityType,
    entry.entityId != null ? String(entry.entityId) : null,
    entry.summary,
    entry.diff ? JSON.stringify(entry.diff) : null
  );
}
