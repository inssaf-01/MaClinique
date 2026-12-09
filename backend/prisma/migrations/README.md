# Migrations PostgreSQL

Les migrations Prisma sont des fichiers SQL versionnés dans ce dossier avec le code de MaClinique.

## Créer une migration

Après une modification de `prisma/schema.prisma` et avec PostgreSQL démarré :

```powershell
npm run prisma:migrate -- --name description_du_changement
```

Prisma crée un dossier horodaté contenant `migration.sql`. Il faut commiter ce dossier dans Git.

## Réinitialiser la base locale

```powershell
npx prisma migrate reset
```

Cette commande efface uniquement la base locale et rejoue toutes les migrations. Ne jamais l’utiliser sur staging ou production.

## Déployer les migrations

```powershell
npx prisma migrate deploy
```

Cette commande applique les migrations déjà présentes dans Git, dans l’ordre, sans modifier les fichiers existants.

## Règles

- Ne jamais éditer une migration déjà appliquée.
- Ajouter une nouvelle migration pour chaque évolution du schéma.
- Tester chaque migration sur une base vide et sur une copie de staging.
- Conserver les migrations dans Git avec le schéma Prisma.

