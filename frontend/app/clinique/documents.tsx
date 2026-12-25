"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { EditorDialog, EditorForm, EditorUnavailable, Field, LoadingPanel, ModuleHeading, PaginatedTable, SearchField, SelectMenu, readField } from "../shared/components";
import { useClinic } from "./clinic-provider";
import { documentTypes, formatRecordedDate, matchesSearch, patientName, type ClinicData, type DocumentReference } from "./model";
import { addDocument, updateDocument } from "./rules";
import { useLanguage } from "../i18n";
import { authenticatedFetch } from "../auth-client";
import { fetchDocuments } from "./api-client";

const href = "/documents";

export function DocumentsView({ editor, editId, consultationId }: { editor?: string; editId?: string; consultationId?: string }) {
  const clinic = useClinic();
  const { t, language } = useLanguage();
  const [query, setQuery] = useState("");
  const [remoteDocuments, setRemoteDocuments] = useState<ClinicData["documents"] | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState(false);
  const data = clinic?.data;
  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    setListLoading(true); setListError(false);
    void fetchDocuments({ page: String(page), limit: "25", ...{ type: undefined } })
      .then((result) => { if (!cancelled) { setRemoteDocuments(result.items); setTotal(result.total); if (page > result.totalPages && result.totalPages > 0) setPage(result.totalPages); } })
      .catch(() => { if (!cancelled) { setRemoteDocuments(null); setListError(true); } })
      .finally(() => { if (!cancelled) setListLoading(false); });
    return () => { cancelled = true; };
  }, [data?.organization.id, page]);
  const documents = (remoteDocuments ?? data?.documents ?? []).map((document) => {
    const consultation = document.consultationId ? data?.consultations.find((entry) => entry.id === document.consultationId) : undefined;
    return { document, patient: patientName(data?.patients ?? [], document.patientId ?? consultation?.patientId ?? "") };
  }) ?? [];
  const typeLabel = (code: string) => { const option = data?.documentTypes.find((item) => item.code === code); return language === "en" && option?.labelEn ? option.labelEn : option?.label ?? documentTypes[code as keyof typeof documentTypes] ?? code; };
  const results = documents.filter(({ document, patient }) => matchesSearch(query, document.title, typeLabel(document.type), patient)).reverse();
  const selected = documents.find(({ document }) => document.id === editor);
  const editing = documents.find(({ document }) => document.id === editId);

  return (
    <>
      <ModuleHeading title="Documents" description="Registre des références associées aux consultations." action={{ href: `${href}?nouveau=1`, label: "Référencer un document" }} />
      {data ? (
        <section className="panel module-panel" aria-label="Registre des documents">
          <div className="module-toolbar"><SearchField label="Rechercher un document" value={query} onChange={(value) => { setQuery(value); setPage(1); }} /></div>
          {listLoading && <LoadingPanel />}
          {listError && <p role="alert" className="form-error">{t("Impossible de charger les documents.")}</p>}
          {!listLoading && !listError && <PaginatedTable pageSize={25} pagination={{ page, total, onPageChange: setPage }} headers={["Titre", "Type", "Patient", "Ajouté le"]} items={results} getKey={({ document }) => document.id} emptyLabel="Aucun document ne correspond à la recherche." renderRow={({ document, patient }) => <tr key={document.id}><th scope="row"><Link className="record-link" href={`${href}?fiche=${document.id}`} scroll={false}>{document.title}</Link></th><td>{typeLabel(document.type)}</td><td>{patient}</td><td className="nowrap">{formatRecordedDate(document.createdAt)}</td></tr>} />}
        </section>
      ) : <LoadingPanel />}

      {data && editor === "nouveau" && <DocumentEditor key={consultationId ?? "nouveau"} data={data} consultationId={consultationId} />}
      {data && editing && <DocumentEditor key={`edit-${editing.document.id}`} data={data} document={editing.document} />}
      {data && editor && editor !== "nouveau" && (selected ? (
        <EditorDialog key={selected.document.id} title={selected.document.title} closeHref={href}>
          <EditorForm closeHref={href}>
            <div className="document-view-layout">
              <aside className="document-info-panel">
                <div className="document-info-eyebrow">{t("Informations du document")}</div>
                <div className={`document-confidentiality ${selected.document.isPrivate === false ? "is-public" : "is-private"}`}>
                  <span className="document-status-dot" aria-hidden="true" />
                  <div><strong>{selected.document.isPrivate === false ? t("Document partagé") : t("Document confidentiel")}</strong><small>{selected.document.isPrivate === false ? t("Visible par les médecins de l’établissement") : t("Accès limité au médecin propriétaire et à l’administrateur")}</small></div>
                </div>
                <dl className="record-details">
                  <div><dt>{t("Type")}</dt><dd>{typeLabel(selected.document.type)}</dd></div>
                  <div><dt>{t("Patient")}</dt><dd>{selected.patient}</dd></div>
                  <div><dt>{t("Médecin")}</dt><dd>{data.doctors.find((doctor) => doctor.id === selected.document.doctorId)?.name ?? "—"}</dd></div>
                  <div><dt>{t("Fichier")}</dt><dd>{selected.document.mimeType ? `${selected.document.mimeType} · ${Math.round((selected.document.sizeBytes ?? 0) / 1024)} Ko` : "Aucun fichier associé"}</dd></div>
                  <div><dt>{t("Ajouté le")}</dt><dd>{formatRecordedDate(selected.document.createdAt)}</dd></div>
                </dl>
                <div className="document-detail-actions"><Link className="secondary-button" href={`${href}?fiche=${selected.document.id}&modifier=${selected.document.id}`} scroll={false}>{t("Modifier / remplacer le fichier")}</Link>{selected.document.consultationId && <Link className="record-link" href={`/consultations?fiche=${selected.document.consultationId}`}>Ouvrir la consultation</Link>}</div>
              </aside>
              <section className="document-preview-panel" aria-label="Aperçu du document">
                {selected.document.mimeType ? <DocumentPreview documentId={selected.document.id} mimeType={selected.document.mimeType} /> : <p className="form-note">Aucun fichier associé</p>}
              </section>
            </div>
          </EditorForm>
        </EditorDialog>
      ) : <EditorUnavailable closeHref={href} />)}
    </>
  );
}

