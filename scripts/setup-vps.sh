#!/usr/bin/env bash
# =====================================================================
# Installation initiale d'un VPS Ubuntu (24.04 ou 26.04 LTS) pour le Portfolio.
# À lancer UNE SEULE FOIS, en root, après avoir cloné le dépôt :
#
#   sudo git clone https://github.com/MxKenine/Portfolio.git /opt/portfolio
#   cd /opt/portfolio
#   sudo DOMAIN=portfolio.mon-domaine.fr EMAIL=moi@exemple.fr ./scripts/setup-vps.sh
#
# Variables :
#   DOMAIN          (obligatoire) nom de domaine qui pointe déjà vers le VPS (enregistrement DNS A)
#   EMAIL           (obligatoire) email pour Let's Encrypt (alertes d'expiration du certificat)
#   DEPLOY_PUBKEY   (optionnel)   clé publique SSH de GitHub Actions, limitée au lancement de deploy.sh
#   SKIP_CERTBOT=1  (optionnel)   ne pas demander de certificat (DNS pas encore propagé)
#
# Le script est idempotent : on peut le relancer sans casse.
# =====================================================================
set -Eeuo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
DEPLOY_USER="deploy"
WEB_ROOT="/var/www/portfolio"
LOG_DIR="/var/log/portfolio"
DB_NAME="portfolio"
DB_USER="portfolio"

log()  { echo -e "\n\033[1;34m▶ $*\033[0m"; }
ok()   { echo -e "\033[1;32m✔ $*\033[0m"; }
fail() { echo -e "\033[1;31m✘ $*\033[0m" >&2; exit 1; }

# ---------- 0. Vérifications ----------
[ "$(id -u)" -eq 0 ] || fail "À lancer avec sudo"
[ -n "${DOMAIN:-}" ] || fail "DOMAIN manquant (ex : DOMAIN=portfolio.mon-domaine.fr)"
[ -n "${EMAIL:-}" ] || fail "EMAIL manquant (pour Let's Encrypt)"
grep -qi ubuntu /etc/os-release || fail "Script prévu pour Ubuntu"
[ -f "$APP_DIR/api/package.json" ] || fail "Lancer le script depuis le dépôt cloné"
export DEBIAN_FRONTEND=noninteractive

# ---------- 1. Paquets système ----------
log "Mise à jour du système et installation des paquets"
apt-get update -q
apt-get upgrade -yq
apt-get install -yq curl git ca-certificates gnupg nginx postgresql ufw fail2ban \
  certbot python3-certbot-nginx unattended-upgrades openssl sudo

node_major() { command -v node >/dev/null && node -p 'process.versions.node.split(".")[0]' || echo 0; }
if [ "$(node_major)" -lt 22 ]; then
  log "Installation de Node.js 22"
  # 1er choix : dépôt officiel NodeSource (node + npm récent)
  # Repli : paquets Ubuntu (26.04 fournit Node 22, npm en paquet séparé)
  if ! { curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -yq nodejs; }; then
    echo "  NodeSource indisponible : installation depuis les dépôts Ubuntu"
    apt-get install -yq nodejs npm
  fi
fi
[ "$(node_major)" -ge 22 ] || fail "Node.js 22 ou plus requis (installé : $(node -v 2>/dev/null || echo aucun))"
command -v pm2 >/dev/null || npm install -g pm2
ok "Node $(node -v), npm $(npm -v), PM2 $(pm2 -v 2>/dev/null | tail -1)"

# ---------- 2. Utilisateur de déploiement (jamais root pour faire tourner l'app) ----------
log "Utilisateur $DEPLOY_USER"
if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
  adduser --disabled-password --gecos "" "$DEPLOY_USER"
fi
install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "/home/$DEPLOY_USER/.ssh"
AUTH_KEYS="/home/$DEPLOY_USER/.ssh/authorized_keys"
touch "$AUTH_KEYS"
# Clé personnelle : on reprend celle de l'utilisateur qui a lancé sudo (ex : "ubuntu" chez OVH)
if [ -n "${SUDO_USER:-}" ] && [ -f "/home/$SUDO_USER/.ssh/authorized_keys" ]; then
  while read -r key; do
    [ -n "$key" ] && ! grep -qF "$key" "$AUTH_KEYS" && echo "$key" >> "$AUTH_KEYS"
  done < "/home/$SUDO_USER/.ssh/authorized_keys"
fi
# Clé de GitHub Actions : elle ne peut QUE lancer deploy.sh (pas de shell, pas de tunnel)
if [ -n "${DEPLOY_PUBKEY:-}" ] && ! grep -qF "$DEPLOY_PUBKEY" "$AUTH_KEYS"; then
  echo "command=\"cd $APP_DIR && ./scripts/deploy.sh main\",no-agent-forwarding,no-port-forwarding,no-pty,no-X11-forwarding $DEPLOY_PUBKEY" >> "$AUTH_KEYS"
