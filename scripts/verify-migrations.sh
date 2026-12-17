#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${DATABASE_URL:-}" ]]; then
  printf 'DATABASE_URL is required\n' >&2
  exit 1
fi
if [[ -z "${SHADOW_DATABASE_URL:-}" ]]; then
  printf 'SHADOW_DATABASE_URL is required: an empty scratch database used to replay the migration chain\n' >&2
  exit 1
fi

npx prisma validate
npx prisma migrate status

# validate/status only check syntax and the _prisma_migrations table. Diff the migration chain
# against schema.prisma on a scratch database so drift between the two fails the check
# (prisma exits with code 2 when there is a difference).
npx prisma migrate diff \
  --from-migrations prisma/migrations \
  --to-schema-datamodel prisma/schema.prisma \
  --shadow-database-url "${SHADOW_DATABASE_URL}" \
  --exit-code