export function DocumentEditor({ data, document, consultationId, patientId, closeHref = href }: { data: ClinicData; document?: DocumentReference; consultationId?: string; patientId?: string; closeHref?: string }) {
  const selected = document?.consultationId ?? (data.consultations.some((entry) => entry.id === consultationId) ? consultationId : "");
  const { language, t } = useLanguage();
  const [documentId] = useState(() => document?.id ?? crypto.randomUUID());
  const clinic = useClinic();
  const submission = useRef<{ payload: string; key: string } | null>(null);
  const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
  return (
    <EditorDialog title={document ? "Modifier le document médical" : "Ajouter un document médical"} closeHref={closeHref}>
      {data.patients.length && data.doctors.length ? (
        <EditorForm closeHref={document ? closeHref : closeHref} onSubmitAsync={async fields => {
          const file = fields.get("file");
          if (file instanceof File && file.size > 50 * 1024 * 1024) throw new Error(t("Le fichier doit faire moins de 50 Mo."));
          const contentBase64 = file instanceof File && file.size ? await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(",")[1]);
            reader.onerror = () => reject(new Error(t("Impossible de lire le fichier.")));
            reader.readAsDataURL(file);
          }) : undefined;
          const payload = JSON.stringify({ document: {
            id: documentId, title: readField(fields, "title"), type: readField(fields, "type"),
            consultationId: readField(fields, "consultationId") || undefined,
            patientId: document?.patientId ?? readField(fields, "patientId"),
            doctorId: document?.doctorId ?? readField(fields, "doctorId"),
            isPrivate: fields.get("visibility") !== "PUBLIC",
          }, contentBase64, mimeType: file instanceof File ? file.type : undefined });
          if (submission.current?.payload !== payload) submission.current = { payload, key: crypto.randomUUID() };
          const response = await authenticatedFetch(apiBase, "/clinic/documents", { method: "POST", headers: { "content-type": "application/json", "Idempotency-Key": submission.current.key }, body: payload });
          if (!response.ok) {
            const result = await response.json().catch(() => null);
            throw new Error(result?.message ?? t("L’enregistrement a échoué. Réessayez."));
          }
          await clinic?.reload();
        }}>
          <div className="form-grid">
            <Field label="Titre" wide><input name="title" defaultValue={document?.title ?? ""} maxLength={160} required /></Field>
            <Field label={t("Fichier médical")} wide><input name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp,image/tiff,text/plain" required={!document} /><small className="form-note">{document ? `${t("Fichier actuel")}: ${document.mimeType ? `${document.mimeType} · ${Math.round((document.sizeBytes ?? 0) / 1024)} Ko` : t("fichier enregistré")}. ${t("Laissez vide pour conserver le fichier actuel, ou choisissez un nouveau fichier.")}` : t("PDF, scanner ou image — 50 Mo maximum.")}</small></Field>
            {!document && <><Field label="Patient">{patientId ? <><input value={patientName(data.patients, patientId)} readOnly /><input type="hidden" name="patientId" value={patientId} /></> : <SelectMenu name="patientId" required ariaLabel="Patient" placeholder="Sélectionner un patient" options={data.patients.map((patient) => ({ value: patient.id, label: `${patient.firstName} ${patient.lastName}`, translateLabel: false }))} />}</Field>
            <Field label="Médecin"><SelectMenu name="doctorId" required ariaLabel="Médecin" placeholder="Sélectionner un médecin" options={data.doctors.map((doctor) => ({ value: doctor.id, label: doctor.name, translateLabel: false }))} /></Field></>}
            <Field label="Type">
              <SelectMenu name="type" required ariaLabel="Type de document" defaultValue={document?.type} placeholder="Sélectionner un type" options={data.documentTypes.map((option) => ({ value: option.code, label: language === "en" && option.labelEn ? option.labelEn : option.label, translateLabel: false }))} />
            </Field>
            <Field label="Consultation (facultatif)" wide>
              <SelectMenu name="consultationId" defaultValue={selected ?? ""} ariaLabel={t("Consultation (facultatif)")} placeholder={t("Aucune consultation liée")} options={data.consultations.map((entry) => ({ value: entry.id, label: `${patientName(data.patients, entry.patientId)} · ${formatRecordedDate(entry.createdAt)} · ${entry.validatedAt ? t("Validée") : t("Brouillon")}` }))} />
            </Field>
            <Field label={t("Visibilité")} wide><SelectMenu name="visibility" defaultValue={document ? (document.isPrivate === false ? "PUBLIC" : "PRIVATE") : "PRIVATE"} required ariaLabel={t("Visibilité")} options={[{ value: "PRIVATE", label: t("Privé — médecin propriétaire et administrateur") }, { value: "PUBLIC", label: t("Public — médecins de l’établissement") }]} /></Field>
          </div>
        </EditorForm>
      ) : (
        <EditorForm closeHref={href}><p className="form-note">Aucun patient ou médecin disponible dans votre périmètre.</p></EditorForm>
      )}
    </EditorDialog>
  );
}

