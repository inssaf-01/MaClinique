BEGIN;

LOCK TABLE "Organization", "OrganizationCountry" IN SHARE ROW EXCLUSIVE MODE;

-- Rétablit les pays connus de la Clinique Atlas issue du jeu de démonstration.
INSERT INTO "OrganizationCountry" ("organizationId", "countryId")
SELECT organization."id", country."id"
FROM "Organization" organization
CROSS JOIN "Country" country
WHERE organization."id" = '11111111-1111-4111-8111-111111111111'
  AND country."code" IN ('MA', 'FR', 'ES')
  AND NOT EXISTS (
    SELECT 1 FROM "OrganizationCountry" link WHERE link."organizationId" = organization."id"
  );

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "Organization" organization
    WHERE NOT EXISTS (
      SELECT 1 FROM "OrganizationCountry" link WHERE link."organizationId" = organization."id"
    )
  ) THEN
    RAISE EXCEPTION 'Associez les pays réels des établissements existants avant cette migration.';
  END IF;
END;
$$;

CREATE FUNCTION check_organization_has_country() RETURNS trigger AS $$
DECLARE
  organization_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'Organization' THEN
    organization_id := NEW."id";
  ELSE
    organization_id := OLD."organizationId";
  END IF;

  -- Sérialise aussi les retraits concurrents de pays, y compris par suppression en cascade.
  UPDATE "Organization" SET "updatedAt" = "updatedAt" WHERE "id" = organization_id;
  IF FOUND AND NOT EXISTS (
    SELECT 1 FROM "OrganizationCountry" WHERE "organizationId" = organization_id
  ) THEN
    RAISE EXCEPTION 'Chaque établissement doit avoir au moins un pays.' USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "Organization_requires_country"
AFTER INSERT OR UPDATE OF "id" ON "Organization"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION check_organization_has_country();

CREATE CONSTRAINT TRIGGER "OrganizationCountry_requires_country"
AFTER DELETE OR UPDATE OF "organizationId" ON "OrganizationCountry"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION check_organization_has_country();

COMMIT;
