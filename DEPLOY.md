# Documentation de déploiement — Portfolio

Ce document décrit comment mettre le Portfolio en production sur un **VPS (OVH, Ubuntu 24.04 ou 26.04)**, le vérifier,
le sauvegarder et revenir en arrière. Une alternative sans serveur, **Render**, est décrite en fin de document.

## 1. Architecture de production

```
                        https://portfolio.mon-domaine.fr
Navigateur ──HTTPS──▶ Nginx (VPS, ports 80/443, certificat Let's Encrypt)
                        ├── /        → fichiers du front React  (/var/www/portfolio)
                        └── /api/    → reverse proxy vers l'API Express (127.0.0.1:3000, PM2)
                                          ├──▶ PostgreSQL local      : messages, statistiques
                                          ├──▶ MongoDB Atlas         : utilisateurs, CV, projets
                                          ├──▶ Cloudinary            : images
                                          └──▶ Gmail (SMTP)          : email de validation
```

Le front et l'API sont servis par le **même domaine** : pas de problème de cookie entre domaines,
et l'API n'est jamais exposée directement sur Internet (elle n'écoute que sur 127.0.0.1).

| Environnement | Front | API | Bases |
| --- | --- | --- | --- |
| Développement | `npm run dev` (Vite, port 5173) | `npm run dev` (port 3000) | Atlas (base de dev) + PostgreSQL Docker |
| Tests / CI | build | Vitest + Supertest | PostgreSQL de la CI GitHub |
| Production | Nginx (fichiers statiques) | Node 22 + PM2 | Atlas + PostgreSQL du VPS |

## 2. Chaîne de déploiement

```
git push / fusion d'une PR dans main
   │
   ▼
GitHub Actions « CI » ── tests de l'API (71) + build du front ──✘──▶ arrêt, rien n'est déployé
   │ ✔
   ▼
GitHub Actions « Deploy » ──SSH (clé limitée)──▶ VPS : scripts/deploy.sh
   │                                              1. vérifie outils et variables
   │                                              2. mémorise la version en cours
   │                                              3. git pull de main
   │                                              4. npm ci + tests unitaires
   │                                              5. build du front → /var/www/portfolio
   │                                              6. migration SQL (schema.sql)
   │                                              7. redémarrage PM2
   │                                              8. contrôle /health (10 essais)
   │                                              ✘ → retour automatique à la version précédente
   ▼
GitHub vérifie https://<domaine>/api/health
```

## 3. Variables d'environnement

Les secrets ne sont **jamais** commités : `.env` est dans `.gitignore`, un modèle est fourni dans `api/.env.example`.
Sur le VPS, `api/.env` n'est lisible que par l'utilisateur `deploy` (droits 600).
L'API refuse de démarrer si une variable obligatoire manque.

### API (`api/.env`)

| Variable | Obligatoire | Rôle | Valeur en production |
| --- | --- | --- | --- |
| `PORT` | non | Port d'écoute local | `3000` |
| `FRONT_URL` | oui | Origine autorisée par CORS, lien de l'email de validation | `https://portfolio.mon-domaine.fr` (rempli par `setup-vps.sh`) |
| `MONGO_URI` | oui | Connexion MongoDB Atlas | `mongodb+srv://...` |
| `DATABASE_URL` | oui | Connexion PostgreSQL | générée par `setup-vps.sh` |
| `DATABASE_SSL` | non | `true` si l'hébergeur exige SSL (Neon, Aiven) | `false` (base locale) |
| `JWT_SECRET` | oui | Clé de signature des tokens | générée par `setup-vps.sh` (64 caractères) |
| `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET` | pour l'upload | Stockage des images | — |
| `GUSER` / `GPASS` | pour l'inscription | Compte Gmail et mot de passe d'application | — |

### Front (`client/.env`)

| Variable | Rôle | Valeur en production |
| --- | --- | --- |
| `VITE_BACK_URL` | URL de l'API, **avec** le `/` final | `https://portfolio.mon-domaine.fr/api/` |

> Les variables `VITE_*` sont intégrées au moment du build : après un changement, il faut redéployer.

### Secrets GitHub (Settings › Secrets and variables › Actions)

| Nom | Type | Contenu |
| --- | --- | --- |
| `VPS_HOST` | secret | Adresse IP du VPS |
| `VPS_SSH_KEY` | secret | Clé privée SSH dédiée au déploiement (§4.4) |
| `VPS_KNOWN_HOSTS` | secret | Empreinte du serveur : sortie de `ssh-keyscan <IP>` |
| `DEPLOY_TARGET` | variable | `vps` (sans elle, le workflow Deploy ne fait rien) |
| `DOMAIN` | variable | `portfolio.mon-domaine.fr` |

## 4. Mise en place sur le VPS OVH

### 4.1 Prérequis

- Un VPS OVH sous **Ubuntu 24.04 ou 26.04 LTS**, accessible en SSH avec une clé (utilisateur `ubuntu` par défaut chez OVH).
- Un nom de domaine. Dans sa zone DNS (OVH › Web Cloud › Domaines › Zone DNS), créer un enregistrement
  **A** `portfolio` → adresse IP du VPS (et **AAAA** si le VPS a une IPv6). Vérifier la propagation :
  `dig +short portfolio.mon-domaine.fr` doit renvoyer l'IP du VPS.
- Un cluster MongoDB Atlas et un compte Cloudinary (déjà utilisés en développement).

### 4.2 Installation du serveur (une seule fois)

```bash
ssh ubuntu@<IP-du-VPS>
sudo git clone https://github.com/MxKenine/Portfolio.git /opt/portfolio
cd /opt/portfolio
sudo DOMAIN=portfolio.mon-domaine.fr EMAIL=moi@exemple.fr ./scripts/setup-vps.sh
```

`scripts/setup-vps.sh` est idempotent (il peut être relancé sans casse). Il :

1. met à jour le système et installe Nginx, PostgreSQL, UFW, fail2ban, Certbot et les mises à jour de sécurité automatiques ;
2. installe Node.js 22 (dépôt NodeSource) et PM2 ;
3. crée l'utilisateur **`deploy`**, qui fait tourner l'application (jamais root), et lui copie votre clé SSH ;
4. crée le rôle et la base PostgreSQL avec un mot de passe aléatoire (PostgreSQL n'écoute qu'en local) ;
5. crée `api/.env` (avec `FRONT_URL`, `DATABASE_URL`, `JWT_SECRET`) et `client/.env` ;
6. configure Nginx à partir de `deploy/nginx.conf` ;
7. active le pare-feu : seuls les ports 22, 80 et 443 sont ouverts ;
8. obtient le certificat HTTPS Let's Encrypt et force la redirection HTTP → HTTPS (renouvellement automatique) ;
9. configure PM2 pour relancer l'API au redémarrage du serveur.

> Si le DNS n'est pas encore propagé, ajouter `SKIP_CERTBOT=1`, puis plus tard :
> `sudo certbot --nginx -d portfolio.mon-domaine.fr --redirect`.

### 4.3 Premier déploiement

1. Compléter les variables restantes : `sudo -u deploy nano /opt/portfolio/api/.env`
   (`MONGO_URI`, `CLOUDINARY_*`, `GUSER`, `GPASS`).
2. MongoDB Atlas › Network Access : ajouter l'adresse IP du VPS.
3. Lancer le déploiement :
   ```bash
   sudo -u deploy bash -c "cd /opt/portfolio && FORCE=1 ./scripts/deploy.sh main"
   ```
4. Vérifier (§5).

### 4.4 Déploiement continu depuis GitHub

1. Sur votre poste, créer une clé **dédiée** au déploiement (sans phrase de passe) :
   ```bash
   ssh-keygen -t ed25519 -C "github-actions-portfolio" -f ~/.ssh/portfolio_deploy -N ""
   ```
2. L'autoriser sur le VPS, **limitée au lancement de `deploy.sh`** (remplacer `ssh-ed25519 AAAA...` par le
   contenu de `~/.ssh/portfolio_deploy.pub`) :
   ```bash
   echo 'command="cd /opt/portfolio && ./scripts/deploy.sh main",no-agent-forwarding,no-port-forwarding,no-pty,no-X11-forwarding ssh-ed25519 AAAA... github-actions-portfolio' \
     | sudo tee -a /home/deploy/.ssh/authorized_keys
   ```
   (Équivalent : relancer `setup-vps.sh` avec `DEPLOY_PUBKEY="ssh-ed25519 AAAA..."`.)
   Grâce à `command="..."`, même si la clé privée fuitait, elle ne permettrait ni d'ouvrir un terminal,
   ni de créer un tunnel : seulement de redéployer `main`.
