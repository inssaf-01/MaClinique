"use client";

import { CalendarPlus, ChevronRight, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { authenticatedFetch } from "../auth-client";
import { appointmentStatuses, appointmentTypes, bySchedule, clinicDay, formatDay, formatRecordedDate, type AppointmentStatus, type AppointmentType } from "../clinique/model";
import { useLanguage } from "../i18n";
import { AppSelect, EmptyState, Field, LoadingPanel, PaginatedTable, StatusPill } from "../shared/components";

const apiBase = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api";
const portalBase = "/patient-portal";
type Doctor = { id: string; name: string; specialty: string | null };
type Slot = { date: string; startTime: string; endTime: string };
type Appointment = Slot & { id: string; status: AppointmentStatus; type: AppointmentType; reason: string | null; doctor: Doctor };
type AppointmentRequest = {
  id: string;
  appointmentId: string | null;
  status: keyof typeof requestStatuses;
  updatedAt: string;
  reason: string | null;
  patientName: string;
  doctor: Doctor;
  requested: Slot;
  proposed: Slot | null;
};
type Prescription = {
  id: string;
  validatedAt: string;
  appointmentDate: string | null;
  doctor: Doctor;
  note: string | null;
  items: {
    id: string; medicationName: string | null; strength?: string; dosage: string | null;
    frequency: string | null; duration: string | null; instructions: string | null; quantity: number | null;
  }[];
};
type Decision = "ACCEPT" | "DECLINE" | "PROPOSE";
type DataResult<T> = { data?: T; error?: string; path: string };

const requestStatuses = {
  PENDING: { label: "En attente du médecin", tone: "amber" },
  PROPOSED: { label: "Créneau proposé", tone: "blue" },
  ACCEPTED: { label: "Acceptée", tone: "green" },
  DECLINED_BY_DOCTOR: { label: "Refusée par le médecin", tone: "neutral" },
  DECLINED_BY_PATIENT: { label: "Proposition refusée", tone: "neutral" },
} as const;

async function portalFetch<T>(path: string, init?: RequestInit) {
  const response = await authenticatedFetch(apiBase, `${portalBase}${path}`, { cache: "no-store", ...init });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message = Array.isArray(body?.message) ? body.message.join(" ") : body?.message;
    throw new Error(typeof message === "string" ? message : "Impossible de charger les données. Réessayez.");
  }
  return response.json() as Promise<T>;
}

function usePortalData<T>(path: string | null) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<DataResult<T>>();
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    void portalFetch<T>(path, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setResult({ path, data }); })
      .catch((error: Error) => { if (!controller.signal.aborted) setResult({ path, error: error.message }); });
    return () => controller.abort();
  }, [path, version]);
  const current = result?.path === path ? result : undefined;
  return { data: current?.data, error: current?.error, loading: Boolean(path && !current), reload: () => setVersion((value) => value + 1) };
}

