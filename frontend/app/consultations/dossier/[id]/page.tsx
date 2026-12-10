"use client";

import { useParams } from "next/navigation";
import { ConsultationsView } from "../../../clinique/consultations";

export default function MedicalRecordPage() {
  const params = useParams<{ id: string }>();
  return <ConsultationsView dossierId={params.id} />;
}
