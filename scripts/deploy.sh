#!/usr/bin/env bash
# =====================================================================
# Déploiement du Portfolio sur un serveur Linux (VPS) avec PM2 et Nginx.
# (Sur Render, le déploiement est automatique : voir render.yaml et DEPLOY.md.)
#
# Usage   : ./scripts/deploy.sh [branche]        (par défaut : main)
#           FORCE=1 ./scripts/deploy.sh main      (premier déploiement)
# Prérequis : serveur préparé par scripts/setup-vps.sh (Node.js 22, PM2, Nginx,
#   PostgreSQL), dépôt cloné dans APP_DIR, api/.env et client/.env remplis.
# Lancé à la main, ou automatiquement par GitHub Actions (.github/workflows/deploy.yml).
#
# Étapes : vérifications → sauvegarde du commit actuel → récupération du code
#          → installation → tests → build du front → migration SQL
#          → redémarrage de l'API → vérification /health
#          En cas d'échec après la mise à jour : retour automatique au commit précédent.
# =====================================================================
set -Eeuo pipefail  # arrêt à la première erreur (-E : le trap ERR vaut aussi dans les fonctions)

BRANCH="${1:-main}"
APP_DIR="${APP_DIR:-$(cd "$(dirname "$0")/.." && pwd)}"
WEB_ROOT="${WEB_ROOT:-/var/www/portfolio}"
HEALTH_URL="${HEALTH_URL:-http://localhost:3000/health}"
PM2_APP="portfolio-api"
REQUIRED_API_VARS=(MONGO_URI DATABASE_URL JWT_SECRET FRONT_URL)

log()  { echo -e "\033[1;34m▶ $*\033[0m"; }
ok()   { echo -e "\033[1;32m✔ $*\033[0m"; }
fail() { echo -e "\033[1;31m✘ $*\033[0m" >&2; exit 1; }

# ---------- 1. Vérifications préalables ----------
log "Vérification des outils"
for cmd in git node npm pm2 curl; do
  command -v "$cmd" >/dev/null || fail "Commande manquante : $cmd"
done
NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
[ "$NODE_MAJOR" -ge 20 ] || fail "Node.js 20 ou plus requis (actuel : $(node -v))"

log "Vérification des variables d'environnement"
[ -f "$APP_DIR/api/.env" ] || fail "api/.env introuvable (copier api/.env.example)"
[ -f "$APP_DIR/client/.env" ] || fail "client/.env introuvable"
for var in "${REQUIRED_API_VARS[@]}"; do
  grep -qE "^${var}=.+" "$APP_DIR/api/.env" || fail "Variable $var manquante dans api/.env"
done
ok "Prérequis valides"

cd "$APP_DIR"
[ -z "$(git status --porcelain --untracked-files=no)" ] || fail "Modifications locales non commitées sur le serveur"

# ---------- 2. Sauvegarde du point de retour ----------
PREVIOUS_COMMIT=$(git rev-parse HEAD)
log "Version actuelle : ${PREVIOUS_COMMIT:0:7}"

build_and_start() {
  log "Installation et tests de l'API"
  (cd api && npm ci && npm run test:unit)

  log "Build du front"
  (cd client && npm ci && npm run build)
  mkdir -p "$WEB_ROOT"
  rm -rf "${WEB_ROOT:?}"/*
  cp -r client/dist/. "$WEB_ROOT/"

  log "Migration de la base PostgreSQL"
  (cd api && npm run db:migrate)

  log "Redémarrage de l'API (PM2)"
  pm2 startOrReload deploy/ecosystem.config.cjs --update-env
  pm2 save >/dev/null   # liste des process relancée au redémarrage du serveur
}

health_check() {
  log "Vérification de $HEALTH_URL"
  for attempt in {1..10}; do
    if curl -fsS "$HEALTH_URL" >/dev/null; then
      ok "API en bonne santé"
      return 0
    fi
    echo "  tentative $attempt/10 échouée, nouvel essai dans 3 s"
    sleep 3
  done
  return 1
}

rollback() {
  trap - ERR   # évite une boucle si le retour arrière échoue lui aussi
  echo -e "\033[1;31m✘ Échec du déploiement : retour à ${PREVIOUS_COMMIT:0:7}\033[0m" >&2
  git checkout --quiet "$PREVIOUS_COMMIT"
  build_and_start
  health_check || echo "⚠ Le retour arrière a aussi échoué : intervention manuelle nécessaire" >&2
  pm2 logs "$PM2_APP" --lines 30 --nostream || true
  exit 1
}

# ---------- 3. Récupération du code ----------
log "Récupération de la branche $BRANCH"
git fetch --quiet origin "$BRANCH"
git checkout --quiet "$BRANCH"
git pull --quiet --ff-only origin "$BRANCH"
NEW_COMMIT=$(git rev-parse HEAD)

# Rien à faire si le code n'a pas changé et que l'API tourne déjà
# (FORCE=1 force le déploiement, utile pour le tout premier)
if [ "$NEW_COMMIT" = "$PREVIOUS_COMMIT" ] && [ "${FORCE:-0}" != "1" ] \
   && pm2 describe "$PM2_APP" >/dev/null 2>&1; then
  ok "Déjà à jour (${NEW_COMMIT:0:7}), rien à déployer"
  exit 0
fi

# ---------- 4. Build, migration, redémarrage (rollback si erreur) ----------
trap rollback ERR
build_and_start
health_check || rollback
trap - ERR

ok "Déploiement terminé : ${PREVIOUS_COMMIT:0:7} → ${NEW_COMMIT:0:7}"
