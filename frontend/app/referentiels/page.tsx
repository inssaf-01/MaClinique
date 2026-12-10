"use client";

import { Archive, ArchiveRestore, Pencil, Plus, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { authenticatedFetch, getAuthSession, type AuthSession } from "../auth-client";
import { ConfirmDialog, Field, PaginatedTable, SelectMenu } from "../shared/components";

const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
type Parameter = { id: string; category: string; code: string; label: string; description?: string | null; isActive: boolean };
type ParameterForm = { category: string; code: string; label: string; description: string };
const emptyForm: ParameterForm = { category: "ROOM_TYPE", code: "", label: "", description: "" };
const categoryLabels: Record<string, string> = { ROOM_TYPE: "Type de salle", APPOINTMENT_TYPE: "Type de rendez-vous", SERVICE_TYPE: "Type de service", ORGANIZATION_TYPE: "Type d’établissement" };

export default function ReferentialsPage() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [parameters, setParameters] = useState<Parameter[]>([]);
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [state, setState] = useState("");
  const [modal, setModal] = useState<"create" | "edit" | null>(null);
  const [form, setForm] = useState<ParameterForm>(emptyForm);
  const [editing, setEditing] = useState<Parameter | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Parameter | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<Parameter | null>(null);

  useEffect(() => setSession(getAuthSession()), []);
  async function load() {
    if (!session) return;
    try {
      const response = await authenticatedFetch(apiBase, "/admin/parameters");
      if (!response.ok) throw new Error(`API (${response.status})`);
      const data = await response.json().catch(() => []);
      setParameters(Array.isArray(data) ? data : []);
    } catch {
      setMessage("Impossible de joindre le serveur backend. Vérifiez qu’il est démarré.");
    }
  }
  useEffect(() => { if (session?.user.isPlatformAdmin) void load(); }, [session]);

  if (!session) return null;
  if (!session.user.isPlatformAdmin) return <section className="panel access-denied"><h1>Référentiels</h1><p>Cette page est réservée à l’administrateur de l’application.</p></section>;

  function openCreate() { setEditing(null); setForm(emptyForm); setModal("create"); }
  function openEdit(parameter: Parameter) { setEditing(parameter); setForm({ category: parameter.category, code: parameter.code, label: parameter.label, description: parameter.description ?? "" }); setModal("edit"); }
  function updateForm(field: keyof ParameterForm, value: string) { setForm((current) => ({ ...current, [field]: value })); }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = editing?.id;
    const response = await fetch(`${apiBase}/admin/parameters${id ? `/${id}` : ""}`, { method: id ? "PUT" : "POST", headers: { "content-type": "application/json", authorization: `Bearer ${session!.accessToken}` }, body: JSON.stringify(form) });
    setMessage(response.ok ? (id ? "Référentiel modifié." : "Référentiel ajouté.") : "Impossible d’enregistrer ce référentiel.");
    if (response.ok) { setModal(null); setEditing(null); await load(); }
  }
  async function archive() {
    if (!archiveTarget) return;
    const response = await fetch(`${apiBase}/admin/parameters/${archiveTarget.id}/archive`, { method: "PATCH", headers: { authorization: `Bearer ${session!.accessToken}` } });
    setMessage(response.ok ? "Référentiel archivé." : "Impossible d’archiver ce référentiel.");
    setArchiveTarget(null);
    if (response.ok) await load();
  }
  async function restore() {
    if (!restoreTarget) return;
    const response = await fetch(`${apiBase}/admin/parameters/${restoreTarget.id}/restore`, { method: "PATCH", headers: { authorization: `Bearer ${session!.accessToken}` } });
    setMessage(response.ok ? "Référentiel désarchivé." : "Impossible de désarchiver ce référentiel.");
    setRestoreTarget(null);
    if (response.ok) await load();
  }
  const filtered = parameters.filter((parameter) => `${parameter.category} ${parameter.code} ${parameter.label} ${parameter.description ?? ""}`.toLowerCase().includes(query.toLowerCase()) && (!category || parameter.category === category) && (!state || (state === "active" ? parameter.isActive : !parameter.isActive)));

  return <div className="reference-page">
    <div className="welcome-row"><div><p className="eyebrow">Administration plateforme</p><h1>Référentiels</h1><p className="subheading">Types de rendez-vous, salles, services et paramètres partagés.</p></div></div>
    <section className="panel reference-list-panel">
      <div className="reference-toolbar"><input className="reference-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filtrer les référentiels" aria-label="Filtrer les référentiels" /><SelectMenu className="list-filter" value={category} onChange={setCategory} ariaLabel="Filtrer par catégorie" options={[{ value: "", label: "Toutes les catégories" }, ...Object.entries(categoryLabels).map(([value, label]) => ({ value, label }))]} /><SelectMenu className="list-filter reference-state-filter" value={state} onChange={setState} ariaLabel="Filtrer par état" options={[{ value: "", label: "Tous les états" }, { value: "active", label: "Actifs" }, { value: "archived", label: "Archivés" }]} /><button type="button" className="primary-button reference-add-button" onClick={openCreate}><Plus size={17} /> Ajouter</button></div>
      {message && <p className="form-notice reference-message">{message}</p>}
      <PaginatedTable headers={["Catégorie", "Code", "Libellé", "État", "Actions"]} items={filtered} getKey={(parameter) => parameter.id} emptyLabel="Aucun référentiel ne correspond à ces filtres." renderRow={(parameter) => <tr key={parameter.id}><td>{categoryLabels[parameter.category] ?? parameter.category}</td><th scope="row">{parameter.code}</th><td title={parameter.description ?? undefined}>{parameter.label}</td><td>{parameter.isActive ? "Actif" : "Archivé"}</td><td className="table-actions actions-column"><button type="button" className="table-action icon-action" title="Modifier" aria-label={`Modifier ${parameter.label}`} onClick={() => openEdit(parameter)}><Pencil size={15} /></button>{parameter.isActive ? <button type="button" className="table-action danger icon-action" title="Archiver" aria-label={`Archiver ${parameter.label}`} onClick={() => setArchiveTarget(parameter)}><Archive size={15} /></button> : <button type="button" className="table-action icon-action" title="Désarchiver" aria-label={`Désarchiver ${parameter.label}`} onClick={() => setRestoreTarget(parameter)}><ArchiveRestore size={15} /></button>}</td></tr>} />
    </section>
    {modal && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section className="editor-dialog reference-dialog" role="dialog" aria-modal="true"><header className="editor-heading"><h2>{modal === "edit" ? "Modifier un référentiel" : "Ajouter un référentiel"}</h2><button type="button" className="round-button" aria-label="Fermer" onClick={() => setModal(null)}><X size={19} /></button></header><form className="editor-form" onSubmit={submit}><div className="form-grid"><Field label="Catégorie"><select name="category" value={form.category} onChange={(event) => updateForm("category", event.target.value)}><option value="ROOM_TYPE">Type de salle</option><option value="APPOINTMENT_TYPE">Type de rendez-vous</option><option value="SERVICE_TYPE">Type de service</option><option value="ORGANIZATION_TYPE">Type d’établissement</option></select></Field><Field label="Code"><input name="code" value={form.code} onChange={(event) => updateForm("code", event.target.value)} placeholder="CONSULTATION" required /></Field><Field label="Libellé"><input name="label" value={form.label} onChange={(event) => updateForm("label", event.target.value)} placeholder="Salle de consultation" required /></Field><Field label="Description" wide><input name="description" value={form.description} onChange={(event) => updateForm("description", event.target.value)} /></Field></div><footer className="editor-actions"><button type="button" className="secondary-button" onClick={() => setModal(null)}>Annuler</button><button type="submit" className="primary-button">{modal === "edit" ? "Enregistrer" : "Ajouter"}</button></footer></form></section></div>}
    <ConfirmDialog open={Boolean(archiveTarget)} title="Archiver le référentiel" message={archiveTarget ? `Voulez-vous archiver « ${archiveTarget.label} » ?` : ""} confirmLabel="Archiver" onCancel={() => setArchiveTarget(null)} onConfirm={() => void archive()} />
    <ConfirmDialog open={Boolean(restoreTarget)} title="Désarchiver le référentiel" message={restoreTarget ? `Voulez-vous réactiver « ${restoreTarget.label} » ?` : ""} confirmLabel="Désarchiver" onCancel={() => setRestoreTarget(null)} onConfirm={() => void restore()} />
  </div>;
}

