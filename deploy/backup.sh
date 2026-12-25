#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-$HOME/sinav-panel}"
DB_FILE="$APP_DIR/data/sinav-panel.db"
BACKUP_DIR="$APP_DIR/data/backups"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

mkdir -p "$BACKUP_DIR"

if [ ! -f "$DB_FILE" ]; then
  echo "[backup.sh] Veritabanı bulunamadı: $DB_FILE" >&2
  exit 1
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
OUT_FILE="$BACKUP_DIR/sinav-panel-$STAMP.db"

# SQLite WAL-safe online backup
if command -v sqlite3 >/dev/null 2>&1; then
  sqlite3 "$DB_FILE" ".backup '$OUT_FILE'"
else
  (
    cd "$APP_DIR"
    DB_FILE="$DB_FILE" OUT_FILE="$OUT_FILE" node -e "
      import('better-sqlite3').then(async ({ default: Database }) => {
        const db = new Database(process.env.DB_FILE, { readonly: true });
        await db.backup(process.env.OUT_FILE);
        db.close();
      });
    "
  )
fi

gzip -f "$OUT_FILE"
find "$BACKUP_DIR" -name 'sinav-panel-*.db.gz' -type f -mtime +"$RETENTION_DAYS" -delete
echo "[backup.sh] Yedek tamamlandı: ${OUT_FILE}.gz"
