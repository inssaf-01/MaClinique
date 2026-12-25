"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Archive, ArchiveRestore } from "lucide-react";
import { ConfirmDialog, Field, LoadingPanel, ModuleHeading, SelectMenu, readField } from "../shared/components";
import { useClinic } from "./clinic-provider";
import type { ClinicData } from "./model";
import { addRoom, saveOrganization } from "./rules";
import { useLanguage } from "../i18n";
import { CareTeamSettings } from "./care-team";

export function SettingsView() {
  const clinic = useClinic();
  const { t } = useLanguage();
  const [message, setMessage] = useState<{ text: string; error: boolean }>();
  const [rooms, setRooms] = useState<ClinicData["rooms"]>([]);
  const [countryIds, setCountryIds] = useState<string[]>([]);
  const [newRoom, setNewRoom] = useState({ code: "", name: "", type: "CONSULTATION" });
  const [roomToArchive, setRoomToArchive] = useState<number | null>(null);
  const organizationTypeOptions = [{ value: "CABINET", label: "Cabinet médical" }, { value: "HOSPITAL", label: "Hôpital" }];
  const roomTypeOptions = [{ value: "CONSULTATION", label: "Consultation" }, { value: "LABORATORY", label: "Laboratoire" }, { value: "OPERATION", label: "Opération" }, { value: "EMERGENCY", label: "Urgences" }];
  useEffect(() => {
    if (!clinic) return;
    setRooms(clinic.data.rooms);
    setCountryIds(clinic.data.organization.countryIds ?? []);
  }, [clinic?.data.rooms, clinic?.data.organization.countryIds]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!clinic) return;
    if (countryIds.length === 0) {
      setMessage({ text: t("Sélectionnez au moins un pays pour l’établissement."), error: true });
      return;
    }
    const fields = new FormData(event.currentTarget);
    const failure = clinic.save((data) => {
      let updated = saveOrganization(data, {
      name: readField(fields, "name"), city: readField(fields, "city"), type: readField(fields, "type") as ClinicData["organization"]["type"], countryIds,
      });
      updated = { ...updated, rooms: rooms.map((room) => ({ ...room })) };
      if (newRoom.name.trim()) updated = addRoom(updated, { code: newRoom.code, name: newRoom.name.trim(), type: newRoom.type });
      return updated;
    });
    if (failure) {
      setMessage({ text: t(failure), error: true });
      return;
    }
    try {
      await clinic.flush();
      setNewRoom({ code: "", name: "", type: "CONSULTATION" });
      setMessage({ text: t("Paramètres enregistrés."), error: false });
    } catch {
      setMessage({ text: t("L’enregistrement a échoué. Réessayez."), error: true });
    }
  }

  function toggleRoom(index: number) {
    const room = rooms[index];
    if (!room) return;
    const nextActive = room.isActive === false;
    if (!nextActive) { setRoomToArchive(index); return; }
    setRooms((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, isActive: nextActive } : item));
  }

  function confirmArchiveRoom() {
    if (roomToArchive === null) return;
    setRooms((current) => current.map((item, itemIndex) => itemIndex === roomToArchive ? { ...item, isActive: false } : item));
    setRoomToArchive(null);
  }

  return (
    <>
      <ModuleHeading title="Configuration établissement" description="Identité de l’établissement et gestion de ses salles." />
      <CareTeamSettings />
      {clinic?.error && !clinic.loading ? (
        <section className="panel settings-empty" role="status">
          <h2>{t("Configuration indisponible")}</h2>
          <p>{clinic.error}</p>
          <a className="secondary-button" href="/login">{t("Ouvrir la connexion")}</a>
        </section>
      ) : clinic && !clinic.loading ? (
          <section className="panel settings-panel" aria-label="Profil de l’établissement">
          <form className="settings-form" onSubmit={submit} onChange={() => setMessage(undefined)} autoComplete="off">
            <div className="form-grid">
              <Field label="Nom de l’établissement" wide><input name="name" defaultValue={clinic.data.organization.name} required maxLength={120} /></Field>
              <Field label="Ville"><input name="city" defaultValue={clinic.data.organization.city} required maxLength={80} /></Field>
              <Field label="Type"><SelectMenu name="type" defaultValue={clinic.data.organization.type} ariaLabel="Type" options={organizationTypeOptions} /></Field>
              <fieldset className="settings-countries"><legend>{t("Pays d’activité")}</legend><p className="form-note">{t("Sélectionnez au moins un pays pour l’établissement.")}</p><div className="settings-country-list">{clinic.data.countries.map((country) => <label className="settings-country-option" key={country.id}><input type="checkbox" checked={countryIds.includes(country.id)} onChange={(event) => setCountryIds((current) => event.target.checked ? [...new Set([...current, country.id])] : current.filter((id) => id !== country.id))} /><span>{country.name} <small>({country.code})</small></span></label>)}</div></fieldset>
            </div>
            <p className="form-note">{t("Les informations sont enregistrées dans l’établissement courant.")}</p>
            <fieldset className="settings-rooms"><legend>Salles de l’établissement</legend>{rooms.map((room, index) => <div className={`settings-room-row${room.isActive === false ? " room-archived" : ""}`} key={room.id}><input value={room.code ?? ""} readOnly aria-label="Code de la salle" /><input value={room.name} onChange={(event) => setRooms((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))} aria-label="Nom de la salle" /><SelectMenu value={room.type} onChange={(value) => setRooms((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, type: value } : item))} ariaLabel="Type de la salle" options={roomTypeOptions} /><button type="button" className="table-action icon-action" title={room.isActive === false ? "Restaurer la salle" : "Archiver la salle"} aria-label={room.isActive === false ? "Restaurer la salle" : "Archiver la salle"} onClick={() => toggleRoom(index)}>{room.isActive === false ? <ArchiveRestore size={16} /> : <Archive size={16} />}</button></div>)}<div className="settings-room-new"><input value={newRoom.code} onChange={(event) => setNewRoom((current) => ({ ...current, code: event.target.value }))} placeholder="Code (facultatif)" aria-label="Code de la nouvelle salle" /><input value={newRoom.name} onChange={(event) => setNewRoom((current) => ({ ...current, name: event.target.value }))} placeholder="Nom d’une nouvelle salle" aria-label="Nom de la nouvelle salle" /><SelectMenu value={newRoom.type} onChange={(value) => setNewRoom((current) => ({ ...current, type: value }))} ariaLabel="Type de la nouvelle salle" options={roomTypeOptions} /><span /></div></fieldset>
            {message && <p className={message.error ? "form-error" : "form-notice"} role={message.error ? "alert" : "status"}>{message.text}</p>}
            <button type="submit" className="primary-button">{t("Enregistrer")}</button>
          </form>
        </section>
      ) : <LoadingPanel />}
      <ConfirmDialog open={roomToArchive !== null} title="Archiver la salle" message={roomToArchive === null ? "" : `Voulez-vous archiver la salle « ${rooms[roomToArchive]?.name ?? ""} » ?`} confirmLabel="Archiver" onConfirm={confirmArchiveRoom} onCancel={() => setRoomToArchive(null)} />
    </>
  );
}
