"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ConsultationsView } from "../../clinique/consultations";

export default function MedicalRecordPage() {
  return <Suspense fallback={<p className="panel empty-state">Chargement…</p>}><MedicalRecordContent /></Suspense>;
}

function MedicalRecordContent() {
  const searchParams = useSearchParams();
  return <ConsultationsView dossierId={searchParams.get("record") ?? undefined} editor={searchParams.get("fiche") ?? (searchParams.has("nouveau") ? "nouveau" : undefined)} patientId={searchParams.get("patient") ?? undefined} operationId={searchParams.get("operation") ?? undefined} />;
}