fi
chown "$DEPLOY_USER:$DEPLOY_USER" "$AUTH_KEYS"
chmod 600 "$AUTH_KEYS"

install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$WEB_ROOT" "$LOG_DIR"
chown -R "$DEPLOY_USER:$DEPLOY_USER" "$APP_DIR"
git config --system --add safe.directory "$APP_DIR" 2>/dev/null || true

# ---------- 3. PostgreSQL (écoute uniquement en local) ----------
log "Base PostgreSQL"
if command -v systemctl >/dev/null && systemctl is-system-running >/dev/null 2>&1; then
  systemctl enable --now postgresql
else
  service postgresql start
fi
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='$DB_USER'" | grep -q 1; then
  DB_PASSWORD="$(openssl rand -hex 24)"
  sudo -u postgres psql -q -c "CREATE ROLE $DB_USER LOGIN PASSWORD '$DB_PASSWORD'"
  sudo -u postgres psql -q -c "CREATE DATABASE $DB_NAME OWNER $DB_USER"
  NEW_DATABASE_URL="postgres://$DB_USER:$DB_PASSWORD@localhost:5432/$DB_NAME"
  ok "Rôle et base créés"
else
  ok "Base déjà existante"
fi

# ---------- 4. Fichiers .env ----------
log "Fichiers d'environnement"
API_ENV="$APP_DIR/api/.env"
if [ ! -f "$API_ENV" ]; then
  cp "$APP_DIR/api/.env.example" "$API_ENV"
  sed -i "s|^FRONT_URL=.*|FRONT_URL=https://$DOMAIN|" "$API_ENV"
  sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$(openssl rand -hex 32)|" "$API_ENV"
fi
if [ -n "${NEW_DATABASE_URL:-}" ]; then
  sed -i "s|^DATABASE_URL=.*|DATABASE_URL=$NEW_DATABASE_URL|" "$API_ENV"
fi
CLIENT_ENV="$APP_DIR/client/.env"
[ -f "$CLIENT_ENV" ] || echo "VITE_BACK_URL=https://$DOMAIN/api/" > "$CLIENT_ENV"
chown "$DEPLOY_USER:$DEPLOY_USER" "$API_ENV" "$CLIENT_ENV"
chmod 600 "$API_ENV"   # secrets lisibles uniquement par l'utilisateur deploy

# ---------- 5. Nginx ----------
log "Nginx pour $DOMAIN"
sed "s/portfolio.example.fr/$DOMAIN/g" "$APP_DIR/deploy/nginx.conf" > /etc/nginx/sites-available/portfolio
ln -sf /etc/nginx/sites-available/portfolio /etc/nginx/sites-enabled/portfolio
rm -f /etc/nginx/sites-enabled/default
nginx -t
if command -v systemctl >/dev/null && systemctl is-system-running >/dev/null 2>&1; then
  systemctl enable nginx && systemctl reload-or-restart nginx
else
  service nginx restart
fi

# ---------- 6. Pare-feu : seuls SSH, HTTP et HTTPS sont ouverts ----------
log "Pare-feu UFW"
# OpenSSH est autorisé AVANT l'activation, sinon on se couperait l'accès au serveur
if ufw allow OpenSSH >/dev/null && ufw allow "Nginx Full" >/dev/null && ufw --force enable >/dev/null; then
  ok "Ports ouverts : 22 (SSH), 80 et 443 (Nginx)"
else
  echo -e "\033[1;31m⚠ Pare-feu NON activé : vérifier avec « sudo ufw status »\033[0m" >&2
fi

# ---------- 7. HTTPS ----------
if [ "${SKIP_CERTBOT:-0}" != "1" ]; then
  log "Certificat HTTPS Let's Encrypt"
  certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$EMAIL" --redirect
  ok "HTTPS actif, renouvellement automatique par le timer certbot"
fi

# ---------- 8. Démarrage automatique de l'API au boot ----------
log "PM2 au démarrage du serveur"
env PATH="$PATH" pm2 startup systemd -u "$DEPLOY_USER" --hp "/home/$DEPLOY_USER" >/dev/null 2>&1 \
  || echo "  (systemd indisponible : à refaire sur le vrai serveur)"

ok "Serveur prêt."
cat <<NEXT

Étapes suivantes :
  1. Compléter $API_ENV : MONGO_URI, CLOUDINARY_*, GUSER, GPASS
     (sudo -u $DEPLOY_USER nano $API_ENV)
  2. MongoDB Atlas > Network Access : autoriser l'IP de ce VPS
  3. Premier déploiement :
     sudo -u $DEPLOY_USER bash -c "cd $APP_DIR && FORCE=1 ./scripts/deploy.sh main && pm2 save"
  4. Vérifier : ./scripts/verifier-deploiement.sh https://$DOMAIN/api https://$DOMAIN
NEXT
