"use client";

import { Archive, ArchiveRestore, Pencil, Plus, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { authenticatedFetch, getAuthSession, type AuthSession } from "../auth-client";
import { ConfirmDialog, Field, PaginatedTable, SelectMenu } from "../shared/components";
import { useLanguage } from "../i18n";

const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
type Parameter = { id: string; category: string; code: string; label: string; labelEn?: string | null; description?: string | null; isActive: boolean };
type ReferenceCategory = { code: string; label: string; labelEn?: string | null; description: string | null };
type ReferenceFields = { code: string; label: string; labelEn?: string; description: string };
type ParameterForm = ReferenceFields & { category: string };

const emptyFields: ReferenceFields = { code: "", label: "", labelEn: "", description: "" };
const creationOptions = [
  { value: "value", label: "Ajouter une valeur" },
  { value: "category", label: "Créer une catégorie" },
] as const;

export default function ReferentialsPage() {
  const { t, language } = useLanguage();
  const [session, setSession] = useState<AuthSession | null>(null);
  const [categories, setCategories] = useState<ReferenceCategory[]>([]);
  const [parameters, setParameters] = useState<Parameter[]>([]);
  const [message, setMessage] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [state, setState] = useState("");
  const [modal, setModal] = useState<"create" | "edit" | null>(null);
  const [creationType, setCreationType] = useState<"value" | "category">("value");
  const [valueForm, setValueForm] = useState<ParameterForm>({ ...emptyFields, category: "" });
  const [categoryForm, setCategoryForm] = useState<ReferenceFields>(emptyFields);
  const [editing, setEditing] = useState<Parameter | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Parameter | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<Parameter | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => setSession(getAuthSession()), []);
  async function loadParameters() {
    try {
      const response = await authenticatedFetch(apiBase, "/admin/parameters");
      if (!response.ok) throw new Error(`API (${response.status})`);
      setParameters(await response.json() as Parameter[]);
    } catch {
      setMessage("Impossible de charger les référentiels.");
    }
  }

  async function loadCategories() {
    try {
      const response = await authenticatedFetch(apiBase, "/admin/parameter-categories");
      if (!response.ok) throw new Error(`API (${response.status})`);
      const data = await response.json() as ReferenceCategory[];
      setCategories((current) => [...data, ...current.filter(({ code }) => !data.some((entry) => entry.code === code))]);
    } catch {
      setMessage("Impossible de charger les référentiels.");
    }
  }

  useEffect(() => {
    if (!session?.user.isPlatformAdmin) return;
    void loadParameters();
    void loadCategories();
  }, [session]);

  useEffect(() => {
    if (!modal) return;
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, [modal]);

  if (!session) return null;
  if (!session.user.isPlatformAdmin) return <section className="panel access-denied"><h1>{t("Référentiels")}</h1><p>{t("Cette page est réservée à l’administrateur de l’application.")}</p></section>;

  const creatingCategory = modal === "create" && creationType === "category";
  const fields = creatingCategory ? categoryForm : valueForm;
  const categoryOptions = categories.map(({ code, label, labelEn }) => ({ value: code, label, labelEn }));
  const categoryLabels = new Map(categories.map(({ code, label, labelEn }) => [code, language === "en" ? (labelEn || label) : label]));

  function openCreate() {
    setEditing(null);
    setCreationType("value");
    const defaultCategory = categories.some(({ code }) => code === "ROOM_TYPE") ? "ROOM_TYPE" : categories[0]?.code ?? "";
    setValueForm({ ...emptyFields, category: category || defaultCategory });
    setCategoryForm(emptyFields);
    setFormError("");
    setModal("create");
  }

  function openEdit(parameter: Parameter) {
    setEditing(parameter);
    setValueForm({ category: parameter.category, code: parameter.code, label: parameter.label, labelEn: parameter.labelEn ?? "", description: parameter.description ?? "" });
    setFormError("");
    setModal("edit");
  }

  function updateFields(field: keyof ReferenceFields, value: string) {
    if (creatingCategory) setCategoryForm((current) => ({ ...current, [field]: value }));
    else setValueForm((current) => ({ ...current, [field]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const id = editing?.id;
    const failure = creatingCategory ? "Impossible d’enregistrer cette catégorie." : "Impossible d’enregistrer ce référentiel.";
    const path = creatingCategory ? "/admin/parameter-categories" : `/admin/parameters${id ? `/${id}` : ""}`;
    setFormError("");
    setSaving(true);
    try {
      const response = await authenticatedFetch(apiBase, path, {
        method: id ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(fields),
      });
      if (!response.ok) {
        setFormError(creatingCategory && response.status === 409 ? "Ce code de catégorie est déjà utilisé." : failure);
        return;
      }
      if (creatingCategory) {
        const created = await response.json() as ReferenceCategory;
        setCategories((current) => [...current.filter(({ code }) => code !== created.code), created]);
        setCategory(created.code);
        setQuery("");
        setState("");
      }
      setMessage(creatingCategory ? "Catégorie ajoutée." : id ? "Référentiel modifié." : "Référentiel ajouté.");
      setModal(null);
      setEditing(null);
      if (!creatingCategory) await loadParameters();
    } catch {
      setFormError(failure);
    } finally {
      setSaving(false);
    }
  }
  async function archive() {
    if (!archiveTarget) return;
    const response = await fetch(`${apiBase}/admin/parameters/${archiveTarget.id}/archive`, { method: "PATCH", headers: { authorization: `Bearer ${session!.accessToken}` } });
    setMessage(response.ok ? "Référentiel archivé." : "Impossible d’archiver ce référentiel.");
    setArchiveTarget(null);
    if (response.ok) await loadParameters();
  }
  async function restore() {
    if (!restoreTarget) return;
    const response = await fetch(`${apiBase}/admin/parameters/${restoreTarget.id}/restore`, { method: "PATCH", headers: { authorization: `Bearer ${session!.accessToken}` } });
    setMessage(response.ok ? "Référentiel désarchivé." : "Impossible de désarchiver ce référentiel.");
    setRestoreTarget(null);
    if (response.ok) await loadParameters();
  }
  const filtered = parameters.filter((parameter) =>
    (!category || parameter.category === category)
    && (!state || (state === "active" ? parameter.isActive : !parameter.isActive))
    && `${parameter.category} ${categoryLabels.get(parameter.category) ?? ""} ${parameter.code} ${parameter.label} ${parameter.description ?? ""}`.toLowerCase().includes(query.toLowerCase()),
  );

  return <div className="reference-page">
    <div className="welcome-row"><div><p className="eyebrow">{t("Administration plateforme")}</p><h1>{t("Référentiels")}</h1><p className="subheading">{t("Types de rendez-vous, salles, services et paramètres partagés.")}</p></div></div>
    <section className="panel reference-list-panel">
      <div className="reference-toolbar">
        <input className="reference-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Filtrer les référentiels")} aria-label={t("Filtrer les référentiels")} />
        <SelectMenu
          value={category}
          onChange={setCategory}
          ariaLabel={t("Filtrer par catégorie")}
          options={[{ value: "", label: "Toutes les catégories" }, ...categoryOptions]}
        />
        <SelectMenu
          value={state}
          onChange={setState}
          ariaLabel={t("Filtrer par état")}
          options={[{ value: "", label: "Tous les états" }, { value: "active", label: "Actifs" }, { value: "archived", label: "Archivés" }]}
        />
        <button type="button" className="primary-button reference-add-button" onClick={openCreate} disabled={saving}><Plus size={17} /> {t("Ajouter")}</button>
      </div>
      {message && <p className="form-notice reference-message" role="status">{t(message)}</p>}
      <PaginatedTable
        headers={["Catégorie", "Code", "Libellé", "Libellé en anglais", "État", "Actions"]}
        items={filtered}
        getKey={(parameter) => parameter.id}
        emptyLabel={category && !query && !state ? "Aucune valeur dans cette catégorie." : "Aucun référentiel ne correspond à ces filtres."}
        renderRow={(parameter) => <tr key={parameter.id}>
          <td>{categoryLabels.get(parameter.category) ?? parameter.category}</td>
          <th scope="row">{parameter.code}</th>
          <td title={parameter.description ?? undefined}>{parameter.label}</td>
          <td>{parameter.labelEn || "—"}</td>
          <td>{t(parameter.isActive ? "Actif" : "Archivé")}</td>
          <td className="table-actions actions-column">
            <button type="button" className="table-action icon-action" title={t("Modifier")} aria-label={`${t("Modifier")} ${parameter.label}`} onClick={() => openEdit(parameter)} disabled={saving}><Pencil size={15} /></button>
            {parameter.isActive
              ? <button type="button" className="table-action danger icon-action" title={t("Archiver")} aria-label={`${t("Archiver")} ${parameter.label}`} onClick={() => setArchiveTarget(parameter)}><Archive size={15} /></button>
              : <button type="button" className="table-action icon-action" title={t("Désarchiver")} aria-label={`${t("Désarchiver")} ${parameter.label}`} onClick={() => setRestoreTarget(parameter)}><ArchiveRestore size={15} /></button>}
          </td>
        </tr>}
      />
    </section>
    {modal && <dialog
      ref={dialog}
      className="editor-dialog reference-dialog"
      aria-labelledby="reference-dialog-title"
      onCancel={(event) => { event.preventDefault(); if (!saving) setModal(null); }}
      onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setModal(null); }}
    >
      <header className="editor-heading">
        <h2 id="reference-dialog-title">{t(modal === "edit" ? "Modifier un référentiel" : "Ajouter un référentiel")}</h2>
        <button type="button" className="round-button" aria-label={t("Fermer")} onClick={() => setModal(null)} disabled={saving}><X size={19} /></button>
      </header>
      <form className="editor-form" onSubmit={submit}>
        {modal === "create" && <fieldset className="form-grid reference-add-mode" disabled={saving}>
          <legend>{t("Type d’ajout")}</legend>
          {creationOptions.map(({ value, label }) => (
            <label key={value}>
              <input
                type="radio"
                name="creationType"
                value={value}
                checked={creationType === value}
                onChange={() => { setCreationType(value); setFormError(""); }}
              />
              {t(label)}
            </label>
          ))}
        </fieldset>}
        <fieldset className="form-grid" disabled={saving}>
          {!creatingCategory && <Field label="Catégorie">
            <select name="category" value={valueForm.category} onChange={(event) => setValueForm({ ...valueForm, category: event.target.value })} required>
              <option value="" disabled>{t("Sélectionner une catégorie")}</option>
              {categoryOptions.map(({ value }) => <option key={value} value={value}>{categoryLabels.get(value)}</option>)}
            </select>
          </Field>}
          <Field label="Code">
            <input
              name="code"
              value={fields.code}
              onChange={(event) => updateFields("code", event.target.value)}
              placeholder={creatingCategory ? "STATUT_DOSSIER" : "CONSULTATION"}
              pattern={creatingCategory ? "[A-Za-z0-9_]+" : undefined}
              title={creatingCategory ? t("Utilisez uniquement des lettres sans accent, des chiffres ou des tirets bas (_).") : undefined}
              maxLength={creatingCategory ? 64 : undefined}
              required
            />
          </Field>
          <Field label="Libellé">
            <input
              name="label"
              value={fields.label}
              onChange={(event) => updateFields("label", event.target.value)}
              placeholder={t(creatingCategory ? "Statut du dossier" : "Salle de consultation")}
              minLength={creatingCategory ? 2 : undefined}
              maxLength={creatingCategory ? 160 : undefined}
              required
            />
          </Field>
          {!creatingCategory && <Field label="Libellé en anglais">
            <input
              name="labelEn"
              value={valueForm.labelEn ?? ""}
              onChange={(event) => updateFields("labelEn", event.target.value)}
              placeholder="Consultation room"
              maxLength={160}
            />
          </Field>}
          <Field label="Description" wide>
            <textarea name="description" rows={3} value={fields.description} onChange={(event) => updateFields("description", event.target.value)} />
          </Field>
        </fieldset>
        {formError && <p className="form-error" role="alert">{t(formError)}</p>}
        <footer className="editor-actions">
          <button type="button" className="secondary-button" onClick={() => setModal(null)} disabled={saving}>{t("Annuler")}</button>
          <button type="submit" className="primary-button" disabled={saving || (!creatingCategory && !valueForm.category)}>
            {t(modal === "edit" ? "Enregistrer" : creatingCategory ? "Créer la catégorie" : "Ajouter la valeur")}
          </button>
        </footer>
      </form>
    </dialog>}
    <ConfirmDialog open={Boolean(archiveTarget)} title="Archiver le référentiel" message={archiveTarget ? "Voulez-vous archiver ce référentiel ?" : ""} confirmLabel="Archiver" onCancel={() => setArchiveTarget(null)} onConfirm={() => void archive()} />
    <ConfirmDialog open={Boolean(restoreTarget)} title="Désarchiver le référentiel" message={restoreTarget ? "Voulez-vous réactiver ce référentiel ?" : ""} confirmLabel="Désarchiver" onCancel={() => setRestoreTarget(null)} onConfirm={() => void restore()} />
  </div>;
}

