"use client";

import Link from "next/link";
import { useState } from "react";
import { Archive, Pencil } from "lucide-react";
import { EditorDialog, EditorForm, EditorUnavailable, Field, LoadingPanel, ModuleHeading, PaginatedTable, SearchField, SelectMenu, readField } from "../shared/components";
import { useClinic } from "./clinic-provider";
import { formatQuantity, formatRecordedDate, inventoryTypes, matchesSearch, stockBalance, type ClinicData, type InventoryItem } from "./model";
import { addInventoryItem, addStockMovement } from "./rules";
import { useLanguage } from "../i18n";

const href = "/stocks";

export function StocksView({ editor }: { editor?: string }) {
  const clinic = useClinic();
  const { t } = useLanguage();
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
          <PaginatedTable headers={["Matériel", "Type", "Quantité disponible", "Unité", "Actions"]} items={results} getKey={(item) => item.id} emptyLabel="Aucun matériel ne correspond à la recherche." renderRow={(item) => <tr key={item.id}><th scope="row"><Link className="record-link" href={`${href}?fiche=${item.id}`} scroll={false}>{item.name}</Link></th><td>{t(inventoryTypes[item.type])}</td><td>{formatQuantity(stockBalance(data.stockMovements, item.id))}</td><td>{item.unit}</td><td className="table-actions actions-column"><Link className="table-action icon-action" href={`${href}?fiche=${item.id}`} scroll={false} title={t("Modifier le stock")} aria-label={`${t("Modifier le stock")} ${item.name}`}><Pencil size={15} /></Link><button type="button" className="table-action icon-action" title={t("Archiver")} aria-label={`${t("Archiver")} ${item.name}`} onClick={() => setMessage(t("L’archivage du matériel sera disponible avec le statut d’archivage."))}><Archive size={15} /></button></td></tr>} />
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
            <SelectMenu name="type" required ariaLabel="Type de matériel" placeholder="Sélectionner un type" options={Object.entries(inventoryTypes).map(([value, label]) => ({ value, label }))} />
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
  const { t } = useLanguage();
  const movements = data.stockMovements.filter((entry) => entry.itemId === item.id).reverse();
  return (
    <EditorDialog title={item.name} closeHref={href}>
      <EditorForm closeHref={href} saveLabel="Enregistrer le mouvement" onSave={(current, fields) => addStockMovement(current, item.id, readField(fields, "direction"), readField(fields, "quantity"), readField(fields, "reason"))}>
        <p className="form-note">Stock disponible <strong>{formatQuantity(stockBalance(data.stockMovements, item.id))} · {item.unit}</strong></p>
        <div className="form-grid">
          <Field label="Mouvement"><SelectMenu name="direction" defaultValue="in" ariaLabel="Mouvement" options={[{ value: "in", label: "Entrée" }, { value: "out", label: "Sortie" }]} /></Field>
          <Field label="Quantité"><input name="quantity" inputMode="decimal" maxLength={13} required /></Field>
          <Field label="Motif" wide><input name="reason" maxLength={160} required /></Field>
        </div>
        <div className="movement-history">
          <h3>{t("Historique des mouvements")}</h3>
          {movements.length ? (
            <ul>
              {movements.map((movement) => (
                <li key={movement.id}>
                  <span>{movement.reason}<small>{formatRecordedDate(movement.createdAt)}</small></span>
                  <b>{movement.deltaInThousandths > 0 ? "+" : ""}{formatQuantity(movement.deltaInThousandths)}</b>
                </li>
              ))}
            </ul>
          ) : <p className="form-note">{t("Aucun mouvement enregistré.")}</p>}
        </div>
      </EditorForm>
    </EditorDialog>
  );
}
