#!/bin/sh
# Sauvegarde compressee ; restauration : pg_restore -d "$DATABASE_URL" fichier.dump
set -eu
mkdir -p backups
pg_dump -Fc "$DATABASE_URL" > "backups/smarthome_$(date +%Y%m%d_%H%M%S).dump"
