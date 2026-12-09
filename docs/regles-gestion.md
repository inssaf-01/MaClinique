# Règles de gestion validées

## 1. Organisations

Une organisation représente soit un cabinet médical, soit un hôpital.

- Une organisation possède un nom, une adresse, un type et un état actif ou archivé.
- Une organisation peut avoir un ou plusieurs médecins.
- Un médecin peut être rattaché à plusieurs organisations.
- Les utilisateurs, médecins, secrétaires et administrateurs sont liés à une organisation par une table d’adhésion.
- Le rôle est défini dans l’organisation. Une même personne peut donc être médecin dans une organisation et administrateur dans une autre.
- Une même personne peut cumuler plusieurs rôles dans la même organisation, par exemple `ADMIN` et `DOCTOR` dans son propre cabinet.
- Les permissions issues de ces rôles se cumulent, avec une règle explicite en cas de conflit.
- Un hôpital peut gérer plusieurs médecins, plusieurs services et plusieurs salles.
- Un cabinet peut commencer avec un seul médecin, puis évoluer vers plusieurs médecins sans changement de modèle.

## 2. Patients multi-organisations

Le patient est une identité globale dans l’application.

- Un patient peut être suivi par zéro, une ou plusieurs organisations.
- L’affiliation du patient à une organisation est enregistrée dans une table dédiée.
- Les données administratives globales du patient sont séparées des données propres à une organisation.
- Le dossier médical, les consultations, les rendez-vous et les documents restent rattachés à l’organisation qui les a créés.
- Une organisation ne peut consulter le dossier d’une autre organisation que si un partage explicite est autorisé et journalisé.
- Un patient peut avoir un médecin référent différent selon l’organisation.

## 3. Identité et doublons

- Le numéro CIN est unique lorsqu’il est renseigné.
- Le code de passeport est unique lorsqu’il est renseigné.
- Une fiche patient doit contenir exactement un justificatif d’identité : CIN ou passeport / carte de séjour.
- Un patient ne peut pas avoir simultanément une CIN et un code de passeport dans la même fiche.
- Les valeurs sont normalisées avant comparaison, par exemple suppression des espaces inutiles et uniformisation des majuscules.
- Une fiche sans justificatif ne peut pas être enregistrée.
- La fusion de deux fiches patients est réservée à un administrateur autorisé et doit laisser une trace d’audit.

## 4. Utilisateurs et rôles

- L’administrateur de l’organisation gère les membres, les services et les paramètres de son organisation.
- Le médecin gère les rendez-vous qui lui sont attribués et les consultations auxquelles il est autorisé à accéder.
- Le secrétaire gère les informations administratives des patients et les rendez-vous selon les droits accordés par l’organisation.
- Le patient peut consulter ses rendez-vous et les documents explicitement partagés avec lui.
- Les notes cliniques détaillées ne sont pas accessibles au secrétariat par défaut.
- Toutes les autorisations sont contrôlées par organisation et par ressource.

## 5. Rendez-vous

- Un rendez-vous appartient à une organisation, un patient et un médecin.
- Pour un hôpital, il peut aussi appartenir à un service et à une salle.
- Un médecin ne peut pas avoir deux rendez-vous qui se chevauchent dans la même organisation.
- Une salle ne peut pas être réservée par deux rendez-vous qui se chevauchent.
- Les statuts sont `planifié`, `confirmé`, `arrivé`, `en consultation`, `terminé`, `annulé` et `absent`.
- Un rendez-vous annulé ou absent reste conservé dans l’historique.
- Un rendez-vous peut être créé sans consultation associée.
- Le médecin connecté est automatiquement utilisé comme médecin du rendez-vous ; il n’est pas choisi dans une liste.
- Une salle de consultation est sélectionnée parmi les salles configurées comme `CONSULTATION` ou comme type personnalisé non opératoire.

## 5 bis. Salles

- Une organisation possède zéro, une ou plusieurs salles (`Organization 1 — 0..n Room`).
- Chaque salle appartient obligatoirement à une seule organisation via `organizationId`.
- Une organisation peut créer des salles de consultation, des salles d’opération et des types personnalisés.
- Une salle d’opération est sélectionnée uniquement pour une opération.
- Une salle de consultation est sélectionnée uniquement pour un rendez-vous ou une consultation.
- Une salle ne peut pas être réservée par deux activités qui se chevauchent.

## 6. Consultations

