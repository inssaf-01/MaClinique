import { notFound } from "next/navigation";
import { BookingView, PatientAppointmentsView, PatientPrescriptionsView } from "../portal";

export default async function PatientPage({ params }: { params: Promise<{ section: string }> }) {
  switch ((await params).section) {
    case "rendez-vous": return <PatientAppointmentsView />;
    case "nouveau": return <BookingView />;
    case "ordonnances": return <PatientPrescriptionsView />;
    default: notFound();
  }
}
