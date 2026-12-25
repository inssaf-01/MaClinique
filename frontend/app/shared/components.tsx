"use client";

import { Check, ChevronDown, Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useClinic } from "../clinique/clinic-provider";
import { patientName, type ClinicData, type ScheduleSlot } from "../clinique/model";
import { useLanguage } from "../i18n";

export function ModuleHeading({ title, description, action }: {
  title: string;
  description?: string;
  action?: { href: string; label: string };
}) {
  const { t } = useLanguage();
  return (
    <div className="welcome-row module-heading">
      <div><h1>{t(title)}</h1>{description && <p className="subheading">{t(description)}</p>}</div>
      {action && <Link className="primary-button" href={action.href} scroll={false}><Plus size={18} />{t(action.label)}</Link>}
    </div>
  );
}

export function LoadingPanel() {
  const { t } = useLanguage();
  return <p role="status" className="panel empty-state">{t("Chargement…")}</p>;
}

export function EmptyState({ children }: { children: ReactNode }) {
  const { t } = useLanguage();
  return <p className="empty-state">{typeof children === "string" ? t(children) : children}</p>;
}

export function ConfirmDialog({ open, title = "Confirmation", message, confirmLabel = "Confirmer", onConfirm, onCancel }: {
  open: boolean; title?: string; message: string; confirmLabel?: string; onConfirm: () => void; onCancel: () => void;
}) {
  const { t } = useLanguage();
  if (!open) return null;
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
    <section className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-dialog-title">
      <h2 id="confirm-dialog-title">{t(title)}</h2><p>{t(message)}</p>
      <div className="confirm-actions"><button type="button" className="secondary-button" onClick={onCancel}>{t("Annuler")}</button><button type="button" className="primary-button" onClick={onConfirm}>{t(confirmLabel)}</button></div>
    </section>
  </div>;
}

type PaginatedTableProps<T> = {
  pagination?: { page: number; total: number; onPageChange: (page: number) => void };
  headers: string[];
  rows?: (string | number)[][];
  actions?: (index: number) => ReactNode;
  items?: T[];
  getKey?: (item: T) => string;
  renderRow?: (item: T) => ReactNode;
  emptyLabel?: string;
  pageSize?: number;
  className?: string;
};

export function PaginatedTable<T = never>({ headers, rows = [], actions, items, renderRow, emptyLabel = "Aucun résultat.", pageSize = 8, className = "", pagination }: PaginatedTableProps<T>) {
  const { t } = useLanguage();
  const [localPage, setLocalPage] = useState(1);
  const page = pagination?.page ?? localPage;
  const setPage = (next: number | ((value: number) => number)) => { const value = typeof next === "function" ? next(page) : next; if (pagination) pagination.onPageChange(value); else setLocalPage(value); };
  const total = pagination?.total ?? (items ? items.length : rows.length);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, pages);
  const start = (currentPage - 1) * pageSize;
  const visibleItems = pagination ? items ?? [] : items?.slice(start, start + pageSize) ?? [];
  const visibleRows = pagination ? rows : rows.slice(start, start + pageSize);
  useEffect(() => { if (!pagination) setLocalPage(1); }, [total, Boolean(pagination)]);
  useEffect(() => { if (page > pages) setPage(pages); }, [page, pages]);
  return <section className="panel list-panel"><div className="table-wrap"><table className={`module-table ${className}`}><thead><tr>{headers.map((header) => <th scope="col" key={header}>{t(header)}</th>)}{actions && <th scope="col">{t("Actions")}</th>}</tr></thead><tbody>{items && renderRow ? visibleItems.map(renderRow) : visibleRows.map((row, index) => <tr key={start + index}>{row.map((cell, cellIndex) => cellIndex === 0 ? <th key={cellIndex}>{cell}</th> : <td key={cellIndex}>{cell}</td>)}{actions && <td className="table-actions">{actions(start + index)}</td>}</tr>)}</tbody></table></div>{!total && <p className="empty-state">{t(items ? emptyLabel : "Aucun résultat.")}</p>}<Pagination currentPage={currentPage} pages={pages} total={total} start={start} end={Math.min(start + pageSize, total)} onFirst={() => setPage(1)} onPrevious={() => setPage((value) => value - 1)} onNext={() => setPage((value) => value + 1)} onLast={() => setPage(pages)} /></section>;
}

