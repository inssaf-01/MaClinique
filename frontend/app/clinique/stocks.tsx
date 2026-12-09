"use client";

import Link from "next/link";
import { useState } from "react";
import { Archive, Pencil } from "lucide-react";
import { EditorDialog, EditorForm, EditorUnavailable, EmptyState, Field, LoadingPanel, ModuleHeading, SearchField, readField } from "../shared/components";
import { useClinic } from "./clinic-provider";
import { formatQuantity, formatRecordedDate, inventoryTypes, matchesSearch, stockBalance, type ClinicData, type InventoryItem } from "./model";
import { addInventoryItem, addStockMovement } from "./rules";

const href = "/stocks";

export function StocksView({ editor }: { editor?: string }) {
  const clinic = useClinic();
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<string>();
  const data = clinic?.data;
  const results = data?.inventory.filter((item) => matchesSearch(query, item.name, inventoryTypes[item.type])) ?? [];
  const selected = data?.inventory.find((item) => item.id === editor);

  return (
    <>
      <ModuleHeading title="Stocks et matériel" description="Disponibilités et historique des mouvements de matériel." action={{ href: `${href}?nouveau=1`, label: "Ajouter du matériel" }} />
      {data ? (
        <section className="panel module-panel" aria-label="Inventaire du matériel">
          <div className="module-toolbar"><SearchField label="Rechercher du matériel" value={query} onChange={setQuery} /></div>
          {message && <p className="form-notice" role="status">{message}</p>}
          {results.length ? (
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Liste du matériel">
              <table className="module-table">
                <thead><tr><th scope="col">Matériel</th><th scope="col">Type</th><th scope="col">Quantité disponible</th><th scope="col">Unité</th><th scope="col" className="actions-column">Actions</th></tr></thead>
                <tbody>
                  {results.map((item) => (
                    <tr key={item.id}>
                      <th scope="row"><Link className="record-link" href={`${href}?fiche=${item.id}`} scroll={false}>{item.name}</Link></th>
                      <td>{inventoryTypes[item.type]}</td><td>{formatQuantity(stockBalance(data.stockMovements, item.id))}</td><td>{item.unit}</td><td className="table-actions actions-column"><Link className="table-action icon-action" href={`${href}?fiche=${item.id}`} scroll={false} title="Modifier le stock" aria-label={`Modifier le stock de ${item.name}`}><Pencil size={15} /></Link><button type="button" className="table-action icon-action" title="Archiver" aria-label={`Archiver ${item.name}`} onClick={() => setMessage("L’archivage du matériel sera disponible avec le statut d’archivage.")}><Archive size={15} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState>Aucun matériel ne correspond à la recherche.</EmptyState>}
        </section>
      ) : <LoadingPanel />}

      {data && editor && (editor === "nouveau" ? <InventoryEditor /> : selected
        ? <MovementEditor key={selected.id} data={data} item={selected} />
        : <EditorUnavailable closeHref={href} />)}
    </>
  );
}

function InventoryEditor() {
  return (
    <EditorDialog title="Ajouter du matériel" closeHref={href}>
      <EditorForm closeHref={href} onSave={(data, fields) => addInventoryItem(data, {
        name: readField(fields, "name"), unit: readField(fields, "unit"), quantity: readField(fields, "quantity"), type: readField(fields, "type") as InventoryItem["type"],
      })}>
        <div className="form-grid">
          <Field label="Nom du matériel" wide><input name="name" required maxLength={120} /></Field>
          <div className="form-grid form-grid-three field-wide">
          <Field label="Type">
            <select name="type" defaultValue="" required>
              <option value="" disabled>Sélectionner un type</option>
              {Object.entries(inventoryTypes).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select>
          </Field>
          <Field label="Unité"><input name="unit" required maxLength={40} placeholder="Ex. boîte" /></Field>
          <Field label="Quantité initiale"><input name="quantity" type="number" min="0" step="0.001" required placeholder="Ex. 10" /></Field>
          </div>
        </div>
      </EditorForm>
    </EditorDialog>
  );
}

function MovementEditor({ data, item }: { data: ClinicData; item: InventoryItem }) {
  const movements = data.stockMovements.filter((entry) => entry.itemId === item.id).reverse();
  return (
    <EditorDialog title={item.name} closeHref={href}>
      <EditorForm closeHref={href} saveLabel="Enregistrer le mouvement" onSave={(current, fields) => addStockMovement(current, item.id, readField(fields, "direction"), readField(fields, "quantity"), readField(fields, "reason"))}>
        <p className="form-note">Stock disponible <strong>{formatQuantity(stockBalance(data.stockMovements, item.id))} · {item.unit}</strong></p>
        <div className="form-grid">
          <Field label="Mouvement"><select name="direction"><option value="in">Entrée</option><option value="out">Sortie</option></select></Field>
          <Field label="Quantité"><input name="quantity" inputMode="decimal" maxLength={13} required /></Field>
          <Field label="Motif" wide><input name="reason" maxLength={160} required /></Field>
        </div>
        <div className="movement-history">
          <h3>Historique des mouvements</h3>
          {movements.length ? (
            <ul>
              {movements.map((movement) => (
                <li key={movement.id}>
                  <span>{movement.reason}<small>{formatRecordedDate(movement.createdAt)}</small></span>
                  <b>{movement.deltaInThousandths > 0 ? "+" : ""}{formatQuantity(movement.deltaInThousandths)}</b>
                </li>
              ))}
            </ul>
          ) : <p className="form-note">Aucun mouvement enregistré.</p>}
        </div>
      </EditorForm>
    </EditorDialog>
  );
}
