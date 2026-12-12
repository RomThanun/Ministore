#!/usr/bin/env bash
# =============================================================================
# Tubstore (MiniStore) — 1-Command Ubuntu / Debian VPS Auto-Setup Script
# =============================================================================
# Usage:
#   sudo bash deploy/setup_vps.sh yourdomain.com
#   (or simply: sudo bash deploy/setup_vps.sh)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
SERVICE_NAME="tubstore"
DOMAIN="${1:-}"

if [[ "${EUID}" -ne 0 ]]; then
  echo "❌ Please run this script with sudo: sudo bash deploy/setup_vps.sh yourdomain.com"
  exit 1
fi

# Resolve domain from .env PUBLIC_BASE_URL if not passed as argument
if [[ -z "${DOMAIN}" && -f "${APP_DIR}/.env" ]]; then
  ENV_URL="$(grep -E '^PUBLIC_BASE_URL=' "${APP_DIR}/.env" | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" | tr -d '\r' || true)"
  if [[ -n "${ENV_URL}" ]]; then
    DOMAIN="$(echo "${ENV_URL}" | sed -E 's#^https?://([^/]+).*#\1#')"
  fi
fi

if [[ -z "${DOMAIN}" ]]; then
  DOMAIN="_"
  echo "⚠️  No domain supplied — configuring Nginx as default catch-all (_)."
  echo "    Later run: sudo bash deploy/setup_vps.sh yourdomain.com"
fi

# Determine non-root owner (fallback to www-data)
APP_USER="${SUDO_USER:-www-data}"
if ! id "${APP_USER}" >/dev/null 2>&1; then
  APP_USER="www-data"
fi
APP_GROUP="$(id -gn "${APP_USER}")"

echo "============================================================"
echo "🚀 Tubstore VPS Setup"
echo "   Project Dir : ${APP_DIR}"
echo "   Service User: ${APP_USER}:${APP_GROUP}"
echo "   Domain      : ${DOMAIN}"
echo "============================================================"

echo "[1/6] Installing system packages (python3, venv, pip, nginx, git)..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y python3 python3-venv python3-pip nginx git curl

echo "[2/6] Setting up Python virtual environment (.venv) & dependencies..."
if [[ ! -d "${APP_DIR}/.venv" ]]; then
  python3 -m venv "${APP_DIR}/.venv"
fi
"${APP_DIR}/.venv/bin/pip" install --upgrade pip
"${APP_DIR}/.venv/bin/pip" install -r "${APP_DIR}/requirements.txt"

echo "[3/6] Preparing .env configuration file..."
if [[ ! -f "${APP_DIR}/.env" ]]; then
  if [[ -f "${APP_DIR}/.env.example" ]]; then
    cp "${APP_DIR}/.env.example" "${APP_DIR}/.env"
  else
    cat > "${APP_DIR}/.env" <<EOF
PORT=8000
PUBLIC_BASE_URL=https://${DOMAIN}
ALLOWED_ORIGIN=*
QR_ENABLED=0
ADMIN_PIN=8899
TELEGRAM_BOT_TOKEN=
TELEGRAM_ADMIN_CHAT_ID=
EOF
  fi
  echo "📝 Created ${APP_DIR}/.env — remember to fill TELEGRAM_BOT_TOKEN, TELEGRAM_ADMIN_CHAT_ID & ADMIN_PIN!"
fi
chmod 600 "${APP_DIR}/.env"
chown -R "${APP_USER}:${APP_GROUP}" "${APP_DIR}"

echo "[4/6] Installing systemd service (/etc/systemd/system/${SERVICE_NAME}.service)..."
sed \
  -e "s|^User=.*|User=${APP_USER}|" \
  -e "s|^Group=.*|Group=${APP_GROUP}|" \
  -e "s|/opt/ministore|${APP_DIR}|g" \
  "${APP_DIR}/deploy/tubstore.service" > "/etc/systemd/system/${SERVICE_NAME}.service"

systemctl daemon-reload
systemctl enable "${SERVICE_NAME}"
systemctl restart "${SERVICE_NAME}"

echo "[5/6] Configuring Nginx reverse proxy..."
NGINX_AVAIL="/etc/nginx/sites-available/${SERVICE_NAME}"
NGINX_ENABLED="/etc/nginx/sites-enabled/${SERVICE_NAME}"

if [[ "${DOMAIN}" == "_" ]]; then
  sed -e "s|server_name YOUR_DOMAIN www.YOUR_DOMAIN;|server_name _;|g" \
    "${APP_DIR}/deploy/nginx_tubstore.conf" > "${NGINX_AVAIL}"
else
  sed -e "s|YOUR_DOMAIN|${DOMAIN}|g" \
    "${APP_DIR}/deploy/nginx_tubstore.conf" > "${NGINX_AVAIL}"
fi

ln -sf "${NGINX_AVAIL}" "${NGINX_ENABLED}"
if [[ -L /etc/nginx/sites-enabled/default ]]; then
  rm -f /etc/nginx/sites-enabled/default
fi

nginx -t
systemctl enable nginx
systemctl reload nginx

echo "[6/6] Verifying local backend health check..."
sleep 2
if curl -sf "http://127.0.0.1:8000/api/health" >/dev/null; then
  echo "✅ Tubstore backend is LIVE on http://127.0.0.1:8000"
else
  echo "⚠️  Backend health check did not respond yet. Inspect logs with:"
  echo "    sudo journalctl -u ${SERVICE_NAME} -n 50 --no-pager"
fi

echo "============================================================"
echo "✅ Setup Complete!"
echo "   1) Edit secrets:   nano ${APP_DIR}/.env"
echo "   2) Restart app:    sudo systemctl restart ${SERVICE_NAME}"
echo "   3) View live logs: sudo journalctl -u ${SERVICE_NAME} -f"
echo "   4) Setup Bot Menu: ${APP_DIR}/.venv/bin/python ${APP_DIR}/deploy/setup_bot.py"
echo "============================================================"
