import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AgendaView } from "../clinique/agenda";
import { ConsultationsView } from "../clinique/consultations";
import { DocumentsView } from "../clinique/documents";
import { clinicSections, isClinicSection } from "../clinique/navigation";
import { OperationsView } from "../clinique/operations";
import { PatientsView } from "../clinique/patients";
import { SettingsView } from "../clinique/settings";
import { StocksView } from "../clinique/stocks";

type SectionPageProps = {
  params: Promise<{ module: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: SectionPageProps): Promise<Metadata> {
  const { module } = await params;
  return isClinicSection(module) ? { title: clinicSections[module] } : {};
}

export default async function SectionPage({ params, searchParams }: SectionPageProps) {
  const { module } = await params;
  if (!isClinicSection(module)) notFound();

  const query = await searchParams;
  const editor = query.nouveau === "1" ? "nouveau" : singleValue(query.fiche);

  switch (module) {
    case "agenda": return <AgendaView editor={editor} initialStatus={singleValue(query.statut)} initialDate={singleValue(query.jour)} initialStartTime={singleValue(query.debut)} initialEndTime={singleValue(query.fin)} initialDoctor={singleValue(query.medecin)} initialOrganization={singleValue(query.etablissement) ?? (singleValue(query.etablissements) === "tous" ? "all" : undefined)} />;
    case "historiqueRdv": return <AgendaView history editor={editor} initialStatus={singleValue(query.statut)} initialDate={singleValue(query.jour)} initialOrganization={singleValue(query.etablissements) === "tous" ? "all" : undefined} />;
    case "patients": return <PatientsView editor={editor} />;
    case "consultations": return <ConsultationsView editor={editor} appointmentId={singleValue(query.rendezVous)} dossierId={singleValue(query.dossier)} patientId={singleValue(query.patient)} />;
    case "operations": return <OperationsView editor={editor} />;
    case "stocks": return <StocksView editor={editor} />;
    case "documents": return <DocumentsView editor={editor} editId={singleValue(query.modifier)} consultationId={singleValue(query.consultation)} />;
    case "parametres": return <SettingsView />;
  }
}

function singleValue(value: string | string[] | undefined) {
  return typeof value === "string" ? value : undefined;
}
