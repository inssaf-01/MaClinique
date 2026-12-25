# Phase 3 — registre de vérification

Ce registre distingue modification, compilation, test PostgreSQL, test HTTP et parcours navigateur. Une compilation seule ne valide aucun parcours fonctionnel.

## Décisions confirmées par l'utilisateur

- Infirmiers : patients de leur équipe uniquement, liaison médecin–infirmier par établissement.
- Médecins participants : compte rendu, coordination et informations de l'opération accessibles.
- CABINET_ADMIN : tous les documents de son cabinet, y compris privés.
- Archivage automatique : six mois. Restauration complète par défaut.
- Clé d'idempotence obligatoire : créations patient/RDV/document et archivage/restauration.

## Exécutions

- Première base dédiée `maclinique_test_53040eda73f646b983a2442120acc7da` : 49 migrations appliquées, 5 tests exécutés, 3 réussis, 2 échoués, 0 ignoré.
- Échecs : ancien rôle ADMIN dans les fixtures ; attentes d'autorisation documents périmées et contrôles incomplets. Aucun succès d'intégration n'est revendiqué à ce stade.
- La base applicative n'a pas été réinitialisée. Le lanceur crée une base neuve à chaque exécution et la conserve pour diagnostic.

## Suivi

| Module | Problème identifié | Source | Action effectuée | Validation | Statut |
|---|---|---|---|---|---|
| PostgreSQL | Tests d'intégration ignorés | Ancien audit | Lanceur de base dédiée ajouté | Migrations et tests effectivement exécutés | Corrigé et testé |
| Sessions | Compte désactivé encore utilisable, droits périmés | Nouveau diagnostic | Relecture du compte et des permissions, révocation au changement de mot de passe | Tests à exécuter | En cours |
| Authentification | Compteur des cinq échecs non atomique | Nouveau diagnostic | Verrou de ligne avant incrément et blocage | Concurrence à tester | En cours |
| CSRF | Routes utilisant le cookie sans contrôle d'origine | Ancien audit | Contrôle strict de l'origine sur renouvellement, changement d'organisation et déconnexion | HTTP à tester | En cours |
| Idempotence | Absence de protection persistée contre les doubles soumissions | Ancien audit | Implémentation transactionnelle prévue | Pas encore exécutée | En cours |
| Équipes | Absence de relation médecin–infirmier | Décision utilisateur | Modèle et contrôles à implémenter | Non vérifié | En cours |
| Consultations | Filtre doctorId remplace le périmètre autorisé | Nouveau diagnostic | Correction en cours | Isolation à tester | En cours |
| Patients | Liste plafonnée à 100 ; archives filtrées comme patients actifs | Ancien audit / nouveau diagnostic | Pagination et périmètre à corriger | Ligne 101 à tester | En cours |
| Documents | Métadonnées et fichier : contrôles différents, création non atomique | Ancien audit | Correction en cours | Ajout/lecture/restauration à tester | En cours |
| Contexte | Écriture multi-module autorisée par le seul droit documents | Nouveau diagnostic | Permissions par collection et validation des références à ajouter | Non vérifié | En cours |
| Archivage | Fichiers binaires, documents autonomes, demandes RDV et concurrence | Ancien audit / nouveau diagnostic | Correction en cours | Comparaison avant/après nécessaire | En cours |
| Archivage automatique | Huit comptages par patient | Ancien audit | Sélection par anti-jointures à ajouter | Nombre de requêtes à mesurer | En cours |
| Chargement | Contexte volumineux, premières pages dupliquées | Ancien audit | Migration progressive nécessaire | Volumes réels non vérifiés | Non corrigé |
| FR/EN | État de langue global mutable ; audit exhaustif incomplet | Ancien audit | Correction du fournisseur de langue prévue | Modales/navigateur non vérifiés | En cours |
| Interfaces | Responsive, accessibilité, états de chargement | Ancien audit | Parcours visuels à exécuter | Non vérifié | Non corrigé |
| Idempotence frontend | Créations patient/RDV/document et archivage/restauration sans clé uniforme | Nouveau diagnostic | Clés ajoutées au contexte, aux documents et aux archivages/restaurations | TypeScript et 9 tests PostgreSQL | Corrigé mais non testé navigateur |
| Pagination documents | Liste limitée à 100 éléments | Nouveau diagnostic | Chargement serveur par page de 25 avec états chargement/erreur | Frontend build/lint | Corrigé mais non testé navigateur |
| Équipes | Liaison médecin-infirmier absente dans l’ancienne implémentation | Décision utilisateur | Migration, API et écran de rattachement implémentés | 9 tests PostgreSQL | Corrigé et testé backend |
| Documents | Restauration binaire et accès différent metadata/fichier | Ancien audit | Contrôle unifié, fichier atomique, comparaison octet par octet | 9 tests PostgreSQL dont restauration concurrente | Corrigé et testé |
| Authentification | Sessions, verrouillage, origine cookie | Ancien audit/nouveau diagnostic | Révocation, verrou atomique, contrôle d’origine | Test HTTP/PostgreSQL réel | Corrigé et testé |
| Archivage | Restauration complète, fichiers, rendez-vous, concurrence | Ancien audit/nouveau diagnostic | Snapshots enrichis et restauration concurrente sûre | Test PostgreSQL de restauration | Corrigé et testé |
| CORS | Origine locale alternative bloquée | Nouveau diagnostic navigateur | Origines localhost et 127.0.0.1 autorisées explicitement | Parcours login et écran protégé réel | Corrigé et testé navigateur |
| Traductions | Vérification FR/EN des écrans | Ancien audit | Bascule du langage vérifiée sur connexion, tableau de bord et documents | Parcours navigateur réel | Corrigé mais audit exhaustif restant |
| Responsive | Page Documents à largeur mobile | Ancien audit | Mise en page vérifiée à 390 px sans débordement horizontal | Capture navigateur réelle | Corrigé et testé |
| Dark mode | Modales, tableaux et panneaux imbriqués restent clairs ou incohérents | Nouveau diagnostic | Surfaces communes et cliniques harmonisées en dark mode | Builds frontend et captures 1280 px/390 px | Corrigé mais test visuel complémentaire recommandé |
| Mobile | Assistant flottant peut chevaucher les contrôles de liste | Nouveau diagnostic | Panneau fixé dans le viewport; déclencheur masqué pendant l'ouverture; fonds dark harmonisés | Mesure navigateur 390 px | Corrigé et testé navigateur |

## Dernière validation
- 50 migrations PostgreSQL appliquées sur une base neuve et isolée.
- 9 tests réussis, 0 échec: pagination/périmètres, documents/restauration, HTTP/auth, verrouillage, idempotence, calendrier, plateforme, requêtes et archive planifiée.
- Backend build réussi.
- Frontend `tsc --noEmit` réussi.
- Frontend Next.js build réussi avec 11 pages statiques et pages dynamiques générées.
- Parcours navigateur réel réussi: connexion médecin, tableau de bord, page Documents, bascule FR/EN.
- Test mobile réel à 390 px: aucune largeur horizontale de document dépassée (`scrollWidth === clientWidth`).
- Test CORS réel avec `localhost:3000` puis configuration étendue aux origines locales `127.0.0.1:3000`.

Une ligne peut couvrir plusieurs scénarios. Les parcours navigateur réels, les tests visuels desktop/mobile et les validations externalisées restent à prouver avant fermeture finale.
