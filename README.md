# Portfolio — Quentin DUPREY

Site portfolio professionnel et dynamique, développé avec la stack MERN complétée par PostgreSQL dans le cadre de la préparation du titre professionnel Développeur Web et Web Mobile (Fabrique Numérique Paloise).

Le site comprend une partie publique (présentation, projets, compétences/CV) et une partie administration protégée permettant de gérer dynamiquement le contenu du site.

## Stack technique

- **Frontend** : React (Vite), react-router-dom, Tailwind CSS, Daisyui, lucide-react
- **Backend** : Node.js, Express, Mongoose
- **Bases de données** : MongoDB Atlas (profil, CV, projets) et PostgreSQL (messagerie de contact, statistiques)
- **Tests** : Vitest, Supertest
- **Authentification** : JWT, bcrypt
- **Stockage des images** : Cloudinary (via multer-storage-cloudinary)
- **Envoi d'emails** : Nodemailer
- **Déploiement** : VPS OVH (Ubuntu, Nginx, PM2, Let's Encrypt), CI/CD GitHub Actions

## Structure du projet

```
Projet-Portfolio/
├── client/          # Application React (Vite)
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   ├── pages/
│   │   └── ...
│   └── .env
├── api/                 # API Express
│   ├── app.js           # point d'entrée : assemble les objets et démarre le serveur
│   ├── createApp.js     # construction de l'application Express (testable)
│   ├── models/          # schémas Mongoose (User, CV, Projet)
│   ├── db/              # classe Database (PostgreSQL) et script de migration
│   ├── sql/             # schema.sql, seed.sql, requetes.sql (commentées)
│   ├── repositories/    # accès aux données SQL (une méthode = une requête)
│   ├── services/        # règles métier (AuthService, MessageService, StatsService)
│   ├── errors/          # hiérarchie d'erreurs (AppError et sous-classes)
│   ├── routes/
│   ├── middleware/      # verifyToken, upload (Multer/Cloudinary), errorHandler
│   └── tests/           # unit/ et integration/
├── scripts/             # setup-vps.sh, deploy.sh, verifier-deploiement.sh, backup-db.sh
├── deploy/              # configuration Nginx et PM2 (VPS)
├── render.yaml          # infrastructure Render en code
└── docker-compose.yml   # PostgreSQL local
```

## Prérequis

- Node.js (v18 ou supérieur recommandé)
- Un compte [MongoDB Atlas](https://www.mongodb.com/atlas) et un cluster configuré
- Un compte [Cloudinary](https://cloudinary.com/) pour le stockage des images
- Un compte email applicatif pour l'envoi via Nodemailer (ex. Gmail avec mot de passe d'application)
- Docker (pour la base PostgreSQL locale)

## Installation en local

1. Cloner le dépôt :
   ```bash
   git clone <url-du-repo>
   cd Projet-Portfolio
   ```

2. Installer les dépendances du frontend :
   ```bash
   cd client
   npm install
   ```

3. Installer les dépendances du backend :
   ```bash
   cd ../api
   npm install
   ```

4. Créer les fichiers `.env` dans `client/` et `api/` (modèle : `api/.env.example`).

5. Démarrer PostgreSQL et créer les tables (avec des données de démonstration) :
   ```bash
   docker compose up -d
   cd api
   npm run db:seed
   ```

6. Lancer le backend :
   ```bash
   cd api
   npm run dev
   ```

7. Lancer le frontend (dans un autre terminal) :
   ```bash
   cd client
   npm run dev
   ```

Le site est alors accessible sur `http://localhost:5173` (ou le port indiqué par Vite), et l'API sur `http://localhost:3000` (ou le port défini dans `.env`).

## Variables d'environnement

### `api/.env`

```
PORT=3000
FRONT_URL=http://localhost:5173
MONGO_URI=<uri-de-connexion-mongodb-atlas>
DATABASE_URL=postgres://portfolio:portfolio@localhost:5432/portfolio
DATABASE_SSL=false
JWT_SECRET=<clé-secrète-jwt>
CLOUDINARY_CLOUD_NAME=<cloud-name>
CLOUDINARY_API_KEY=<api-key>
CLOUDINARY_API_SECRET=<api-secret>
GUSER=<adresse-gmail-expéditrice>
GPASS=<mot-de-passe-application>
```

### `client/.env`

```
VITE_BACK_URL=http://localhost:3000/
```

Le détail de chaque variable est dans [DEPLOY.md](DEPLOY.md).

⚠️ Ces fichiers `.env` ne doivent jamais être commités sur Git (ils sont inclus dans `.gitignore`).

## Tests

```bash
cd api
npm run test:unit                 # tests unitaires (sans base de données)
TEST_DATABASE_URL=postgres://portfolio:portfolio@localhost:5432/portfolio npm test   # + tests SQL
npm run test:coverage             # rapport de couverture
```

⚠️ Les tests SQL vident les tables de la base indiquée : ne jamais utiliser l'URL de production.

## Fonctionnalités

- Consultation publique du profil, des projets et des compétences/CV
- Inscription et connexion (rôle `user` par défaut, validation du compte par email)
- Espace administrateur protégé (rôle `admin`, attribué manuellement en base) :
  - Gestion du profil et du CV (expériences, compétences, langues)
  - Gestion des projets (création, modification, suppression)
  - Upload d'images via Cloudinary
  - Messagerie : lecture, réponse, suppression des messages reçus via le formulaire de contact
  - Tableau de bord : pages vues par page et par jour, messages sans réponse
- Sécurité : mots de passe hachés (bcrypt), authentification par JWT, contrôle du rôle sur les routes sensibles

## Déploiement

Le projet est déployé sur un **VPS OVH (Ubuntu 24.04)** : Nginx (HTTPS Let's Encrypt) sert le front et redirige
`/api/` vers l'API Express lancée par PM2 ; PostgreSQL tourne sur le serveur, MongoDB reste sur Atlas.

- `scripts/setup-vps.sh` : installation du serveur, une seule fois
- `scripts/deploy.sh` : déploiement avec tests, migration, contrôle de santé et retour arrière automatique
- `.github/workflows/deploy.yml` : déploiement automatique quand la CI est verte sur `main`
- `scripts/backup-db.sh` : sauvegarde quotidienne de PostgreSQL
- `render.yaml` : alternative sur Render

Procédure complète, vérifications, retour arrière et dépannage : **[DEPLOY.md](DEPLOY.md)**.

## Guide d'utilisation de l'espace administrateur

1. Se rendre sur `/login` et se connecter avec un compte disposant du rôle `admin`
2. Depuis la sidenavbar de l'administration, accéder à la section souhaitée (Profil / CV / Projets / Messages)
3. Modifier les champs pré-remplis puis valider le formulaire pour enregistrer les changements
4. Pour ajouter un projet : renseigner le titre, la description, les tags, le lien, et téléverser une image (stockée automatiquement sur Cloudinary)
5. Pour supprimer un élément : utiliser le bouton de suppression associé, avec confirmation

## Auteur

Quentin DUPREY — projet réalisé dans le cadre du titre professionnel Développeur Web et Web Mobile, Fabrique Numérique Paloise (2026).