function sendPortal<T>(path: string, method: "POST" | "PATCH", payload: Record<string, unknown>) {
  return portalFetch<T>(path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
}

function slotLabel(slot: Slot) {
  return `${formatDay(slot.date)} · ${slot.startTime} – ${slot.endTime}`;
}

function PortalHeading({ title, children }: { title: string; children?: ReactNode }) {
  const { t } = useLanguage();
  return <div className="welcome-row"><h1>{t(title)}</h1>{children}</div>;
}

function ReloadButton({ reload }: { reload: () => void }) {
  const { t } = useLanguage();
  return <button type="button" className="secondary-button" onClick={reload}><RefreshCw size={15} /> {t("Actualiser")}</button>;
}

function SlotPicker({ slots, selected, onChange, disabled }: { slots: Slot[]; selected: Slot | null; onChange: (slot: Slot | null) => void; disabled: boolean }) {
  const { t } = useLanguage();
  const [day, setDay] = useState("");
  const days = [...new Set(slots.map((slot) => slot.date))];
  const activeDay = days.includes(day) ? day : "";
  return <>
    <Field label="Date">
      <AppSelect value={activeDay} onChange={(event) => { setDay(event.target.value); onChange(null); }} disabled={disabled} required>
        <option value="">{t("Sélectionner une date")}</option>
        {days.map((date) => <option key={date} value={date}>{formatDay(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</option>)}
      </AppSelect>
    </Field>
    <Field label="Créneau">
      <AppSelect value={selected?.date === activeDay ? selected.startTime : ""} onChange={(event) => onChange(slots.find((slot) => slot.date === activeDay && slot.startTime === event.target.value) ?? null)} disabled={disabled || !activeDay} required>
        <option value="">{t("Sélectionner un créneau")}</option>
        {slots.filter((slot) => slot.date === activeDay).map((slot) => <option key={slot.startTime} value={slot.startTime}>{slot.startTime} – {slot.endTime}</option>)}
      </AppSelect>
    </Field>
  </>;
}

export function BookingView() {
  const { t } = useLanguage();
  const doctors = usePortalData<Doctor[]>("/doctors");
  const [specialty, setSpecialty] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [selection, setSelection] = useState<Slot | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<AppointmentRequest>();
  const slots = usePortalData<Slot[]>(doctorId ? `/doctors/${doctorId}/slots` : null);
  const specialties = [...new Set((doctors.data ?? []).flatMap((doctor) => doctor.specialty ? [doctor.specialty] : []))];
  const doctorOptions = doctors.data?.filter((doctor) => doctor.specialty === specialty) ?? [];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selection || !doctorId || submitting) return;
    const reason = new FormData(event.currentTarget).get("reason");
    setSubmitting(true);
    setError("");
    try {
      const request = await sendPortal<AppointmentRequest>("/requests", "POST", { doctorId, date: selection.date, startTime: selection.startTime, reason });
      setSent(request);
    } catch (cause) {
      setError((cause as Error).message);
      setSelection(null);
      slots.reload();
    } finally {
      setSubmitting(false);
    }
  }

  return <>
    <PortalHeading title="Demander un rendez-vous" />
    {doctors.loading && <LoadingPanel />}
    {doctors.error && <p className="form-error" role="alert">{t(doctors.error)}</p>}
    {sent ? <section className="panel portal-panel">
      <h2>{t("Demande envoyée")}</h2>
      <p>{sent.doctor.name} · {slotLabel(sent.requested)}</p>
      <StatusPill {...requestStatuses.PENDING} />
      <Link href="/patient/rendez-vous" className="primary-button">{t("Suivre mes demandes")} <ChevronRight size={16} /></Link>
    </section> : doctors.data && (specialties.length ? <section className="panel portal-panel">
      <form className="portal-form" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Spécialité médicale">
            <AppSelect value={specialty} onChange={(event) => { setSpecialty(event.target.value); setDoctorId(""); setSelection(null); }} disabled={submitting} required>
              <option value="">{t("Sélectionner une spécialité")}</option>
              {specialties.map((value) => <option key={value} value={value}>{value}</option>)}
            </AppSelect>
          </Field>
          <Field label="Médecin">
            <AppSelect value={doctorId} onChange={(event) => { setDoctorId(event.target.value); setSelection(null); }} disabled={!specialty || submitting} required>
              <option value="">{t("Sélectionner un médecin")}</option>
              {doctorOptions.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}</option>)}
            </AppSelect>
          </Field>
          {slots.data && slots.data.length > 0 && <SlotPicker key={doctorId} slots={slots.data} selected={selection} onChange={setSelection} disabled={submitting} />}
          <Field label="Motif de la consultation (facultatif)" wide><textarea name="reason" maxLength={500} rows={3} disabled={submitting} /></Field>
        </div>
        {slots.loading && <p role="status">{t("Chargement des créneaux…")}</p>}
        {slots.data?.length === 0 && <p>{t("Aucun créneau disponible sur les 30 prochains jours.")}</p>}
        {(error || slots.error) && <p className="form-error" role="alert">{t(error || slots.error || "")}</p>}
        <button className="primary-button" disabled={!selection || submitting}><CalendarPlus size={16} /> {t("Envoyer la demande")}</button>
      </form>
    </section> : <EmptyState>{t("Aucun médecin avec une spécialité renseignée dans cet établissement.")}</EmptyState>)}
  </>;
}

function useRequestDecision(doctor: boolean, reload: () => void) {
  const [busy, setBusy] = useState<string>();
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  async function decide(request: AppointmentRequest, action: Decision, slot?: Slot) {
    if (busy) return false;
    setBusy(request.id);
    setFeedback(undefined);
    try {
      const updated = await sendPortal<AppointmentRequest>(`${doctor ? "/doctor" : ""}/requests/${request.id}`, "PATCH", {
        action, version: request.updatedAt, ...(slot ? { date: slot.date, startTime: slot.startTime } : {}),
      });
      setFeedback({ text: updated.status === "ACCEPTED" ? "Rendez-vous confirmé." : updated.status === "PROPOSED" ? "Proposition envoyée au patient." : "Refus enregistré." });
      reload();
      return true;
    } catch (error) {
      setFeedback({ text: (error as Error).message, error: true });
      reload();
      return false;
    } finally {
      setBusy(undefined);
    }
  }
  return { busy, feedback, decide };
}

