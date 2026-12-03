# Documentation de déploiement — Portfolio

Ce document décrit comment mettre en production le Portfolio, le vérifier et revenir en arrière.
Deux cibles sont documentées : **Render** (utilisée en production) et un **serveur VPS** (alternative).

## 1. Architecture de production

```
Navigateur ──HTTPS──▶ Front React (site statique Render)
     │
     └──HTTPS + cookie JWT──▶ API Express (Web Service Render, Node 22)
                                  ├──▶ MongoDB Atlas   : utilisateurs, CV, projets
                                  ├──▶ PostgreSQL      : messages de contact, statistiques
                                  ├──▶ Cloudinary      : images (avatars, projets)
                                  └──▶ Gmail (SMTP)    : email de validation de compte
```

| Environnement | Front | API | Bases |
| --- | --- | --- | --- |
| Développement | `npm run dev` (Vite, port 5173) | `npm run dev` (port 3000) | Atlas (base de dev) + PostgreSQL Docker local |
| Tests / CI | build seulement | Vitest + Supertest | PostgreSQL de la CI GitHub |
| Production | Render Static Site | Render Web Service | Atlas + Render PostgreSQL |

## 2. Variables d'environnement

Les secrets ne sont **jamais** commités : `.env` est dans `.gitignore`, un modèle est fourni dans `api/.env.example`.
L'API refuse de démarrer si une variable obligatoire manque.

### API (`api/.env` en local, onglet *Environment* de Render en production)

| Variable | Obligatoire | Rôle | Exemple |
| --- | --- | --- | --- |
| `PORT` | non | Port d'écoute (Render le fournit) | `3000` |
| `FRONT_URL` | oui | Origine autorisée par CORS, lien de l'email de validation | `https://portfolio-client.onrender.com` |
| `MONGO_URI` | oui | Connexion MongoDB Atlas | `mongodb+srv://...` |
| `DATABASE_URL` | oui | Connexion PostgreSQL | `postgres://user:mdp@hote:5432/portfolio` |
| `DATABASE_SSL` | non | `true` si l'hébergeur exige SSL (Neon, Aiven) | `false` |
| `JWT_SECRET` | oui | Clé de signature des tokens | chaîne aléatoire de 64 caractères |
| `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET` | oui pour l'upload | Stockage des images | — |
| `GUSER` / `GPASS` | oui pour l'inscription | Compte Gmail et mot de passe d'application | — |

### Front (`client/.env`)

| Variable | Rôle | Exemple |
| --- | --- | --- |
| `VITE_BACK_URL` | URL de l'API, **avec** le `/` final | `https://portfolio-api.onrender.com/` |

> Les variables `VITE_*` sont intégrées au moment du build : après un changement, il faut reconstruire le front.

## 3. Avant tout déploiement

1. Les tests passent en local :
   ```bash
   docker compose up -d                 # PostgreSQL local
   cd api
   TEST_DATABASE_URL=postgres://portfolio:portfolio@localhost:5432/portfolio npm test
   ```
2. Le front se construit : `cd client && npm run build`.
3. Le code est poussé sur une branche, une pull request est ouverte et la **CI GitHub** (`.github/workflows/ci.yml`) est verte.
4. La pull request est fusionnée dans `main`.

## 4. Déploiement sur Render

### 4.1 Première installation (Blueprint)

1. Render → **New** → **Blueprint** → choisir le dépôt GitHub. Render lit `render.yaml` et propose de créer :
   la base `portfolio-db`, le service `portfolio-api` et le site `portfolio-client`.
2. Renseigner les variables marquées `sync: false` (`MONGO_URI`, `FRONT_URL`, Cloudinary, Gmail, `VITE_BACK_URL`).
   `DATABASE_URL` est reliée automatiquement à la base, `JWT_SECRET` est générée par Render.
3. Valider. Render construit l'API (`npm ci && npm run test:unit`) puis la démarre avec
   `npm run db:migrate && npm start` : les tables PostgreSQL sont créées au premier démarrage.
4. Une fois les URL connues, vérifier que `FRONT_URL` (API) et `VITE_BACK_URL` (front) pointent l'une vers l'autre,
   puis relancer un déploiement du front (*Manual Deploy*).
5. Dans MongoDB Atlas → *Network Access*, autoriser les connexions depuis Render.

### 4.2 Services déjà créés à la main (cas actuel)

Si l'API et le front existent déjà sur Render :

1. Créer une base : **New** → **Postgres** (plan Free), puis copier son *Internal Database URL*.
2. Dans le Web Service de l'API → *Environment* : ajouter `DATABASE_URL` (URL interne) et `DATABASE_SSL=false`.
3. *Settings* → *Build Command* : `npm ci && npm run test:unit` ; *Start Command* : `npm run db:migrate && npm start`.
4. *Settings* → *Health Check Path* : `/health`.
5. *Settings* → *Auto-Deploy* : **After CI Checks Pass**.