export function Pagination({ currentPage, pages, total, start, end, onFirst, onPrevious, onNext, onLast }: { currentPage: number; pages: number; total: number; start: number; end: number; onFirst: () => void; onPrevious: () => void; onNext: () => void; onLast: () => void }) {
  const { t } = useLanguage();
  return <div className="pagination" role="navigation" aria-label={t("Pagination")}>
    <span className="pagination-count">{total ? `${t("Affichage de")} ${start + 1} ${t("à")} ${end} ${t("sur")} ${total}` : t("Aucun élément")}</span>
    <div className="pagination-controls"><button type="button" aria-label={t("Première page")} title={t("Première page")} disabled={currentPage === 1} onClick={onFirst}>«</button><button type="button" aria-label={t("Page précédente")} title={t("Page précédente")} disabled={currentPage === 1} onClick={onPrevious}>{t("Précédent")}</button><span className="pagination-page" aria-live="polite">{t("Page")} <b>{currentPage}</b><em>/</em>{pages}</span><button type="button" aria-label={t("Page suivante")} title={t("Page suivante")} disabled={currentPage === pages} onClick={onNext}>{t("Suivant")}</button><button type="button" aria-label={t("Dernière page")} title={t("Dernière page")} disabled={currentPage === pages} onClick={onLast}>»</button></div>
  </div>;
}

export function StatusPill({ label, tone }: { label: string; tone: string }) {
  const { t } = useLanguage();
  return <span className={`status-pill ${tone}`}>{t(label)}</span>;
}

