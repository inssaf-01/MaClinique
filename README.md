# MaClinique

Application de gestion pour cabinets médicaux.

## Stack retenue

- **Web** : Next.js, React, TypeScript, Tailwind CSS et shadcn/ui
- **API** : NestJS, TypeScript et validation DTO
- **Données** : PostgreSQL managé, avec AWS RDS prévu pour la production
- **Fichiers** : stockage objet privé compatible S3, avec URLs temporaires
- **Développement** : PostgreSQL local ou Supabase local via Docker

## Environnements

- `local` pour le développement avec PostgreSQL local
- `staging` pour tester les migrations et les permissions
- `production` pour les données réelles

Les secrets restent dans les variables d’environnement. Aucun secret ou dossier patient réel ne doit être commité dans Git.

## Règles métier

Les règles validées sont dans [docs/regles-gestion.md](docs/regles-gestion.md).

## Architecture

Voir [docs/architecture.md](docs/architecture.md).

## Lancer l’application

Le projet est séparé en deux applications indépendantes : `frontend/` pour Next.js et `backend/` pour NestJS/Prisma.

Terminal frontend :

```powershell
cd frontend
Copy-Item .env.example .env.local
npm install
npm run dev -- --port 3000
```

Terminal backend :

```powershell
cd backend
npm install
npm run start:dev
```

Dans `frontend/.env.local`, renseigne `NEXT_PUBLIC_ORGANIZATION_ID` avec l’UUID de l’établissement créé dans PostgreSQL. Le frontend ne fabrique plus de données de démonstration : les écrans lisent le contexte de l’établissement depuis l’API NestJS.

La connexion se fait depuis `/login`. L’API retourne l’ID utilisateur, l’ID médecin, l’organisation et les rôles. Les rendez-vous, consultations et opérations sont ensuite filtrés selon le médecin connecté. Le compte administrateur plateforme possède un espace séparé sur `/admin` et n’est pas le directeur d’un hôpital.

Les sessions utilisent un access token court et un refresh token rotatif de 30 jours stocké dans un cookie `HttpOnly`. Le refresh token est hashé en base dans `RefreshToken`, révoqué à la déconnexion et renouvelé à chaque appel de rafraîchissement.

Les privilèges sont stockés dans PostgreSQL (`Permission` et `RolePermission`). Depuis `/admin`, un administrateur plateforme peut créer une permission, l’affecter ou la retirer d’un rôle, puis les nouveaux privilèges sont pris en compte à la prochaine connexion.

L’API expose `GET /api/clinic/context/:organizationId`, qui renvoie l’établissement, les professionnels, patients, rendez-vous, consultations, opérations, stock et mouvements associés.

## Backend local

L’API NestJS se trouve dans le dossier `backend`.

```powershell
cd backend
Copy-Item .env.example .env
npm install
npm run build
npm run start:dev
```

Pour PostgreSQL en local, démarre Docker Desktop puis exécute `npm run db:up` dans `backend`. Le health check sera disponible sur `http://localhost:4000/api/health`.

Les migrations PostgreSQL sont conservées dans `backend/prisma/migrations/` et doivent être versionnées avec Git. Voir [backend/prisma/migrations/README.md](backend/prisma/migrations/README.md).

Pour créer les comptes locaux de test après le démarrage de PostgreSQL :

```powershell
cd backend
npx prisma migrate deploy
npm run db:seed
```

Comptes locaux créés par le seed : `medecin@maclinique.local` / `Medecin123!` et `admin@maclinique.local` / `Admin123!`.

La base locale MaClinique est séparée de GoldEval. Voir [backend/prisma/local-database.md](backend/prisma/local-database.md).

## Envoi du code de réinitialisation

Applique les migrations du backend avec `npm run prisma:migrate:deploy`. Dans `backend/.env`, renseigne `AUTH_SECRET` avec un secret aléatoire d’au moins 32 octets. Tu peux en générer un avec `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"`.

Ajoute `GMAIL_SMTP_USER="inssafbrihi123@gmail.com"` et renseigne `GMAIL_SMTP_APP_PASSWORD` avec un mot de passe d’application créé sur ce compte Gmail après activation de la validation en deux étapes. Redémarre le backend. [Aide Google sur les mots de passe d’application](https://support.google.com/accounts/answer/185833?hl=fr)

Depuis `/login`, choisis « Mot de passe oublié ? » et saisis l’adresse du compte MaClinique. Gmail envoie un code à six chiffres à l’adresse enregistrée sur le compte. Pour tester avec le compte de démonstration sur une base locale, ajoute `NODE_ENV=development` et `PASSWORD_RESET_DEMO_ACCOUNT="medecin@maclinique.local"` dans `backend/.env`. Les codes de ce seul compte de démonstration seront envoyés à la boîte Gmail configurée.

La table `PasswordResetEvent` enregistre les demandes, le résultat de l’envoi SMTP, les vérifications refusées, les limites atteintes et les réinitialisations réussies. Les adresses e-mail et IP y figurent sous forme d’empreintes. L’acceptation SMTP indique que Gmail a accepté le message.

