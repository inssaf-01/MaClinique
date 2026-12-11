import { BadRequestException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { isUUID } from "class-validator";

export async function requireOrganizationCountryIds(tx: Prisma.TransactionClient, input: unknown, organizationId?: string) {
  if (!Array.isArray(input) || input.length === 0) {
    throw new BadRequestException("Sélectionnez au moins un pays pour l’établissement.");
  }
  if (input.some((id) => typeof id !== "string" || !isUUID(id, "4"))) {
    throw new BadRequestException("Les identifiants des pays sont invalides.");
  }
  const countryIds = [...new Set(input.map((id: string) => id.toLowerCase()))];
  const eligibleCountries = await tx.country.count({ where: {
    id: { in: countryIds },
    OR: [{ isActive: true }, ...(organizationId ? [{ organizations: { some: { organizationId } } }] : [])],
  } });
  if (eligibleCountries !== countryIds.length) {
    throw new BadRequestException("Un des pays sélectionnés est introuvable ou archivé.");
  }
  return countryIds;
}

export async function replaceOrganizationCountries(tx: Prisma.TransactionClient, organizationId: string, input: unknown) {
  // Les mises à jour depuis l’administration et la clinique prennent le même verrou.
  await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${organizationId}::uuid FOR NO KEY UPDATE`;
  const countryIds = await requireOrganizationCountryIds(tx, input, organizationId);
  await tx.organizationCountry.createMany({ data: countryIds.map((countryId) => ({ organizationId, countryId })), skipDuplicates: true });
  await tx.organizationCountry.deleteMany({ where: { organizationId, countryId: { notIn: countryIds } } });
}