export function Field({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  const { t } = useLanguage();
  return <label className={`form-field${wide ? " field-wide" : ""}`}><span>{t(label)}</span>{children}</label>;
}

export function AppSelect({ className = "", ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`app-select${className ? ` ${className}` : ""}`} {...props} />;
}

type SelectMenuOption = { value: string; label: string; disabled?: boolean; icon?: ReactNode; translateLabel?: boolean };

type SelectMenuProps = {
  name?: string; options: SelectMenuOption[]; placeholder?: string;
  disabled?: boolean; required?: boolean; ariaLabel?: string; className?: string;
} & (
  { multiple: true; value: string[]; onChange: (values: string[]) => void }
  | { multiple?: false; value?: string; defaultValue?: string; onChange?: (value: string) => void }
);

export function SelectMenu(props: SelectMenuProps) {
  const { name, options, placeholder, disabled, required, ariaLabel, className = "" } = props;
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const selectId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [selected, setSelected] = useState(props.multiple ? "" : props.value ?? props.defaultValue ?? "");

  useEffect(() => {
    if (!open) return;
    const close = () => { setSearch(""); setOpen(false); };
    const closeOther = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== selectId) close();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) close();
    };
    window.addEventListener("maclinique-select-open", closeOther);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("maclinique-select-open", closeOther);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open, selectId]);

  const values = props.multiple ? props.value : [props.value ?? selected];
  const uniqueOptions = options.filter((option, index, allOptions) => allOptions.findIndex((candidate) => candidate.value === option.value) === index);
  const optionLabel = (option: SelectMenuOption) => option.translateLabel === false ? option.label : t(option.label);
  const selectedOptions = uniqueOptions.filter((option) => values.includes(option.value));
  const searchable = uniqueOptions.length > 5;
  const visibleOptions = searchable && search.trim()
    ? uniqueOptions.filter((option) => `${option.label} ${optionLabel(option)}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
    : uniqueOptions;

  function renderLabel(option: SelectMenuOption) {
    const label = optionLabel(option);
    return option.icon ? <span className="shared-select-option-label">{option.icon}{label}</span> : label;
  }

  function closeMenu() {
    setSearch("");
    setOpen(false);
    trigger.current?.focus();
  }

  function choose(optionValue: string) {
    if (props.multiple) {
      props.onChange(values.includes(optionValue) ? values.filter((value) => value !== optionValue) : [...values, optionValue]);
      return;
    }
    setSelected(optionValue);
    props.onChange?.(optionValue);
    closeMenu();
  }

  return <div ref={root} data-required-select={required && !disabled ? true : undefined} className={`shared-select${open ? " is-open" : ""}${className ? ` ${className}` : ""}`} onKeyDown={(event) => {
    if (!open || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    closeMenu();
  }}>
    {name && values.filter(Boolean).map((value) => <input key={value} type="hidden" name={name} value={value} required={required} />)}
    <button ref={trigger} type="button" className="shared-select-trigger" aria-label={t(ariaLabel ?? "Sélectionner")} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? selectId : undefined} disabled={disabled} onClick={() => {
      if (open) closeMenu();
      else {
        window.dispatchEvent(new CustomEvent("maclinique-select-open", { detail: selectId }));
        setOpen(true);
      }
    }}>
      {selectedOptions.length === 0 ? t(placeholder ?? "Sélectionner") : props.multiple
        ? <span className="shared-select-summary">{selectedOptions.map(optionLabel).join(", ")}</span>
        : renderLabel(selectedOptions[0])}
      <ChevronDown size={15} />
    </button>
    {open && <div className="shared-select-menu" id={selectId} role="listbox" aria-multiselectable={props.multiple || undefined} aria-label={t(ariaLabel ?? "Sélectionner")}>
      {searchable && <input className="shared-select-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} onClick={(event) => event.stopPropagation()} placeholder={t("Rechercher…")} aria-label={`${t("Rechercher dans")} ${t(ariaLabel ?? "la liste")}`} />}
      {visibleOptions.map((option) => {
        const active = values.includes(option.value);
        return <button type="button" role="option" aria-selected={active} disabled={disabled || option.disabled} className={active ? "active" : ""} key={option.value} onClick={() => choose(option.value)}>
          {props.multiple ? <span className="shared-select-multiple-option">{renderLabel(option)}{active && <Check size={15} aria-hidden="true" />}</span> : renderLabel(option)}
        </button>;
      })}
      {searchable && !visibleOptions.length && <span className="shared-select-empty">{t("Aucun résultat")}</span>}
    </div>}
  </div>;
}

export function SearchField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const { t } = useLanguage();
  return (
    <label className="search-field">
      <Search size={17} aria-hidden="true" />
      <input type="search" aria-label={t(label)} placeholder={t(label)} value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

export function EditorDialog({ title, closeHref, children, className = "", onClose }: { title: string; closeHref: string; children: ReactNode; className?: string; onClose?: () => void }) {
  const { t } = useLanguage();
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
      className={`editor-dialog${className ? ` ${className}` : ""}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose?.();
        router.replace(closeHref, { scroll: false });
      }}
    >
      <header className="editor-heading">
        <h2 id={titleId}>{t(title)}</h2>
        <button type="button" className="round-button" aria-label={t("Fermer la fiche")} onClick={() => { dialog.current?.close(); onClose?.(); router.replace(closeHref, { scroll: false }); }}><X size={19} /></button>
      </header>
      {children}
    </dialog>
  );
}

export function EditorUnavailable({ closeHref }: { closeHref: string }) {
  const { t } = useLanguage();
  return <EditorDialog title="Fiche indisponible" closeHref={closeHref}><EmptyState>{t("Cette fiche n’est plus disponible dans les données de l’établissement.")}</EmptyState></EditorDialog>;
}

