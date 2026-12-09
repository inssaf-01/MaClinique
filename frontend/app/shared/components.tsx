"use client";

import { Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useClinic } from "../clinique/clinic-provider";
import { patientName, type ClinicData, type ScheduleSlot } from "../clinique/model";

export function ModuleHeading({ title, description, action }: {
  title: string;
  description?: string;
  action?: { href: string; label: string };
}) {
  return (
    <div className="welcome-row module-heading">
      <div><h1>{title}</h1>{description && <p className="subheading">{description}</p>}</div>
      {action && <Link className="primary-button" href={action.href} scroll={false}><Plus size={18} />{action.label}</Link>}
    </div>
  );
}

export function LoadingPanel() {
  return <p role="status" className="panel empty-state">Votre espace est prêt. Les informations de l’établissement apparaîtront ici dès qu’elles seront disponibles.</p>;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="empty-state">{children}</p>;
}

export function ConfirmDialog({ open, title = "Confirmation", message, confirmLabel = "Confirmer", onConfirm, onCancel }: {
  open: boolean; title?: string; message: string; confirmLabel?: string; onConfirm: () => void; onCancel: () => void;
}) {
  if (!open) return null;
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
    <section className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-dialog-title">
      <h2 id="confirm-dialog-title">{title}</h2><p>{message}</p>
      <div className="confirm-actions"><button type="button" className="secondary-button" onClick={onCancel}>Annuler</button><button type="button" className="primary-button" onClick={onConfirm}>{confirmLabel}</button></div>
    </section>
  </div>;
}

export function PaginatedTable({ headers, rows, actions, pageSize = 8 }: { headers: string[]; rows: (string | number)[][]; actions?: (index: number) => ReactNode; pageSize?: number }) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pages);
  const start = (currentPage - 1) * pageSize;
  const visibleRows = rows.slice(start, start + pageSize);
  useEffect(() => { if (page > pages) setPage(pages); }, [page, pages]);
  return <section className="panel list-panel"><div className="table-wrap"><table className="module-table"><thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}{actions && <th>Actions</th>}</tr></thead><tbody>{visibleRows.map((row, index) => <tr key={start + index}>{row.map((cell, cellIndex) => cellIndex === 0 ? <th key={cellIndex}>{cell}</th> : <td key={cellIndex}>{cell}</td>)}{actions && <td className="table-actions">{actions(start + index)}</td>}</tr>)}</tbody></table></div>{!rows.length && <p className="empty-state">Aucun résultat.</p>}{rows.length > pageSize && <div className="pagination"><span>{start + 1}–{Math.min(start + pageSize, rows.length)} sur {rows.length}</span><button type="button" disabled={currentPage === 1} onClick={() => setPage((value) => value - 1)}>Précédent</button><b>{currentPage} / {pages}</b><button type="button" disabled={currentPage === pages} onClick={() => setPage((value) => value + 1)}>Suivant</button></div>}</section>;
}

export function StatusPill({ label, tone }: { label: string; tone: string }) {
  return <span className={`status-pill ${tone}`}>{label}</span>;
}

export function Field({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={`form-field${wide ? " field-wide" : ""}`}><span>{label}</span>{children}</label>;
}

export function AppSelect({ className = "", ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`app-select${className ? ` ${className}` : ""}`} {...props} />;
}

export function SearchField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="search-field">
      <Search size={17} aria-hidden="true" />
      <input type="search" aria-label={label} placeholder={label} value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

export function EditorDialog({ title, closeHref, children }: { title: string; closeHref: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const router = useRouter();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className="editor-dialog"
      onCancel={(event) => {
        event.preventDefault();
        router.replace(closeHref, { scroll: false });
      }}
    >
      <header className="editor-heading">
        <h2 id={titleId}>{title}</h2>
        <Link href={closeHref} replace scroll={false} className="round-button" aria-label="Fermer la fiche"><X size={19} /></Link>
      </header>
      {children}
    </dialog>
  );
}

export function EditorUnavailable({ closeHref }: { closeHref: string }) {
  return <EditorDialog title="Fiche indisponible" closeHref={closeHref}><EmptyState>Cette fiche n’est plus disponible dans les données de l’établissement.</EmptyState></EditorDialog>;
}

export function EditorForm({ closeHref, onSave, children, saveLabel = "Enregistrer", validateLabel }: {
  closeHref: string;
  onSave?: (data: ClinicData, fields: FormData, validate: boolean) => ClinicData;
  children: ReactNode;
  saveLabel?: string;
  validateLabel?: string;
}) {
  const clinic = useClinic();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const submitted = useRef(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!onSave || !clinic || submitted.current) return;
    const fields = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const validate = submitter instanceof HTMLButtonElement && submitter.value === "validate";
    const failure = clinic.save((data) => onSave(data, fields, validate));
    setError(failure);
    if (!failure) {
      submitted.current = true;
      setSaved(true);
      router.replace(closeHref, { scroll: false });
    }
  }

  return (
    <form className="editor-form" autoComplete="off" onSubmit={handleSubmit}>
      {children}
      {error && <p role="alert" className="form-error">{error}</p>}
      <footer className="editor-actions">
        <Link href={closeHref} replace scroll={false} className="secondary-button">{onSave ? "Annuler" : "Fermer"}</Link>
        {onSave && <button type="submit" disabled={saved} className={validateLabel ? "secondary-button" : "primary-button"}>{saveLabel}</button>}
        {validateLabel && <button type="submit" disabled={saved} value="validate" className="primary-button">{validateLabel}</button>}
      </footer>
    </form>
  );
}

