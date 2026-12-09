# Base locale MaClinique

MaClinique doit utiliser une base PostgreSQL séparée de GoldEval. Les deux projets peuvent rester sur le même serveur PostgreSQL, mais leurs bases, utilisateurs et migrations sont distincts.

## Création avec pgAdmin

Dans pgAdmin, connecte-toi au serveur PostgreSQL puis :

1. Clic droit sur **Databases** puis **Create > Database**.
2. Nom de la base : `maclinique`.
3. Garde le propriétaire `postgres` pour le développement local.
4. Ouvre Query Tool sur la base `maclinique` et vérifie que son nom est bien affiché dans la barre de connexion.

La base GoldEval ne doit pas être sélectionnée pour les migrations MaClinique.

## Connexion du backend

Le fichier `backend/.env` utilise déjà cette base :

```text
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/maclinique?schema=public"
```

Si le mot de passe PostgreSQL local est différent, modifie uniquement `backend/.env`. Ne commite jamais ce fichier.

## Première migration

Depuis le dossier `backend` :

```powershell
npx prisma migrate dev --name init
npx prisma generate
```

Prisma créera les fichiers SQL dans `backend/prisma/migrations/`. Ces fichiers pourront être rejoués sur une autre installation PostgreSQL ou sur la base de production.

## Contrôle avant migration

```powershell
npx prisma migrate status
```

La commande doit indiquer la base `maclinique` dans l’URL de connexion et ne doit jamais pointer vers la base GoldEval.