export function EditorForm({ closeHref, onSave, onSubmitAsync, afterSave, children, saveLabel = "Enregistrer", validateLabel }: {
  onSubmitAsync?: (fields: FormData, validate: boolean) => Promise<void>;
  closeHref: string;
  onSave?: (data: ClinicData, fields: FormData, validate: boolean) => ClinicData;
  afterSave?: (data: ClinicData, fields: FormData) => Promise<void>;
  children: ReactNode;
  saveLabel?: string;
  validateLabel?: string;
}) {
  const { t } = useLanguage();
  const clinic = useClinic();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const submitted = useRef(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if ((!onSave && !onSubmitAsync) || !clinic || submitted.current) return;
    for (const select of event.currentTarget.querySelectorAll<HTMLElement>('[data-required-select="true"]')) {
      if (!select.querySelector('input[type="hidden"]')) { setError(t("Veuillez remplir tous les champs obligatoires.")); select.querySelector('button')?.focus(); return; }
    }
    const fields = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const validate = submitter instanceof HTMLButtonElement && submitter.value === "validate";
    submitted.current = true;
    const failure = onSubmitAsync ? null : clinic.save((data) => onSave!(data, fields, validate));
    setError(failure);
    if (!failure) {
      setSaved(true);
      try {
        if (onSubmitAsync) await onSubmitAsync(fields, validate);
        else await clinic.flush();
        if (afterSave) await afterSave(clinic.data, fields);
        setSuccess(t("Modifications enregistrées avec succès."));
        submitted.current = true;
        window.setTimeout(() => router.replace(closeHref, { scroll: false }), 700);
      } catch (cause) {
        submitted.current = false;
        setSaved(false);
        setError(cause instanceof Error && cause.message ? cause.message : t("L’enregistrement a échoué. Vérifiez la connexion au serveur et réessayez."));
      }
    } else submitted.current = false;
  }

  return (
    <form className="editor-form" autoComplete="off" onSubmit={handleSubmit}>
      {children}
      {success && <p role="status" className="form-success">{success}</p>}
      {error && <p role="alert" className="form-error">{error}</p>}
      <footer className="editor-actions">
        <button type="button" className="secondary-button" onClick={() => router.replace(closeHref, { scroll: false })}>{onSave || onSubmitAsync ? t("Annuler") : t("Fermer")}</button>
        {(onSave || onSubmitAsync) && <button type="submit" disabled={saved} className={validateLabel ? "secondary-button" : "primary-button"}>{t(saveLabel)}</button>}
        {validateLabel && <button type="submit" disabled={saved} value="validate" className="primary-button">{t(validateLabel)}</button>}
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

export function PatientField({ patients, value, locked, onChange }: { patients: ClinicData["patients"]; value?: string; locked?: boolean; onChange?: (value: string) => void }) {
  return (
    <Field label="Patient">
      {locked ? <><input readOnly value={patientName(patients, value ?? "")} /><input type="hidden" name="patientId" value={value ?? ""} /></> : (
        <SelectMenu name="patientId" value={onChange ? value ?? "" : undefined} defaultValue={value ?? ""} onChange={onChange} required disabled={!patients.length} ariaLabel="Patient" placeholder={patients.length ? "Sélectionner un patient" : "Aucun patient inscrit"} options={patients.map((patient) => ({ value: patient.id, label: `${patient.firstName} ${patient.lastName}` }))} />
      )}
    </Field>
  );
}

export function DoctorField({ doctors, value, locked, name = "doctorId", label = "Médecin" }: {
  doctors: ClinicData["doctors"]; value?: string; locked?: boolean; name?: string; label?: string;
}) {
  return (
    <Field label={label}>
      {locked ? <><input readOnly value={doctors.find((doctor) => doctor.id === value)?.name ?? ""} /><input type="hidden" name={name} value={value ?? ""} /></> : (
        <SelectMenu name={name} defaultValue={value ?? ""} required disabled={!doctors.length} ariaLabel={label} placeholder={doctors.length ? "Sélectionner un médecin" : "Aucun médecin enregistré"} options={doctors.map((doctor) => ({ value: doctor.id, label: doctor.name }))} />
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

export function ScheduleFields({ slot, rooms, requiredRoom = false, disabled = false }: { slot: ScheduleSlot; rooms: ClinicData["rooms"]; requiredRoom?: boolean; disabled?: boolean }) {
  return (
    <>
      <Field label="Date"><input type="date" name="date" defaultValue={slot.date} required disabled={disabled} /></Field>
      <Field label={requiredRoom ? "Bloc opératoire" : "Salle"}>
        <SelectMenu name="roomId" defaultValue={slot.roomId} required={requiredRoom} disabled={disabled} ariaLabel={requiredRoom ? "Bloc opératoire" : "Salle"} placeholder={requiredRoom ? (rooms.length ? "Sélectionner un bloc" : "Aucun bloc opératoire") : (rooms.length ? "Aucune salle" : "Aucune salle enregistrée")} options={rooms.map((room) => ({ value: room.id, label: room.name }))} />
      </Field>
      <Field label="Heure de début"><input type="time" name="startTime" defaultValue={slot.startTime} required disabled={disabled} /></Field>
      <Field label="Heure de fin"><input type="time" name="endTime" defaultValue={slot.endTime} required disabled={disabled} /></Field>
    </>
  );
}

