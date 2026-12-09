"use client";

import Link from "next/link";
import { useState } from "react";
import {
  CurrentDoctorField, EditorDialog, EditorForm, EditorUnavailable, EmptyState, Field, LoadingPanel, ModuleHeading,
  PatientField, ScheduleFields, SearchField, StatusPill, readField, readSchedule,
} from "../shared/components";
import { useClinic } from "./clinic-provider";
import { bySchedule, clinicDay, formatDay, matchesSearch, operationStatuses, patientName, recordName, type ClinicData, type Operation, type OperationStatus } from "./model";
import { canEditOperationSlot, operationStatusChoices, saveOperation } from "./rules";

const href = "/operations";

export function OperationsView({ editor }: { editor?: string }) {
  const clinic = useClinic();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const data = clinic?.data;
  const results = data?.operations
    .filter((entry) => (!status || entry.status === status) && matchesSearch(query, entry.title, patientName(data.patients, entry.patientId), recordName(data.rooms, entry.roomId)))
    .sort(bySchedule) ?? [];
  const selected = data?.operations.find((entry) => entry.id === editor);

  return (
    <>
      <ModuleHeading title="Opérations" description="Planning des interventions, des blocs et des équipes." action={{ href: `${href}?nouveau=1`, label: "Planifier une opération" }} />
      {data ? (
        <section className="panel module-panel" aria-label="Planning opératoire">
          <div className="module-toolbar">
            <SearchField label="Rechercher une intervention" value={query} onChange={setQuery} />
            <select aria-label="Filtrer les opérations" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Tous les statuts</option>
              {Object.entries(operationStatuses).map(([value, entry]) => <option key={value} value={value}>{entry.label}</option>)}
            </select>
          </div>
          {results.length ? (
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Liste des opérations">
              <table className="module-table">
                <thead><tr><th scope="col">Intervention</th><th scope="col">Date et horaire</th><th scope="col">Bloc et responsable</th><th scope="col">Statut</th></tr></thead>
                <tbody>
                  {results.map((entry) => (
                    <tr key={entry.id}>
                      <th scope="row" className="cell-lines"><Link className="record-link" href={`${href}?fiche=${entry.id}`} scroll={false}>{entry.title}</Link><small>{patientName(data.patients, entry.patientId)}</small></th>
                      <td className="cell-lines nowrap"><span>{formatDay(entry.date)}</span><small>{entry.startTime} – {entry.endTime}</small></td>
                      <td className="cell-lines"><span>{recordName(data.rooms, entry.roomId)}</span><small>{recordName(data.doctors, entry.responsibleDoctorId)}</small></td>
                      <td><StatusPill {...operationStatuses[entry.status]} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState>Aucune intervention ne correspond à ces critères.</EmptyState>}
        </section>
      ) : <LoadingPanel />}

      {data && editor && (editor === "nouveau" || selected
        ? <OperationEditor key={editor} data={data} operation={selected} />
        : <EditorUnavailable closeHref={href} />)}
    </>
  );
}

function OperationEditor({ data, operation }: { data: ClinicData; operation?: Operation }) {
  const slot = operation ?? { date: clinicDay(), startTime: "09:00", endTime: "10:00", roomId: "" };
  const choices = operation ? operationStatusChoices(operation.status) : [];
  const readOnly = Boolean(operation && choices.length === 1);
  const slotLocked = Boolean(operation && !canEditOperationSlot(operation.status));
  const [status, setStatus] = useState<OperationStatus>(operation?.status ?? "PLANNED");
  const staff = [...data.doctors, ...data.nurses];

  return (
    <EditorDialog title={operation?.title ?? "Planifier une opération"} closeHref={href}>
      <EditorForm closeHref={href} onSave={readOnly ? undefined : (current, fields) => saveOperation(current, operation?.id, {
        ...readSchedule(fields), title: readField(fields, "title"), patientId: readField(fields, "patientId"),
        responsibleDoctorId: readField(fields, "responsibleDoctorId"), departmentId: readField(fields, "departmentId"),
        teamIds: fields.getAll("teamIds").filter((value): value is string => typeof value === "string"),
        report: readField(fields, "report"),
      }, status)}>
        <fieldset className="form-grid" disabled={slotLocked}>
          <Field label="Intervention" wide><input name="title" defaultValue={operation?.title} maxLength={160} required /></Field>
          <PatientField patients={data.patients} value={operation?.patientId} />
          <CurrentDoctorField doctors={data.doctors} value={operation?.responsibleDoctorId} name="responsibleDoctorId" label="Médecin connecté" />
          <Field label="Service" wide>
            <select name="departmentId" defaultValue={operation?.departmentId ?? ""} required>
              <option value="" disabled>Sélectionner un service</option>
              {data.departments.map((department) => <option value={department.id} key={department.id}>{department.name}</option>)}
            </select>
          </Field>
          <ScheduleFields slot={slot} rooms={data.rooms.filter((room) => room.type === "OPERATION" || room.isOperatingRoom)} requiredRoom />
          <fieldset className="checkbox-group field-wide">
            <legend>Équipe complémentaire</legend>
            {staff.map((person) => (
              <label key={person.id}><input type="checkbox" name="teamIds" value={person.id} defaultChecked={operation?.teamIds.includes(person.id)} />{person.name}</label>
            ))}
          </fieldset>
        </fieldset>

        {operation && (readOnly ? <StatusPill {...operationStatuses[operation.status]} /> : (
          <Field label="Statut">
            <select name="status" value={status} onChange={(event) => setStatus(event.target.value as OperationStatus)}>
              {choices.map((choice) => <option key={choice} value={choice}>{operationStatuses[choice].label}</option>)}
            </select>
          </Field>
        ))}

        {operation && <Field label="Compte rendu"><textarea name="report" rows={3} defaultValue={operation.report} maxLength={8000} readOnly={readOnly} required={status === "COMPLETED"} /></Field>}
      </EditorForm>
    </EditorDialog>
  );
}