export function DocumentPreview({ documentId, mimeType }: { documentId: string; mimeType?: string }) {
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const { t } = useLanguage();
  const previewRef = useRef<HTMLDivElement>(null);
  const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
  useEffect(() => {
    let objectUrl: string | undefined;
    const controller = new AbortController();
    void authenticatedFetch(apiBase, `/clinic/documents/${documentId}/file`, { signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error("preview"); const blob = await response.blob(); objectUrl = URL.createObjectURL(blob); setUrl(objectUrl); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [apiBase, documentId]);
  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(document.fullscreenElement === previewRef.current);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);
  if (error) return <p className="form-error">{t("Impossible de charger le fichier sécurisé.")}</p>;
  if (!url) return <p className="form-note">{t("Chargement sécurisé du fichier…")}</p>;
  return <div className="document-preview-content" ref={previewRef}>
    <button type="button" className="document-fullscreen-button" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void previewRef.current?.requestFullscreen?.(); }} aria-label={isFullscreen ? t("Quitter le plein écran") : t("Plein écran")}>{isFullscreen ? "⤢" : "⛶"} <span>{isFullscreen ? t("Quitter le plein écran") : t("Plein écran")}</span></button>
    {mimeType?.startsWith("image/") ? <img className="document-preview-image" src={url} alt="Aperçu du document médical" /> : <iframe className="document-preview-frame" src={url} title="Aperçu du document médical" />}
  </div>;
}