3. Dans GitHub, créer les secrets et variables du §3 (`VPS_SSH_KEY` = contenu de `~/.ssh/portfolio_deploy`,
   `VPS_KNOWN_HOSTS` = sortie de `ssh-keyscan <IP-du-VPS>`).
4. Dès lors, chaque fusion dans `main` dont la CI est verte est déployée automatiquement.
   Onglet **Actions › Deploy › Run workflow** pour redéployer à la main.

## 5. Vérifier la mise en production

```bash
./scripts/verifier-deploiement.sh https://portfolio.mon-domaine.fr/api https://portfolio.mon-domaine.fr
```

Le script contrôle : `/health` (MongoDB et PostgreSQL joignables), les routes publiques, le refus d'une route admin
sans cookie (401), le refus d'un formulaire invalide (400), et le chargement du front y compris sur une route React.

Vérifications manuelles complémentaires :

- [ ] Le cadenas HTTPS s'affiche, `http://` redirige vers `https://`
- [ ] Inscription → email reçu → lien de validation → connexion possible
- [ ] Connexion admin → tableau de bord avec statistiques
- [ ] Envoi d'un message depuis /contact → visible dans Admin › Messages
- [ ] Upload d'une image de projet → affichée depuis Cloudinary
- [ ] Affichage mobile (outils développeur, 375 px)