### 4.3 Déploiements suivants

Ils sont automatiques : à chaque fusion dans `main`, GitHub lance la CI ; si elle est verte, Render reconstruit
et redéploie l'API et le front. Le chemin `/health` sert de contrôle : si la nouvelle version ne répond pas, le déploiement est marqué en échec
et l'ancienne version reste en ligne.

### 4.4 Limites du plan gratuit Render

- L'API s'endort après 15 minutes sans trafic ; le premier appel peut prendre environ une minute.
- La base PostgreSQL gratuite **expire 30 jours après sa création** (puis 14 jours de grâce avant suppression),
  1 Go maximum, sans sauvegarde. Pour une production durable : plan payant, ou base PostgreSQL gratuite chez un
  autre hébergeur (ex. Neon) en mettant `DATABASE_SSL=true`. Le code ne change pas, seule `DATABASE_URL` change.
- Le disque du service n'est pas persistant : c'est pour cela que les images sont stockées sur Cloudinary.

## 5. Vérifier la mise en production

```bash
./scripts/verifier-deploiement.sh https://portfolio-api.onrender.com https://portfolio-client.onrender.com
```

Le script contrôle : `/health` (MongoDB et PostgreSQL joignables), les routes publiques, le refus d'une route admin
sans cookie (401), le refus d'un formulaire invalide (400), et le chargement du front y compris sur une route React.

Vérifications manuelles complémentaires :

- [ ] Inscription → email reçu → lien de validation → connexion possible
- [ ] Connexion admin → tableau de bord avec statistiques
- [ ] Envoi d'un message depuis /contact → visible dans Admin → Messages
- [ ] Upload d'une image de projet → affichée depuis Cloudinary
- [ ] Affichage mobile (outils développeur, 375 px)

## 6. Revenir en arrière (rollback)

| Situation | Action |
| --- | --- |
| La nouvelle version ne démarre pas | Le déploiement échoue sur Render et l'ancienne version reste en ligne ; lire les logs du déploiement |
| Bug découvert après la mise en ligne | Render → service → *Events* → choisir le déploiement précédent → **Rollback** |
| Correction durable | `git revert <commit>` puis pull request : la CI et le déploiement automatique repartent |
| Problème de données PostgreSQL | Le schéma est additif (`CREATE TABLE IF NOT EXISTS`) : un retour arrière du code ne casse pas la base |

## 7. Alternative : serveur VPS (Nginx + PM2)

Pour un hébergement sur un serveur Linux (Ubuntu) :

1. Installer Node.js 22, PostgreSQL, Nginx, PM2 (`npm i -g pm2`) et Certbot.
2. Cloner le dépôt dans `/opt/portfolio`, créer `api/.env` et `client/.env`
   (avec Nginx : `VITE_BACK_URL=https://mon-domaine.fr/api/`).
3. Copier `deploy/nginx.conf`, l'adapter au domaine, activer HTTPS : `sudo certbot --nginx -d mon-domaine.fr`.
4. Lancer `./scripts/deploy.sh main`. Le script :
   1. vérifie les outils et les variables obligatoires ;
   2. mémorise le commit en cours ;
   3. récupère la dernière version de `main` ;
   4. installe les dépendances et lance les tests unitaires ;
   5. construit le front et le copie dans `/var/www/portfolio` ;
   6. applique `schema.sql` ;
   7. redémarre l'API avec PM2 (`deploy/ecosystem.config.cjs`) ;
   8. interroge `/health` jusqu'à 10 fois ;
   9. en cas d'échec, revient automatiquement au commit précédent et le redéploie.
5. `pm2 startup && pm2 save` pour relancer l'API au redémarrage du serveur.

Logs : `pm2 logs portfolio-api`, `/var/log/portfolio/`, `/var/log/nginx/error.log`.

## 8. Dépannage

| Symptôme | Cause probable | Solution |
| --- | --- | --- |
| L'API s'arrête au démarrage : « Variables d'environnement manquantes » | Variable absente sur Render | Compléter l'onglet *Environment* |
| `/health` renvoie 503 avec `postgres: false` | `DATABASE_URL` fausse ou SSL requis | Vérifier l'URL, essayer `DATABASE_SSL=true` |
| Erreur CORS dans la console du navigateur | `FRONT_URL` ne correspond pas à l'URL du front | Corriger `FRONT_URL` (sans `/` final) |
| Connexion OK mais l'admin redirige vers /login | Cookie bloqué | Front et API en HTTPS ; cookie `SameSite=None; Secure` |
| 404 en rechargeant `/projets` | Réécriture SPA absente | Règle `/* → /index.html` (render.yaml ou Nginx) |
| Images perdues après redéploiement | Stockage sur disque | Vérifier les clés Cloudinary |
