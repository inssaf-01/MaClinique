"use client";

import { useEffect, useState } from "react";
import { getAuthSession, type AuthSession } from "../auth-client";
import { Field } from "../shared/components";

const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");

export default function ReferentialsPage() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [parameters, setParameters] = useState<any[]>([]);
  const [message, setMessage] = useState("");
  useEffect(() => setSession(getAuthSession()), []);
  useEffect(() => { if (!session?.user.isPlatformAdmin) return; fetch(`${apiBase}/admin/parameters`, { headers: { authorization: `Bearer ${session.accessToken}` } }).then((response) => response.json()).then((data) => setParameters(Array.isArray(data) ? data : [])); }, [session]);
  if (!session) return null;
  if (!session.user.isPlatformAdmin) return <section className="panel access-denied"><h1>Référentiels</h1><p>Cette page est réservée à l’administrateur de l’application.</p></section>;
  async function create(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget).entries()); const response = await fetch(`${apiBase}/admin/parameters`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${session!.accessToken}` }, body: JSON.stringify(data) }); setMessage(response.ok ? "Référentiel ajouté." : "Impossible d’ajouter ce référentiel."); if (response.ok) { event.currentTarget.reset(); const rows = await fetch(`${apiBase}/admin/parameters`, { headers: { authorization: `Bearer ${session!.accessToken}` } }).then((res) => res.json()); setParameters(rows); } }
  return <div className="reference-page"><div className="welcome-row"><div><p className="eyebrow">Administration plateforme</p><h1>Référentiels</h1><p className="subheading">Types de rendez-vous, salles, services et paramètres partagés.</p></div></div><section className="panel reference-create"><h2>Ajouter un référentiel</h2><form className="form-grid" onSubmit={create}><Field label="Catégorie"><select name="category" defaultValue="ROOM_TYPE"><option value="ROOM_TYPE">Type de salle</option><option value="APPOINTMENT_TYPE">Type de rendez-vous</option><option value="SERVICE_TYPE">Type de service</option><option value="ORGANIZATION_TYPE">Type d’établissement</option></select></Field><Field label="Code"><input name="code" placeholder="CONSULTATION" required /></Field><Field label="Libellé"><input name="label" placeholder="Salle de consultation" required /></Field><Field label="Description"><input name="description" /></Field><button className="primary-button">Ajouter</button></form>{message && <p className="form-notice">{message}</p>}</section><section className="panel list-panel"><div className="table-wrap"><table className="module-table"><thead><tr><th>Catégorie</th><th>Code</th><th>Libellé</th><th>État</th></tr></thead><tbody>{parameters.map((parameter) => <tr key={parameter.id}><td>{parameter.category}</td><td>{parameter.code}</td><th>{parameter.label}</th><td>{parameter.isActive ? "Actif" : "Archivé"}</td></tr>)}</tbody></table></div>{!parameters.length && <p className="empty-state">Aucun référentiel.</p>}</section></div>;
}
