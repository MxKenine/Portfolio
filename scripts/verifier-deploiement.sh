#!/usr/bin/env bash
# Vérifie qu'un déploiement (Render ou VPS) fonctionne, depuis n'importe quel poste.
# Usage : ./scripts/verifier-deploiement.sh https://portfolio-api.onrender.com https://portfolio-client.onrender.com
set -uo pipefail

API_URL="${1:?URL_API manquante (1er argument)}"
FRONT_URL="${2:?URL du front manquante (2e argument)}"
API_URL="${API_URL%/}"
FRONT_URL="${FRONT_URL%/}"
ERRORS=0

check() {
  local label="$1" expected="$2" url="$3"
  shift 3
  local code
  code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 90 "$@" "$url")
  if [ "$code" = "$expected" ]; then
    echo "✔ $label ($code)"
  else
    echo "✘ $label : attendu $expected, obtenu $code"
    ERRORS=$((ERRORS + 1))
  fi
}

echo "Le plan gratuit Render met jusqu'à une minute à se réveiller..."
check "API /health"                      200 "$API_URL/health"
check "Liste publique des projets"       200 "$API_URL/projets"
check "Sujets du formulaire de contact"  200 "$API_URL/contact/subjects"
check "Route admin refusée sans cookie"  401 "$API_URL/admin/messages"
check "Contact invalide refusé"          400 "$API_URL/contact" -X POST -H "Content-Type: application/json" -d '{}'
check "Front : page d'accueil"           200 "$FRONT_URL/"
check "Front : route React /projets"     200 "$FRONT_URL/projets"

if [ "$ERRORS" -eq 0 ]; then
  echo "Déploiement vérifié."
else
  echo "$ERRORS vérification(s) en échec."
  exit 1
fi