function DecisionFeedback({ feedback }: { feedback?: { text: string; error?: boolean } }) {
  const { t } = useLanguage();
  return feedback ? <p className={feedback.error ? "form-error" : "form-notice"} role={feedback.error ? "alert" : "status"}>{t(feedback.text)}</p> : null;
}

function RequestCard({ request, doctor, children }: { request: AppointmentRequest; doctor?: boolean; children?: ReactNode }) {
  const { t } = useLanguage();
  return <article className="panel portal-panel">
    <div className="portal-card-heading">
      <div><h3>{doctor ? request.patientName : request.doctor.name}</h3>{!doctor && request.doctor.specialty && <p>{request.doctor.specialty}</p>}</div>
      <StatusPill {...requestStatuses[request.status]} />
    </div>
    <dl className="portal-details">
      <dt>{t("Créneau demandé")}</dt><dd>{slotLabel(request.requested)}</dd>
      {request.proposed && <><dt>{t("Créneau proposé")}</dt><dd>{slotLabel(request.proposed)}</dd></>}
      {request.reason && <><dt>{t("Motif")}</dt><dd className="multiline-text">{request.reason}</dd></>}
    </dl>
    {children}
  </article>;
}

export function PatientAppointmentsView() {
  const { t } = useLanguage();
  const { data, error, loading, reload } = usePortalData<{ appointments: Appointment[]; requests: AppointmentRequest[] }>("/appointments");
  const { busy, feedback, decide } = useRequestDecision(false, reload);
  const today = clinicDay();
  const appointments = [...(data?.appointments ?? [])].sort((first, second) => {
    const firstUpcoming = first.date >= today && ["PLANNED", "CONFIRMED", "ARRIVED", "IN_CONSULTATION"].includes(first.status);
    const secondUpcoming = second.date >= today && ["PLANNED", "CONFIRMED", "ARRIVED", "IN_CONSULTATION"].includes(second.status);
    if (firstUpcoming !== secondUpcoming) return firstUpcoming ? -1 : 1;
    return firstUpcoming ? bySchedule(first, second) : bySchedule(second, first);
  });

  return <>
    <PortalHeading title="Mes rendez-vous">
      <div className="portal-actions"><ReloadButton reload={reload} /><Link className="primary-button" href="/patient/nouveau"><CalendarPlus size={17} /> {t("Demander un rendez-vous")}</Link></div>
    </PortalHeading>
    {loading && <LoadingPanel />}
    {error && <p className="form-error" role="alert">{t(error)}</p>}
    {data && <div className="portal-stack">
      <PaginatedTable headers={["Date et heure", "Médecin", "Type", "Statut"]} items={appointments} getKey={(entry) => entry.id} emptyLabel="Aucun rendez-vous dans cet établissement."
        renderRow={(entry) => <tr key={entry.id}>
          <th scope="row">{slotLabel(entry)}</th>
          <td className="cell-lines"><span>{entry.doctor.name}</span>{entry.doctor.specialty && <small>{entry.doctor.specialty}</small>}</td>
          <td className="cell-lines"><span>{t(appointmentTypes[entry.type])}</span>{entry.reason && <small>{entry.reason}</small>}</td>
          <td><StatusPill {...appointmentStatuses[entry.status]} /></td>
        </tr>} />
      <section className="portal-stack" aria-labelledby="my-requests">
        <h2 id="my-requests">{t("Mes demandes")}</h2>
        <DecisionFeedback feedback={feedback} />
        {data.requests.length ? data.requests.map((request) => <RequestCard key={request.id} request={request}>
          {request.status === "PROPOSED" && <div className="portal-actions">
            <button type="button" className="primary-button" disabled={Boolean(busy)} onClick={() => void decide(request, "ACCEPT")}>{t("Accepter la proposition")}</button>
            <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => void decide(request, "DECLINE")}>{t("Refuser la proposition")}</button>
          </div>}
        </RequestCard>) : <EmptyState>{t("Vous n’avez envoyé aucune demande.")}</EmptyState>}
      </section>
    </div>}
  </>;
}

