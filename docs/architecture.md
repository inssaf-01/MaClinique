# Architecture de MaClinique

## Choix principal

MaClinique sera une application web TypeScript composée d’un frontend Next.js et d’une API NestJS. Le frontend ne se connecte jamais directement à PostgreSQL. L’API vérifie l’identité, le cabinet, le rôle et le droit d’accès au dossier avant chaque opération.

```text
Navigateur
   |
   v
Next.js + React + TypeScript
   |
   | HTTPS, cookie de session sécurisé
   v
NestJS API
   |-- Authentification et MFA
   |-- Permissions par cabinet et par rôle
   |-- Patients, rendez-vous, consultations
   |-- Journal d’audit
   |
   | TLS, compte PostgreSQL privé
   v
PostgreSQL managé

Documents médicaux --> stockage objet privé --> URL temporaire
```

## Modules fonctionnels

- `auth` : utilisateurs, sessions, MFA et récupération de compte
- `cabinet` : cabinets, membres et rôles
- `patients` : identité, coordonnées et dossier administratif
- `appointments` : agenda, disponibilités et statuts de rendez-vous
- `consultations` : observations, diagnostic, prescription et suivi
- `documents` : analyses, ordonnances et pièces jointes privées
- `billing` : factures et paiements, à ajouter après le MVP
- `audit` : accès, créations, modifications, exports et suppressions

## Modèle de données à préparer

Le modèle utilise une organisation générique. Une organisation peut être un cabinet ou un hôpital. Les tables métier portent `organization_id` ou sont reliées à une ressource qui le porte.

Les relations importantes sont :

- `organization -> organization_members -> users`
- `organization -> doctors`
- `patient -> patient_organizations -> organizations`
- `organization -> departments -> doctors`
- `patient -> appointments <- doctor`
- `patient -> consultations <- doctor`
- `consultation -> prescriptions -> prescription_items -> medications`
- `consultation -> documents`
- `patient -> operations <- organization`
- `operation -> operation_team -> doctors / nurses`
- `operation -> operation_materials -> inventory_items`
- `operation -> operation_medications -> medications / stock_lots`
- `operation -> operation_report / documents`
- `user -> audit_events`

Une ligne `organization_members` représente un rôle. La contrainte d’unicité porte sur `organization_id`, `user_id` et `role`, ce qui permet à un même utilisateur d’avoir simultanément les rôles administrateur et médecin dans son cabinet.

Les opérations et la gestion de stock restent séparées. Une opération enregistre la réservation et la consommation réelle, tandis que l’inventaire conserve les mouvements de stock. Cette séparation permet de corriger un mouvement sans réécrire le compte rendu opératoire.

Les identifiants publics seront des UUID. Les suppressions de dossiers sensibles seront contrôlées et journalisées. Les notes médicales ne seront jamais renvoyées à l’écran du secrétariat par défaut.

## Sécurité obligatoire

- HTTPS partout en staging et production
- cookies `HttpOnly`, `Secure` et `SameSite=Lax`
- MFA obligatoire pour les comptes médecins et administrateurs
- mots de passe hachés par le fournisseur d’identité
- validation stricte des entrées dans NestJS
- autorisation serveur sur chaque route et chaque ressource
- journal d’audit sans contenu médical en clair
- stockage privé pour les documents, avec URLs signées de courte durée
- sauvegardes chiffrées et test régulier de restauration
- données de démonstration uniquement en local et en staging

## Déploiement conseillé

### Développement

Next.js et NestJS tournent en local. PostgreSQL peut être local avec Docker ou fourni par Supabase pendant la phase de prototypage.

### Production

- API NestJS sur AWS ECS Fargate ou un service conteneurisé équivalent
- frontend Next.js sur un hébergement Node.js avec région choisie
- PostgreSQL sur AWS RDS dans des sous-réseaux privés
- fichiers sur un bucket S3 privé
- secrets dans AWS Secrets Manager
- sauvegardes automatiques, chiffrement KMS et restauration point-in-time

RDS permet ensuite la haute disponibilité Multi-AZ et les read replicas si la charge augmente. Le choix AWS ajoute de la configuration et du coût d’exploitation, mais donne un contrôle plus fin du réseau, des clés, des journaux et des sauvegardes.

## Règle de migration

Le schéma est modifié uniquement par des migrations SQL versionnées dans Git. Aucun changement manuel en production. Le pipeline applique les migrations à staging, lance les tests, puis autorise la production.

