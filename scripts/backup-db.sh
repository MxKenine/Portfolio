#!/usr/bin/env bash
# Sauvegarde quotidienne de la base PostgreSQL (à lancer par cron, utilisateur deploy).
#   crontab -e  →  15 3 * * * /opt/portfolio/scripts/backup-db.sh >> /var/log/portfolio/backup.log 2>&1
# Restauration : gunzip -c fichier.sql.gz | psql "$DATABASE_URL"
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-/home/deploy/backups}"
KEEP_DAYS="${KEEP_DAYS:-7}"

DATABASE_URL="$(grep -E '^DATABASE_URL=' "$APP_DIR/api/.env" | cut -d= -f2-)"
[ -n "$DATABASE_URL" ] || { echo "DATABASE_URL introuvable dans api/.env" >&2; exit 1; }

mkdir -p "$BACKUP_DIR"
FILE="$BACKUP_DIR/portfolio-$(date +%Y-%m-%d_%H%M).sql.gz"
pg_dump --no-owner "$DATABASE_URL" | gzip > "$FILE"
find "$BACKUP_DIR" -name 'portfolio-*.sql.gz' -mtime +"$KEEP_DAYS" -delete
echo "$(date -Iseconds) sauvegarde OK : $FILE ($(du -h "$FILE" | cut -f1))"