export function readField(fields: FormData, name: string) {
  const value = fields.get(name);
  return typeof value === "string" ? value : "";
}

export function readSchedule(fields: FormData): ScheduleSlot {
  return {
    date: readField(fields, "date"), startTime: readField(fields, "startTime"),
    endTime: readField(fields, "endTime"), roomId: readField(fields, "roomId"),
  };
}

export function PatientField({ patients, value, locked }: { patients: ClinicData["patients"]; value?: string; locked?: boolean }) {
  return (
    <Field label="Patient">
      {locked ? <input readOnly value={patientName(patients, value ?? "")} /> : (
        <select name="patientId" defaultValue={value ?? ""} required disabled={!patients.length}>
          <option value="" disabled>{patients.length ? "Sélectionner un patient" : "Aucun patient inscrit"}</option>
          {patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.firstName} {patient.lastName}</option>)}
        </select>
      )}
    </Field>
  );
}

export function DoctorField({ doctors, value, locked, name = "doctorId", label = "Médecin" }: {
  doctors: ClinicData["doctors"]; value?: string; locked?: boolean; name?: string; label?: string;
}) {
  return (
    <Field label={label}>
      {locked ? <input readOnly value={doctors.find((doctor) => doctor.id === value)?.name ?? ""} /> : (
        <select name={name} defaultValue={value ?? ""} required disabled={!doctors.length}>
          <option value="" disabled>{doctors.length ? "Sélectionner un médecin" : "Aucun médecin enregistré"}</option>
          {doctors.map((doctor) => <option value={doctor.id} key={doctor.id}>{doctor.name}</option>)}
        </select>
      )}
    </Field>
  );
}

export function CurrentDoctorField({ doctors, value, name = "doctorId", label = "Médecin connecté" }: {
  doctors: ClinicData["doctors"]; value?: string; name?: string; label?: string;
}) {
  const doctor = doctors.find((entry) => entry.id === value) ?? doctors[0];
  return <Field label={label}>
    <input readOnly value={doctor?.name ?? "Aucun médecin connecté"} />
    <input type="hidden" name={name} value={doctor?.id ?? ""} />
  </Field>;
}

export function ScheduleFields({ slot, rooms, requiredRoom = false }: { slot: ScheduleSlot; rooms: ClinicData["rooms"]; requiredRoom?: boolean }) {
  return (
    <>
      <Field label="Date"><input type="date" name="date" defaultValue={slot.date} required /></Field>
      <Field label={requiredRoom ? "Bloc opératoire" : "Salle"}>
        <select name="roomId" defaultValue={slot.roomId} required={requiredRoom}>
          <option value="" disabled={requiredRoom}>{requiredRoom ? (rooms.length ? "Sélectionner un bloc" : "Aucun bloc opératoire") : (rooms.length ? "Aucune salle" : "Aucune salle enregistrée")}</option>
          {rooms.map((room) => <option value={room.id} key={room.id}>{room.name}</option>)}
        </select>
      </Field>
      <Field label="Heure de début"><input type="time" name="startTime" defaultValue={slot.startTime} required /></Field>
      <Field label="Heure de fin"><input type="time" name="endTime" defaultValue={slot.endTime} required /></Field>
    </>
  );
}