- Une consultation appartient à une organisation, un patient et un médecin.
- Elle peut être créée depuis un rendez-vous ou directement.
- Une consultation validée devient en lecture seule pour les utilisateurs ordinaires.
- Une correction d’une consultation validée passe par une version ou un événement d’audit.
- Une consultation peut contenir plusieurs diagnostics, actes, prescriptions et documents.

## 7. Ordonnances et médicaments

- Une ordonnance appartient à une consultation et à un médecin prescripteur.
- Une ordonnance peut contenir zéro, un ou plusieurs médicaments.
- Une ordonnance sans médicament peut servir à transmettre des recommandations ou des examens, selon le type choisi.
- Chaque ligne de médicament peut contenir le nom, le dosage, la forme, la fréquence, la durée et les instructions.
- La suppression d’un médicament d’une ordonnance validée est interdite. Une nouvelle version doit être créée.
- Une ordonnance validée doit conserver son auteur, sa date et son contenu au moment de la validation.

## 8. Portée des données

- Toutes les données métier portent une `organization_id` ou sont reliées à une ressource qui en porte une.
- Les identifiants publics sont des UUID.
- Une requête ne doit jamais retourner des données d’une autre organisation par défaut.
- Les accès, modifications, exports et partages de données médicales sont journalisés.

## 9. Opérations chirurgicales

Une opération représente un acte chirurgical programmé ou réalisé pour un patient.

- Une opération appartient à une organisation, un patient et un service.
- Elle peut être liée à une consultation, une hospitalisation et un rendez-vous opératoire.
- Elle possède un type d’intervention, une indication, une date prévue, une date réelle, une salle et un statut.
- Les statuts sont `planifiée`, `confirmée`, `en préparation`, `en cours`, `terminée`, `annulée` et `reportée`.
- Une opération doit avoir un médecin responsable.
- Une opération peut avoir plusieurs chirurgiens, anesthésistes et infirmiers.
- Un membre de l’équipe possède un rôle opératoire précis et une période de participation.
- Une salle d’opération et une équipe ne peuvent pas être réservées sur deux opérations qui se chevauchent.
- Toute modification d’une opération planifiée ou terminée est contrôlée et journalisée.

## 10. Infirmiers dans une opération

- Un infirmier doit être membre de l’organisation et actif au moment de l’opération.
- Un infirmier est ajouté à une opération par une affectation d’équipe.
- Son rôle peut être `instrumentiste`, `circulant`, `anesthésie`, `assistant` ou un rôle configuré par l’organisation.
- Plusieurs infirmiers peuvent avoir le même rôle si l’organisation l’autorise.
- L’affectation conserve l’heure d’arrivée, l’heure de sortie et les remarques professionnelles nécessaires.
- Le personnel administratif peut gérer le planning, mais les informations cliniques restent réservées aux utilisateurs autorisés.

## 11. Matériel utilisé dans une opération

- Une opération peut réserver zéro ou plusieurs matériels.
- Un matériel peut être un instrument, un dispositif médical, une prothèse, un consommable ou un équipement de salle.
- Chaque ligne indique le matériel, la quantité prévue, la quantité utilisée, le numéro de lot si nécessaire et l’état du matériel.
- Le matériel stérilisable peut être identifié individuellement par un numéro d’inventaire.
- Le stock disponible est vérifié avant la confirmation de l’opération.
- La consommation réelle est enregistrée au moment de la clôture de l’opération.
- Un matériel utilisé ne peut pas être supprimé de l’historique. Une correction est enregistrée comme un mouvement rectificatif.
- Les lots et dates d’expiration sont conservés lorsqu’ils sont nécessaires à la traçabilité.

## 12. Médicaments utilisés dans une opération

- Une opération peut utiliser zéro ou plusieurs médicaments.
- Chaque ligne indique le médicament, le dosage, la voie, la quantité prévue, la quantité administrée, l’unité, l’heure et le professionnel responsable.
- Les médicaments administrés sont distincts des médicaments prescrits au patient après l’opération.
- Le stock est décrémenté selon la quantité réellement utilisée, avec conservation du lot et de la date d’expiration si disponibles.
- Une administration annulée ou corrigée reste visible dans l’historique avec son motif.
- Les médicaments contrôlés nécessitent une validation et une traçabilité renforcées selon les règles de l’organisation.

## 13. Clôture d’une opération

- Une opération ne peut être clôturée que si le médecin responsable confirme le compte rendu.
- La clôture enregistre l’équipe présente, les médicaments administrés, le matériel consommé, les incidents et les documents associés.
- Après clôture, les éléments cliniques et de traçabilité deviennent en lecture seule pour les utilisateurs ordinaires.
- Une correction après clôture passe par un ajout rectificatif audité.

