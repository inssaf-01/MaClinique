"use client";

import { useSearchParams } from "next/navigation";
import { ConsultationsView } from "../../clinique/consultations";

export default function MedicalRecordPage() {
  const searchParams = useSearchParams();
  return <ConsultationsView dossierId={searchParams.get("record") ?? undefined} editor={searchParams.get("fiche") ?? (searchParams.has("nouveau") ? "nouveau" : undefined)} patientId={searchParams.get("patient") ?? undefined} operationId={searchParams.get("operation") ?? undefined} />;
}