## 6. Revenir en arrière (rollback)

| Situation | Action |
| --- | --- |
| La nouvelle version ne démarre pas | Automatique : `deploy.sh` revient au commit précédent et le redéploie |
| Bug découvert après la mise en ligne | `git revert <commit>` puis pull request : la CI et le déploiement repartent |
| Urgence, sans passer par GitHub | Sur le VPS : `cd /opt/portfolio && git checkout <commit-sain>` puis `FORCE=1 ./scripts/deploy.sh <branche>` |
| Données PostgreSQL abîmées | Restaurer la dernière sauvegarde (§7.2) |

Le schéma SQL est additif (`CREATE TABLE IF NOT EXISTS`) : revenir à une version précédente du code ne casse pas la base.

## 7. Exploitation

### 7.1 Journaux et surveillance

| Quoi | Commande |
| --- | --- |
| État de l'API | `sudo -u deploy pm2 status` |
| Journaux de l'API | `sudo -u deploy pm2 logs portfolio-api` ou `/var/log/portfolio/` |
| Erreurs Nginx | `sudo tail -f /var/log/nginx/error.log` |
| Pare-feu | `sudo ufw status` |
| Certificat HTTPS | `sudo certbot certificates` (renouvellement testé par `sudo certbot renew --dry-run`) |
| IP bannies par fail2ban | `sudo fail2ban-client status sshd` |

### 7.2 Sauvegardes PostgreSQL

`scripts/backup-db.sh` exporte la base (`pg_dump`), la compresse et garde 7 jours d'historique.
À planifier une fois, en tant que `deploy` (`sudo -u deploy crontab -e`) :

```
15 3 * * * /opt/portfolio/scripts/backup-db.sh >> /var/log/portfolio/backup.log 2>&1
```

Restauration : `gunzip -c /home/deploy/backups/portfolio-AAAA-MM-JJ_HHMM.sql.gz | psql "$DATABASE_URL"`.
Bonne pratique : copier régulièrement ces fichiers hors du VPS (une sauvegarde sur le même disque ne protège pas d'une panne du serveur).

### 7.3 Mises à jour

- Système : les correctifs de sécurité s'installent seuls (`unattended-upgrades`).
- Dépendances npm : `npm audit` dans `api/` et `client/`, mise à jour dans une branche, CI, puis fusion.

Dernier audit : **07/12/2026**. 17 vulnérabilités signalées (7 dans l'API, 10 dans le client), toutes corrigées
sauf une, dont le risque est accepté :

| Paquet | Gravité | Décision |
|---|---|---|
| `cloudinary` < 2.7 | élevée | **Risque accepté.** La faille permet d'injecter des arguments via un paramètre contenant `&`. Ici, les paramètres envoyés à Cloudinary sont fixés dans le code (dossier, formats, taille), aucun ne vient de l'utilisateur. La correction exige cloudinary 2.x, incompatible avec `multer-storage-cloudinary` (qui demande cloudinary 1.x). À revoir quand cette bibliothèque sera mise à jour, ou en la remplaçant par un envoi direct avec le SDK cloudinary 2.x. |

## 8. Alternative : Render (sans serveur à gérer)

`render.yaml` décrit la même application pour Render (base PostgreSQL, API, site statique) :
Render › **New** › **Blueprint** › choisir le dépôt, puis renseigner les variables marquées `sync: false`.
Render ne déploie que si la CI GitHub est verte (`autoDeployTrigger: checksPass`).

Limites du plan gratuit : l'API s'endort après 15 minutes sans trafic (environ une minute pour se réveiller),
la base PostgreSQL gratuite **expire 30 jours après sa création**, et le disque n'est pas persistant
(d'où le stockage des images sur Cloudinary). Le VPS n'a aucune de ces limites, c'est pourquoi il est retenu.

## 9. Dépannage

| Symptôme | Cause probable | Solution |
| --- | --- | --- |
| L'API s'arrête : « Variables d'environnement manquantes » | Variable absente de `api/.env` | Compléter le fichier puis relancer `deploy.sh` |
| `/api/health` renvoie 503 avec `postgres: false` | PostgreSQL arrêté ou `DATABASE_URL` fausse | `sudo systemctl status postgresql`, vérifier l'URL |
| `/api/health` renvoie 503 avec `mongodb: false` | IP du VPS non autorisée dans Atlas | Atlas › Network Access |
| 502 Bad Gateway | API arrêtée | `sudo -u deploy pm2 logs portfolio-api` |
| Erreur CORS dans la console du navigateur | `FRONT_URL` différente de l'URL du site | Corriger `FRONT_URL` (sans `/` final) |
| Certbot échoue | DNS pas encore propagé, ou port 80 fermé | `dig +short <domaine>`, `sudo ufw status` |
| Le workflow Deploy échoue sur « Host key verification failed » | `VPS_KNOWN_HOSTS` absent ou ancien | Refaire `ssh-keyscan <IP>` |
| 404 en rechargeant `/projets` | Réécriture SPA absente | `try_files ... /index.html` dans la conf Nginx |