export function PatientPrescriptionsView() {
  const { t } = useLanguage();
  const { data, error, loading, reload } = usePortalData<Prescription[]>("/prescriptions");
  return <>
    <PortalHeading title="Mes ordonnances"><ReloadButton reload={reload} /></PortalHeading>
    {loading && <LoadingPanel />}
    {error && <p className="form-error" role="alert">{t(error)}</p>}
    {data?.length === 0 && <EmptyState>{t("Aucune ordonnance validée dans cet établissement.")}</EmptyState>}
    <div className="portal-stack">{data?.map((prescription) => <article className="panel portal-panel" key={prescription.id}>
      <div className="portal-card-heading">
        <h2>{prescription.doctor.name}</h2>
        <time dateTime={prescription.validatedAt}>{formatRecordedDate(prescription.validatedAt)}</time>
      </div>
      {prescription.appointmentDate && <p>{t("Rendez-vous du")} {formatDay(prescription.appointmentDate)}</p>}
      {prescription.items.length > 0 && <ul className="portal-prescription-items">{prescription.items.map((item) => <li key={item.id}>
        <strong>{[item.medicationName, item.strength].filter(Boolean).join(" ") || t("Médicament ou examen")}</strong>
        <span>{[item.quantity != null ? `${t("Quantité")} ${item.quantity}` : null, item.dosage, item.frequency, item.duration].filter(Boolean).join(" · ")}</span>
        {item.instructions && <span className="multiline-text">{item.instructions}</span>}
      </li>)}</ul>}
      {prescription.note && <p className="multiline-text">{prescription.note}</p>}
    </article>)}</div>
  </>;
}

function Counterproposal({ request, disabled, onCancel, onSubmit }: {
  request: AppointmentRequest; disabled: boolean; onCancel: () => void; onSubmit: (slot: Slot) => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const { data, error, loading, reload } = usePortalData<Slot[]>(`/doctor/requests/${request.id}/slots`);
  const [selection, setSelection] = useState<Slot | null>(null);
  const available = data?.filter((slot) => [request.requested, request.proposed].every((entry) => entry?.date !== slot.date || entry.startTime !== slot.startTime));
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selection || disabled) return;
    if (!await onSubmit(selection)) { setSelection(null); reload(); }
  }
  return <form className="portal-form portal-counterproposal" onSubmit={submit}>
    {loading && <p role="status">{t("Chargement des créneaux…")}</p>}
    {error && <p className="form-error" role="alert">{t(error)}</p>}
    {available?.length === 0 && <p>{t("Aucun autre créneau disponible.")}</p>}
    {available && available.length > 0 && <div className="form-grid"><SlotPicker slots={available} selected={selection} onChange={setSelection} disabled={disabled} /></div>}
    <div className="portal-actions">
      <button className="primary-button" disabled={!selection || disabled}>{t("Envoyer la proposition")}</button>
      <button type="button" className="secondary-button" disabled={disabled} onClick={onCancel}>{t("Annuler")}</button>
    </div>
  </form>;
}

export function DoctorRequestsView() {
  const { t } = useLanguage();
  const { data, error, loading, reload } = usePortalData<AppointmentRequest[]>("/doctor/requests");
  const { busy, feedback, decide } = useRequestDecision(true, reload);
  const [proposing, setProposing] = useState<string>();
  const open = (request: AppointmentRequest) => request.status === "PENDING" || request.status === "PROPOSED";
  const requests = [...(data ?? [])].sort((first, second) => Number(open(second)) - Number(open(first)));
  return <>
    <PortalHeading title="Demandes de rendez-vous"><ReloadButton reload={reload} /></PortalHeading>
    {loading && <LoadingPanel />}
    {error && <p className="form-error" role="alert">{t(error)}</p>}
    <DecisionFeedback feedback={feedback} />
    {data?.length === 0 && <EmptyState>{t("Aucune demande de rendez-vous reçue.")}</EmptyState>}
    <div className="portal-stack">{requests.map((request) => <RequestCard doctor key={request.id} request={request}>
      {open(request) && (proposing === request.id
        ? <Counterproposal key={request.updatedAt} request={request} disabled={Boolean(busy)} onCancel={() => setProposing(undefined)} onSubmit={async (slot) => {
          const sent = await decide(request, "PROPOSE", slot);
          if (sent) setProposing(undefined);
          return sent;
        }} />
        : <div className="portal-actions">
          {request.status === "PENDING" && <button type="button" className="primary-button" disabled={Boolean(busy)} onClick={() => void decide(request, "ACCEPT")}>{t("Accepter la demande")}</button>}
          <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => setProposing(request.id)}>{t("Proposer un autre créneau")}</button>
          <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => void decide(request, "DECLINE")}>{t("Refuser la demande")}</button>
        </div>)}
      {request.appointmentId && <Link className="record-link" href={`/agenda?fiche=${request.appointmentId}`}>{t("Ouvrir dans l’agenda")} <ChevronRight size={14} /></Link>}
    </RequestCard>)}</div>
  </>;
}
