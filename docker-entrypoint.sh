#!/bin/sh
set -e

DATA_DIR="/data"
SECRETS_FILE="${DATA_DIR}/.secrets.env"

mkdir -p "${DATA_DIR}/storage"

# Auto-generate persistent secrets on first boot if not explicitly passed via env
if [ -z "${AUTH_SECRET}" ] || [ -z "${ENCRYPTION_KEY}" ]; then
  if [ -f "${SECRETS_FILE}" ]; then
    # shellcheck disable=SC1090
    . "${SECRETS_FILE}"
  fi

  if [ -z "${AUTH_SECRET}" ]; then
    AUTH_SECRET="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
    echo "AUTH_SECRET=${AUTH_SECRET}" >> "${SECRETS_FILE}"
    echo "[Payments] Generated persistent AUTH_SECRET in ${SECRETS_FILE}"
  fi

  if [ -z "${ENCRYPTION_KEY}" ]; then
    ENCRYPTION_KEY="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
    echo "ENCRYPTION_KEY=${ENCRYPTION_KEY}" >> "${SECRETS_FILE}"
    echo "[Payments] Generated persistent ENCRYPTION_KEY in ${SECRETS_FILE}"
  fi

  chmod 600 "${SECRETS_FILE}" 2>/dev/null || true
  export AUTH_SECRET
  export ENCRYPTION_KEY
fi

exec "$@"
