"use client";

import { Archive, ArchiveRestore, Building2, Eye, EyeOff, Globe2, KeyRound, Link2, Pencil, ShieldCheck, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { authenticatedFetch, getAuthSession, type AuthSession } from "../auth-client";
import { Field, PaginatedTable, SelectMenu } from "../shared/components";
import { useLanguage } from "../i18n";

const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
const organizationId = process.env.NEXT_PUBLIC_ORGANIZATION_ID ?? "";
const organizationRoleOptions = [
  { value: "ADMIN", label: "Administrateur de l’établissement" },
  { value: "DOCTOR", label: "Médecin" },
  { value: "NURSE", label: "Infirmier" },
  { value: "SECRETARY", label: "Secrétaire" },
  { value: "PATIENT", label: "Patient" },
];
const platformRoleOption = { value: "PLATFORM_ADMIN", label: "Administrateur de l’application" };
const accountRoleOptions = [platformRoleOption, ...organizationRoleOptions];
const stateOptions = [{ value: "", label: "Tous les états" }, { value: "active", label: "Actif" }, { value: "archived", label: "Archivé" }];
const organizationTypeOptions = [{ value: "CABINET", label: "Cabinet" }, { value: "HOSPITAL", label: "Hôpital" }];
const roomTypeOptions = [
  { value: "CONSULTATION", label: "Consultation" }, { value: "LABORATORY", label: "Laboratoire" },
  { value: "OPERATING", label: "Bloc opératoire" }, { value: "EMERGENCY", label: "Urgences" },
];
const serviceOptions = [{ value: "", label: "Sélectionner un service" },
  ...["Médecine générale", "Cardiologie", "Pédiatrie", "Chirurgie", "Urgences", "Radiologie", "Anesthésie-réanimation", "Soins infirmiers"].map((value) => ({ value, label: value })),
];
type Section = "users" | "permissions" | "organizations" | "countries";
type Modal = "user" | "organization" | "organizationCountries" | "affiliation" | "archiveMembership" | "permission" | "country" | "state" | null;
type UserRow = { id: string; name: string; email: string; role: string; organizationId: string | null; organizationName: string; professionalId: string | null; specialty: string | null; active: boolean };
type PatientLink = { id: string; firstName: string; lastName: string; cin: string | null; passportCode: string | null; linked: boolean; isArchived: boolean };
type UserAccount = { id: string; name: string; email: string; memberships: UserRow[] };
type Country = { id: string; code: string; name: string; isActive: boolean };
type CountryRow = Country & { _count: { organizations: number } };
type Room = { id?: string; code: string; name: string; type: string };
type StateTarget = { collection: "organizations" | "countries"; id: string; name: string; isActive: boolean };
type OrganizationRow = {
  id: string;
  name: string;
  type: "CABINET" | "HOSPITAL";
  isActive: boolean;
  countries: { countryId: string; country: Country }[];
  rooms: Room[];
  _count: { members: number; rooms: number; patientLinks: number };
};

function membershipQuery(user: UserRow) {
  return user.organizationId ? `?${new URLSearchParams({ organizationId: user.organizationId, role: user.role })}` : "";
}

function groupUsers(rows: UserRow[]): UserAccount[] {
  const accounts = new Map<string, UserAccount>();
  for (const row of rows) {
    let account = accounts.get(row.id);
    if (!account) {
      account = { id: row.id, name: row.name, email: row.email, memberships: [] };
      accounts.set(row.id, account);
    }
    account.memberships.push(row);
  }
  return [...accounts.values()];
}

export default function AdminPage() {
  const { t } = useLanguage();
  const [session, setSession] = useState<AuthSession | null>(null);
  const [section, setSection] = useState<Section>("users");
  const [modal, setModal] = useState<Modal>(null);
  const [message, setMessage] = useState<string>();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [organizations, setOrganizations] = useState<OrganizationRow[]>([]);
  const [countries, setCountries] = useState<CountryRow[] | null>(null);
  const [countryLoadError, setCountryLoadError] = useState(false);
  const [permissions, setPermissions] = useState<any[]>([]);
  const [rolePermissions, setRolePermissions] = useState<Record<string, string[]>>({});
  const [role, setRole] = useState("DOCTOR");
  const [userRoles, setUserRoles] = useState<string[]>(["DOCTOR"]);
  const [generatedPassword, setGeneratedPassword] = useState("");
  const [showGeneratedPassword, setShowGeneratedPassword] = useState(false);
  const [filter, setFilter] = useState("");
  const [filterRole, setFilterRole] = useState("");
  const [filterOrganization, setFilterOrganization] = useState("");
  const [filterState, setFilterState] = useState("");
  const [filterOrgType, setFilterOrgType] = useState("");
  const [filterOrgState, setFilterOrgState] = useState("");
  const [filterOrgCountry, setFilterOrgCountry] = useState("");
  const [countrySearch, setCountrySearch] = useState("");
  const [editedUser, setEditedUser] = useState<UserRow | null>(null);
  const [newUserOrganization, setNewUserOrganization] = useState("");
  const [patientId, setPatientId] = useState("");
  const [patientLinks, setPatientLinks] = useState<PatientLink[] | null>(null);
  const [patientLinksError, setPatientLinksError] = useState(false);
  const [editedOrganization, setEditedOrganization] = useState<OrganizationRow | null>(null);
  const [editedCountry, setEditedCountry] = useState<CountryRow | null>(null);
  const [stateTarget, setStateTarget] = useState<StateTarget | null>(null);
  const [affiliationTarget, setAffiliationTarget] = useState<UserRow | null>(null);
  const [affiliationOrganizationId, setAffiliationOrganizationId] = useState("");
  const [archiveTarget, setArchiveTarget] = useState<UserRow | null>(null);
  const [newRooms, setNewRooms] = useState<Room[]>([{ code: "", name: "", type: "CONSULTATION" }]);
  const [formError, setFormError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const patientOrganization = editedUser?.organizationId ?? (session?.user.isPlatformAdmin ? newUserOrganization : session?.user.organizationId);
  const isEditingPatient = modal === "user" && userRoles.includes("PATIENT");

  useEffect(() => {
    setPatientLinks(null);
    setPatientId("");
    setPatientLinksError(false);
    if (!isEditingPatient || !patientOrganization) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ organizationId: patientOrganization });
    if (editedUser) query.set("userId", editedUser.id);
    void authenticatedFetch(apiBase, `/admin/patient-links?${query}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const links: PatientLink[] = await response.json();
        if (controller.signal.aborted) return;
        setPatientLinks(links);
        setPatientId(links.find((link) => link.linked && !link.isArchived)?.id ?? "");
      }).catch(() => { if (!controller.signal.aborted) setPatientLinksError(true); });
    return () => controller.abort();
  }, [isEditingPatient, patientOrganization, editedUser]);

  useEffect(() => setSession(getAuthSession()), []);
  useEffect(() => { if (session && !session.user.isPlatformAdmin && section === "permissions") setSection("users"); }, [session, section]);
  useEffect(() => { document.body.classList.toggle("organization-admin", Boolean(session && !session.user.isPlatformAdmin)); return () => document.body.classList.remove("organization-admin"); }, [session]);
  useEffect(() => {
    if (!session) return;
    const request = new AbortController();
    const options = { cache: "no-store", signal: request.signal } as const;
    const list = <T,>(value: unknown): T[] => Array.isArray(value)
      ? value
      : value && typeof value === "object" && Array.isArray((value as { data?: unknown }).data)
        ? (value as { data: T[] }).data
        : [];
    const requests: Promise<unknown>[] = [
      authenticatedFetch(apiBase, "/admin/users", options).then((response) => response.json()),
      authenticatedFetch(apiBase, "/admin/organizations", options).then((response) => response.json()),
    ];
    if (session.user.isPlatformAdmin) requests.push(
      authenticatedFetch(apiBase, "/admin/permissions", options).then((response) => response.json()),
      authenticatedFetch(apiBase, "/admin/roles/permissions", options).then((response) => response.json()),
    );
    void Promise.all(requests).then(([users, organizations, permissions, rolePermissions]) => {
      if (request.signal.aborted) return;
      setUsers(list<UserRow>(users));
      setOrganizations(list<OrganizationRow>(organizations));
      setPermissions(list(permissions));
      setRolePermissions(rolePermissions && typeof rolePermissions === "object" && !Array.isArray(rolePermissions) ? rolePermissions as Record<string, string[]> : {});
    }).catch(() => { if (!request.signal.aborted) { setUsers([]); setOrganizations([]); setPermissions([]); setRolePermissions({}); } });
    return () => request.abort();
  }, [session, dataVersion]);
  useEffect(() => {
    if (!session?.user.isPlatformAdmin) return;
    const request = new AbortController();
    setCountryLoadError(false);
    void authenticatedFetch(apiBase, "/admin/countries", { cache: "no-store", signal: request.signal })
      .then((response) => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then((value) => { if (!request.signal.aborted) setCountries(value); })
      .catch(() => { if (!request.signal.aborted) setCountryLoadError(true); });
    return () => request.abort();
  }, [session, dataVersion]);
  if (!session) return null;
  if (!session.user.isPlatformAdmin && !(session.user.roles.includes("ADMIN") && session.user.permissions.includes("staff:write"))) return <section className="panel access-denied"><h1>{t("Administration")}</h1><p>{t("Cette section est réservée aux administrateurs autorisés.")}</p><Link className="secondary-button" href="/">{t("Retour")}</Link></section>;

  function openModal(next: Modal) {
    setFormError(undefined);
    setModal(next);
  }

  async function submit(path: string, event: FormEvent<HTMLFormElement>, success: string, method = "POST") {
    event.preventDefault();
    if (submitting) return;
    const fields = new FormData(event.currentTarget);
    const payload: Record<string, unknown> = Object.fromEntries(fields);
    if (modal === "user") {
      const previousRoles = editedUser ? activeRolesFor(editedUser) : [];
      if (!userRoles.length && (!editedUser || previousRoles.length)) {
        setFormError(t("Sélectionnez au moins un rôle."));
        return;
      }
      if (!editedUser && !isPlatformAccount && !fields.get("organizationId")) {
        setFormError(t("Sélectionner un établissement"));
        return;
      }
      if (!editedUser || userRoles.length !== previousRoles.length || userRoles.some((role) => !previousRoles.includes(role))) {
        payload.roles = userRoles;
      }
      if (userRoles.includes("PATIENT")) {
        if (!patientLinks?.some((link) => link.id === patientId && !link.isArchived)) {
          setFormError(t("Sélectionnez une fiche patient active."));
          return;
        }
        payload.patientId = patientId;
      }
      if (editedUser && fields.get("specialty") === (editedUser.specialty ?? "")) delete payload.specialty;
    }
    if (modal === "organization" || modal === "organizationCountries") {
      const countryIds = fields.getAll("countryIds");
      if (!countryIds.length) {
        setFormError(t("Sélectionnez au moins un pays."));
        return;
      }
      payload.countryIds = countryIds;
    }
    if (modal === "affiliation" && !selectedAffiliationOrganization) {
      setFormError(t("Sélectionner un établissement"));
      return;
    }
    if (modal === "organization") payload.rooms = newRooms.filter((room) => room.code.trim() && room.name.trim());
    if (modal === "state" && stateTarget) payload.isActive = !stateTarget.isActive;
    setSubmitting(true);
    setFormError(undefined);
    try {
      const response = await authenticatedFetch(apiBase, path, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        const message = Array.isArray(result?.message) ? result.message.join(" ") : result?.message;
        setFormError(message ?? t("L’opération a échoué."));
        return;
      }
      setMessage(t(success));
      openModal(null);
      setDataVersion((version) => version + 1);
    } catch {
      setFormError(t("L’opération a échoué."));
    } finally {
      setSubmitting(false);
    }
  }
  async function saveRole() {
    if (role === "PLATFORM_ADMIN") {
      setMessage(t("Les privilèges de l’administrateur application sont globaux et non modifiables ici."));
      return;
    }
    const response = await authenticatedFetch(apiBase, `/admin/roles/${role}/permissions`, {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ codes: rolePermissions[role] ?? [] }),
    });
    if (response.ok) setRolePermissions(await response.json());
    setMessage(t(response.ok ? "Privilèges enregistrés." : "Impossible d’enregistrer les privilèges."));
  }

  function toggle(code: string) {
    setRolePermissions((current) => {
      const codes = current[role] ?? [];
      return { ...current, [role]: codes.includes(code) ? codes.filter((item) => item !== code) : [...codes, code] };
    });
  }
  async function archiveUser(user: UserRow) {
    if (!user.organizationId) return;
    setSubmitting(true);
    setFormError(undefined);
    try {
      const response = await authenticatedFetch(apiBase, `/admin/users/${user.id}/archive${membershipQuery(user)}`, { method: "PATCH" });
      if (!response.ok) {
        setFormError(t("Archivage impossible."));
        return;
      }
      setMessage(t("Rattachement archivé."));
      openModal(null);
      setDataVersion((version) => version + 1);
    } catch {
      setFormError(t("Archivage impossible."));
    } finally {
      setSubmitting(false);
    }
  }
  function generatePassword() { const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%"; const values = new Uint32Array(14); crypto.getRandomValues(values); setGeneratedPassword(Array.from(values, (value) => chars[value % chars.length]).join("")); }
  function updateRoom(index: number, field: "code" | "name" | "type", value: string) { setNewRooms((rooms) => rooms.map((room, roomIndex) => roomIndex === index ? { ...room, [field]: value } : room)); }

  function activeRolesFor(user: UserRow) {
    return users.filter((row) => row.id === user.id && row.organizationId === user.organizationId && row.active).map((row) => row.role);
  }

  function changeUserRoles(values: string[]) {
    setUserRoles(values.includes("PLATFORM_ADMIN") && !isPlatformAccount ? ["PLATFORM_ADMIN"] : values.filter((value) => value !== "PLATFORM_ADMIN"));
    setFormError(undefined);
  }

  function openOrganization(organization: OrganizationRow | null) {
    setEditedOrganization(organization);
    setNewRooms(organization?.rooms.map(({ id, code, name, type }) => ({ id, code, name, type: type === "OPERATION" ? "OPERATING" : type })) ?? []);
    openModal("organization");
  }

  function openCountry(country: CountryRow | null) {
    setEditedCountry(country);
    openModal("country");
  }

  function openState(collection: StateTarget["collection"], row: Omit<StateTarget, "collection">) {
    setStateTarget({ collection, id: row.id, name: row.name, isActive: row.isActive });
    openModal("state");
  }

  const visibleUsers = groupUsers(users).filter((user) =>
    `${user.name} ${user.email} ${user.memberships.map((membership) => `${membership.role} ${membership.organizationName}`).join(" ")}`
      .toLowerCase().includes(filter.toLowerCase())
    && (!filterRole || user.memberships.some((membership) => membership.role === filterRole))
    && (!filterOrganization || user.memberships.some((membership) => membership.organizationId === filterOrganization))
    && (!filterState || user.memberships.some((membership) => membership.active === (filterState === "active"))));
  const visibleOrganizations = organizations.filter((organization) =>
    `${organization.name} ${organization.type} ${organization.countries?.map(({ country }) => country.name).join(" ") ?? ""}`.toLowerCase().includes(filter.toLowerCase())
    && (!filterOrgType || organization.type === filterOrgType)
    && (!filterOrgCountry || organization.countries.some(({ countryId }) => countryId === filterOrgCountry))
    && (!filterOrgState || (filterOrgState === "active" ? organization.isActive : !organization.isActive)));
  const visibleCountries = (countries ?? []).filter((country) => `${country.name} ${country.code}`.toLowerCase().includes(countrySearch.trim().toLowerCase()));
  const selectableCountries = (countries ?? []).filter((country) => country.isActive || editedOrganization?.countries.some(({ countryId }) => countryId === country.id));
  const countryPicker = <fieldset className="settings-countries">
    <legend>{t("Pays d’activité")}</legend>
    {countryLoadError ? <p role="alert">{t("Impossible de charger les pays.")}</p> : selectableCountries.length ? <>
      <p className="form-note">{t("Sélectionnez au moins un pays.")}</p>
      <div className="settings-country-list">
        {selectableCountries.map((country) => <label className="settings-country-option" key={country.id}>
          <input type="checkbox" name="countryIds" value={country.id} defaultChecked={editedOrganization?.countries.some(({ countryId }) => countryId === country.id)} onChange={() => setFormError(undefined)} />
          <span>{country.name} <small>({country.code}){!country.isActive && ` · ${t("Archivé")}`}</small></span>
        </label>)}
      </div>
    </> : <p className="form-note" role="status">{t(countries === null ? "Chargement…" : "Aucun pays disponible.")}</p>}
  </fieldset>;
  const existingAffiliations = affiliationTarget
    ? users.filter((user) => user.id === affiliationTarget.id && user.role === affiliationTarget.role)
    : [];
  const professionalAffiliationOptions = affiliationTarget
    ? [...new Set(users.filter((user) => user.id === affiliationTarget.id && user.professionalId
      && (user.role === "DOCTOR" || user.role === "NURSE")).map((user) => user.role))]
    : [];
  const availableOrganizations = organizations.filter((organization) =>
    organization.isActive && !existingAffiliations.some((user) => user.organizationId === organization.id && user.active));
  const selectedAffiliationOrganization = availableOrganizations.find((organization) => organization.id === affiliationOrganizationId);
  const isPlatformAccount = userRoles.includes("PLATFORM_ADMIN");
  const assignedRoleOptions = editedUser?.role === "PLATFORM_ADMIN" ? [platformRoleOption]
    : !editedUser && session.user.isPlatformAdmin ? accountRoleOptions : organizationRoleOptions;

  return <><div className="welcome-row"><div><p className="eyebrow">{t("Administration plateforme")}</p><h1>{t("Administration de l’application")}</h1><p className="subheading">{t("Utilisateurs, établissements, rôles et privilèges.")}</p></div></div><nav className="admin-tabs"><button className={section === "users" ? "admin-tab active" : "admin-tab"} onClick={() => setSection("users")}><UserPlus size={17} /> {t("Utilisateurs & rôles")}</button><button className={section === "permissions" ? "admin-tab active" : "admin-tab"} onClick={() => setSection("permissions")}><KeyRound size={17} /> {t("Rôles & privilèges")}</button>{session.user.isPlatformAdmin && <button className={section === "organizations" ? "admin-tab active" : "admin-tab"} onClick={() => setSection("organizations")}><Building2 size={17} /> {t("Établissements")}</button>}{session.user.isPlatformAdmin && <button className={section === "countries" ? "admin-tab active" : "admin-tab"} onClick={() => setSection("countries")}><Globe2 size={17} /> {t("Pays")}</button>}</nav>{message && <p className="form-notice" role="status">{message}</p>}{session.user.isPlatformAdmin && <div className="metric-grid admin-metrics"><article className="metric-card"><p>{t("Établissements")}</p><strong className="metric-value">{organizations.length}</strong><small>{t("Cabinets et hôpitaux enregistrés")}</small></article><article className="metric-card"><p>{t("Utilisateurs")}</p><strong className="metric-value">{new Set(users.map((user) => user.id)).size}</strong><small>{t("Comptes rattachés à la plateforme")}</small></article></div>}
    {section === "users" && <>
      <button className="primary-button admin-add-button" onClick={() => {
        setEditedUser(null);
        setNewUserOrganization(organizations.some(({ id }) => id === organizationId) ? organizationId : "");
        setUserRoles(["DOCTOR"]);
        setShowGeneratedPassword(false);
        generatePassword();
        openModal("user");
      }}><UserPlus size={17} /> Ajouter un utilisateur</button>
      <div className="list-toolbar">
        <ListFilter value={filter} onChange={setFilter} placeholder="Filtrer les utilisateurs" />
        <SelectMenu className="admin-filter-select" ariaLabel="Filtrer par rôle" value={filterRole} onChange={setFilterRole} options={[{ value: "", label: "Tous les rôles" }, ...accountRoleOptions]} />
        {session.user.isPlatformAdmin && <SelectMenu className="admin-filter-select" ariaLabel="Filtrer par établissement" value={filterOrganization} onChange={setFilterOrganization} options={[
          { value: "", label: "Tous les établissements" }, ...organizations.map(({ id, name }) => ({ value: id, label: name, translateLabel: false })),
        ]} />}
        <SelectMenu className="admin-filter-select" ariaLabel="Filtrer par état" value={filterState} onChange={setFilterState} options={stateOptions} />
      </div>
      <PaginatedTable headers={["Nom", "E-mail", "Rôle", "Spécialité médicale", "Établissement", "État"]}
        rows={visibleUsers.map((user) => [
          user.name,
          user.email,
          [...new Set(user.memberships.filter((membership) => membership.active).map((membership) => membership.role))].join(" · ")
            || [...new Set(user.memberships.map((membership) => membership.role))].join(" · "),
          user.memberships.find((membership) => membership.role === "DOCTOR" && membership.active)?.specialty ?? "—",
          [...new Map(user.memberships.map((membership) => [membership.organizationId, membership.organizationName])).values()].join(" · "),
          user.memberships.some((membership) => membership.active) ? "Actif" : "Inactif",
        ])}
        actions={(index) => {
          const user = visibleUsers[index];
          const editable = user.memberships.find((membership) => membership.organizationId === filterOrganization && membership.role === filterRole)
            ?? user.memberships.find((membership) => membership.organizationId === filterOrganization)
            ?? user.memberships.find((membership) => membership.role === filterRole && membership.active)
            ?? user.memberships.find((membership) => membership.active)
            ?? user.memberships[0];
          const professional = user.memberships.find((membership) => membership.professionalId && membership.role === "DOCTOR")
            ?? user.memberships.find((membership) => membership.professionalId && membership.role === "NURSE");
          const canAffiliate = session.user.isPlatformAdmin && professional;
          return <>
            <button type="button" className="table-action icon-action" title="Modifier" aria-label="Modifier" onClick={() => {
              setEditedUser(editable);
              setUserRoles(activeRolesFor(editable));
              openModal("user");
            }}><Pencil size={15} /></button>
            {canAffiliate && <button type="button" className="table-action icon-action" title={t("Rattacher à un établissement")} aria-label={t("Rattacher à un établissement")} onClick={() => {
              setAffiliationTarget(professional);
              setAffiliationOrganizationId("");
              openModal("affiliation");
            }}><Link2 size={15} /></button>}
            {user.memberships.some((membership) => membership.active && membership.organizationId) &&
              <button type="button" className="table-action danger icon-action" title={t("Archiver")} aria-label={t("Archiver")} onClick={() => {
                setArchiveTarget(user.memberships.find((membership) => membership.organizationId === filterOrganization && membership.active)
                  ?? user.memberships.find((membership) => membership.organizationId && membership.active) ?? null);
                openModal("archiveMembership");
              }}><Archive size={15} /></button>}
          </>;
        }}
      />
      {modal === "user" && <Modal title={editedUser ? "Modifier un utilisateur" : "Ajouter un utilisateur"} close={() => openModal(null)}>
        <form className="settings-form" onSubmit={(event) => submit(
          editedUser ? "/admin/users/" + editedUser.id + membershipQuery(editedUser) : "/admin/users",
          event,
          editedUser ? "Utilisateur modifié." : "Utilisateur créé et rôles attribués.",
          editedUser ? "PUT" : "POST",
        )}>
          <div className="form-grid">
            <div className="form-field field-wide">
              <span>{t("Rôles")}</span>
              <SelectMenu multiple value={userRoles} onChange={changeUserRoles} ariaLabel="Rôles" options={assignedRoleOptions}
                placeholder="Sélectionner des rôles" disabled={submitting || editedUser?.role === "PLATFORM_ADMIN"} />
            </div>
            {editedUser ? <div className="form-field field-wide">
              <span>{t("Établissement")}</span>
              {editedUser.organizationId && [...new Set(users.filter((row) => row.id === editedUser.id).map((row) => row.organizationId))].length > 1
                ? <SelectMenu value={editedUser.organizationId} onChange={(id) => {
                    const next = users.find((row) => row.id === editedUser.id && row.organizationId === id);
                    if (next) {
                      setEditedUser(next);
                      setUserRoles(activeRolesFor(next));
                      setFormError(undefined);
                    }
                  }} ariaLabel="Établissement" options={[
                    ...new Map(users.filter((row) => row.id === editedUser.id && row.organizationId)
                      .map((row) => [row.organizationId, { value: row.organizationId!, label: row.organizationName, translateLabel: false }])).values(),
                  ]} />
                : <input value={editedUser.organizationName} readOnly />}
            </div>
              : session.user.isPlatformAdmin ? <div className="form-field field-wide">
                <span>{t("Établissement")}</span>
                {isPlatformAccount ? <input value={t("Aucun établissement (administration globale)")} aria-label={t("Établissement")} readOnly />
                  : <SelectMenu name="organizationId" value={newUserOrganization} onChange={setNewUserOrganization}
                    ariaLabel="Établissement" placeholder="Sélectionner un établissement" options={organizations.map(({ id, name, type }) => ({
                      value: id, label: `${name} — ${t(type === "HOSPITAL" ? "Hôpital" : "Cabinet")}`, translateLabel: false,
                    }))} />}
              </div> : <input type="hidden" name="organizationId" value={session.user.organizationId} />}
            <Field label="Nom complet"><input name="displayName" defaultValue={editedUser?.name ?? ""} required /></Field>
            <Field label="E-mail"><input name="email" type="email" defaultValue={editedUser?.email ?? ""} required /></Field>
            {userRoles.includes("DOCTOR") && <Field label="Spécialité médicale">
              <input key={editedUser?.id ?? "new"} name="specialty" list="medical-specialties" maxLength={120} defaultValue={editedUser?.specialty ?? ""} />
              <datalist id="medical-specialties">{serviceOptions.filter(({ value }) => value && value !== "Soins infirmiers").map(({ value }) => <option key={value} value={value} />)}</datalist>
            </Field>}
            {isEditingPatient && <Field label="Fiche patient" wide>
              <select value={patientId} onChange={(event) => setPatientId(event.target.value)} disabled={!patientLinks || submitting} required>
                <option value="">{t("Sélectionnez une fiche patient active.")}</option>
                {patientLinks?.filter((link) => !link.isArchived).map((link) => <option key={link.id} value={link.id}>
                  {link.lastName} {link.firstName}{link.cin || link.passportCode ? ` · ${link.cin ?? link.passportCode}` : ""}
                </option>)}
              </select>
              {patientLinksError && <small className="form-error" role="alert">{t("Impossible de charger les fiches patient.")}</small>}
              {patientLinks && !patientLinks.some((link) => !link.isArchived) && <small>{t("Créez d’abord une fiche patient dans l’établissement.")}</small>}
            </Field>}
            {!editedUser && <>
              <Field label="Mot de passe">
                <div className="password-field">
                  <input name="password" value={generatedPassword} onChange={(event) => setGeneratedPassword(event.target.value)} type={showGeneratedPassword ? "text" : "password"} minLength={8} required />
                  <button type="button" className="password-toggle" aria-label={showGeneratedPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"} onClick={() => setShowGeneratedPassword((value) => !value)}>{showGeneratedPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
                </div>
                <button type="button" className="secondary-button" onClick={generatePassword}>Générer un autre</button>
              </Field>
              {userRoles.includes("NURSE") && <Field label="Service infirmier">
                <SelectMenu name="department" ariaLabel="Service infirmier" options={serviceOptions} placeholder="Sélectionner un service" />
              </Field>}
            </>}
          </div>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <button className="primary-button" disabled={submitting}>{editedUser ? "Enregistrer les modifications" : "Créer l’utilisateur"}</button>
        </form>
      </Modal>}
      {modal === "affiliation" && affiliationTarget && <Modal title="Rattacher à un établissement" close={() => openModal(null)}>
        <form className="settings-form" onSubmit={(event) => submit("/admin/staff/affiliations", event, "Rattachement enregistré.")}>
          <p>{affiliationTarget.name}</p>
          <input type="hidden" name="userId" value={affiliationTarget.id} />
          <input type="hidden" name="role" value={affiliationTarget.role} />
          {professionalAffiliationOptions.length > 1 ? <div className="form-field">
            <span>{t("Rôle")}</span>
            <SelectMenu value={affiliationTarget.role} onChange={(role) => {
              const next = users.find((user) => user.id === affiliationTarget.id && user.role === role && user.professionalId);
              if (next) {
                setAffiliationTarget(next);
                setAffiliationOrganizationId("");
              }
            }} ariaLabel="Rôle" options={organizationRoleOptions.filter((option) => professionalAffiliationOptions.includes(option.value))} />
          </div> : <p>{t(affiliationTarget.role === "DOCTOR" ? "Médecin" : "Infirmier")}</p>}
          <div className="form-field">
            <span>{t("Établissement")}</span>
            <SelectMenu
              name="organizationId"
              ariaLabel="Établissement"
              value={selectedAffiliationOrganization?.id ?? ""}
              onChange={setAffiliationOrganizationId}
              disabled={submitting || !availableOrganizations.length}
              placeholder={availableOrganizations.length ? "Sélectionner un établissement" : "Aucun établissement disponible"}
              options={availableOrganizations.map((organization) => {
                const reactivation = existingAffiliations.some((user) => user.organizationId === organization.id);
                return {
                  value: organization.id,
                  label: reactivation ? `${organization.name} — ${t("Réactiver le rattachement")}` : organization.name,
                  translateLabel: false,
                };
              })}
            />
          </div>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <button className="primary-button" disabled={submitting || !selectedAffiliationOrganization}>{t("Rattacher")}</button>
        </form>
      </Modal>}
      {modal === "archiveMembership" && archiveTarget && <Modal title="Archiver le rattachement" close={() => openModal(null)}>
        <div className="settings-form">
          <p>{archiveTarget.name}</p>
          <div className="form-field">
            <span>{t("Établissement et rôle")}</span>
            <SelectMenu value={`${archiveTarget.organizationId}:${archiveTarget.role}`} onChange={(value) => {
              const [organizationId, role] = value.split(":");
              const next = users.find((row) => row.id === archiveTarget.id && row.organizationId === organizationId && row.role === role && row.active);
              if (next) setArchiveTarget(next);
            }} ariaLabel="Établissement et rôle" options={users.filter((row) => row.id === archiveTarget.id && row.organizationId && row.active)
              .map((row) => ({ value: `${row.organizationId}:${row.role}`, label: `${row.organizationName} · ${t(organizationRoleOptions.find((option) => option.value === row.role)?.label ?? row.role)}`, translateLabel: false }))} />
          </div>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <button type="button" className="primary-button" disabled={submitting} onClick={() => void archiveUser(archiveTarget)}>{t("Archiver")}</button>
        </div>
      </Modal>}
    </>}
    {section === "organizations" && <>
      <button className="primary-button admin-add-button" onClick={() => openOrganization(null)}><Building2 size={17} /> Ajouter un établissement</button>
      <div className="list-toolbar">
        <ListFilter value={filter} onChange={setFilter} placeholder="Filtrer les établissements" />
        <SelectMenu className="admin-filter-select" ariaLabel="Filtrer par pays" value={filterOrgCountry} onChange={setFilterOrgCountry} options={[
          { value: "", label: "Tous les pays" }, ...(countries ?? []).map(({ id, name }) => ({ value: id, label: name, translateLabel: false })),
        ]} />
        <SelectMenu className="admin-filter-select" ariaLabel="Filtrer par type" value={filterOrgType} onChange={setFilterOrgType} options={[
          { value: "", label: "Tous les types" }, ...organizationTypeOptions,
        ]} />
        <SelectMenu className="admin-filter-select" ariaLabel="Filtrer par état" value={filterOrgState} onChange={setFilterOrgState} options={stateOptions} />
      </div>
      <PaginatedTable headers={["Nom", "Type", "Pays", "Utilisateurs", "Salles", "Patients", "État"]}
        rows={visibleOrganizations.map((organization) => [
          organization.name,
          organization.type === "HOSPITAL" ? "Hôpital" : "Cabinet",
          organization.countries?.map(({ country }) => country.name).join(", ") || "—",
          organization._count.members,
          organization._count.rooms,
          organization._count.patientLinks,
          organization.isActive ? "Actif" : "Archivé",
        ])}
        actions={(index) => <>
          <button type="button" className="table-action icon-action" title="Modifier" aria-label="Modifier" onClick={() => openOrganization(visibleOrganizations[index])}><Pencil size={15} /></button>
          <button type="button" className="table-action icon-action" title={t("Gérer les pays")} aria-label={t("Gérer les pays")} onClick={() => { setEditedOrganization(visibleOrganizations[index]); openModal("organizationCountries"); }}><Globe2 size={15} /></button>
          <StateButton active={visibleOrganizations[index].isActive} onClick={() => openState("organizations", visibleOrganizations[index])} />
        </>}
      />
      {modal === "organization" && <Modal title={editedOrganization ? "Modifier un établissement" : "Ajouter un établissement"} close={() => openModal(null)}>
        <form className="settings-form" onSubmit={(event) => submit(
          editedOrganization ? "/admin/organizations/" + editedOrganization.id : "/admin/organizations",
          event,
          editedOrganization ? "Établissement modifié." : "Établissement créé.",
          editedOrganization ? "PUT" : "POST",
        )}>
          <Field label="Nom"><input name="name" defaultValue={editedOrganization?.name ?? ""} required /></Field>
          <Field label="Type">
            <SelectMenu name="type" ariaLabel="Type d’établissement" defaultValue={editedOrganization?.type ?? "CABINET"} options={organizationTypeOptions} />
          </Field>
          {countryPicker}
          <Field label="Salles" wide>
            <div className="room-editor-list">
              {newRooms.map((room, index) => <div className="room-editor-row" key={index}>
                <input value={room.code} onChange={(event) => updateRoom(index, "code", event.target.value)} placeholder="Code (CONS-001)" required readOnly={Boolean(room.id)} />
                <input value={room.name} onChange={(event) => updateRoom(index, "name", event.target.value)} placeholder="Nom de la salle" required />
                <SelectMenu ariaLabel="Type de salle" value={room.type} onChange={(value) => updateRoom(index, "type", value)} options={roomTypeOptions} />
                {!room.id && <button type="button" className="table-action danger icon-action" title="Supprimer" aria-label="Supprimer" onClick={() => setNewRooms((rooms) => rooms.filter((_, roomIndex) => roomIndex !== index))}><X size={15} /></button>}
              </div>)}
              <button type="button" className="secondary-button" onClick={() => setNewRooms((rooms) => [...rooms, { code: "", name: "", type: "CONSULTATION" }])}>+ Ajouter une salle</button>
            </div>
          </Field>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <button className="primary-button" disabled={submitting || countryLoadError || !selectableCountries.length}>{editedOrganization ? "Enregistrer les modifications" : "Créer l’établissement"}</button>
        </form>
      </Modal>}
      {modal === "organizationCountries" && editedOrganization && <Modal title="Gérer les pays" close={() => openModal(null)}>
        <form className="settings-form" onSubmit={(event) => submit(`/admin/organizations/${editedOrganization.id}`, event, "Pays de l’établissement enregistrés.", "PUT")}>
          <p>{editedOrganization.name}</p>
          {countryPicker}
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <button className="primary-button" disabled={submitting || countryLoadError || !selectableCountries.length}>{t("Enregistrer")}</button>
        </form>
      </Modal>}
    </>}
    {section === "countries" && session.user.isPlatformAdmin && <>
      <button className="primary-button admin-add-button" onClick={() => openCountry(null)}><Globe2 size={17} /> {t("Ajouter un pays")}</button>
      <ListFilter value={countrySearch} onChange={setCountrySearch} placeholder="Filtrer les pays" />
      {countryLoadError ? <p className="form-error" role="alert">{t("Impossible de charger les pays.")}</p>
        : countries === null ? <p role="status">{t("Chargement…")}</p>
        : <PaginatedTable headers={["Nom", "Code pays", "Établissements", "État"]}
          rows={visibleCountries.map((country) => [country.name, country.code, country._count.organizations, country.isActive ? "Actif" : "Archivé"])}
          actions={(index) => <>
            <button type="button" className="table-action icon-action" title={t("Modifier")} aria-label={t("Modifier")} onClick={() => openCountry(visibleCountries[index])}><Pencil size={15} /></button>
            <StateButton active={visibleCountries[index].isActive} onClick={() => openState("countries", visibleCountries[index])} />
          </>}
        />}
      {modal === "country" && <Modal title={editedCountry ? "Modifier un pays" : "Ajouter un pays"} close={() => openModal(null)}>
        <form className="settings-form" onSubmit={(event) => submit(editedCountry ? `/admin/countries/${editedCountry.id}` : "/admin/countries", event, "Pays enregistré.", editedCountry ? "PUT" : "POST")}>
          <Field label="Nom"><input name="name" defaultValue={editedCountry?.name ?? ""} maxLength={120} required /></Field>
          <Field label="Code pays"><input name="code" defaultValue={editedCountry?.code ?? ""} pattern="[A-Za-z]{2}" maxLength={2} placeholder="MA" autoCapitalize="characters" required /></Field>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <button className="primary-button" disabled={submitting}>{t("Enregistrer")}</button>
        </form>
      </Modal>}
    </>}
    {modal === "state" && stateTarget && session.user.isPlatformAdmin && <Modal title={stateTarget.isActive ? "Confirmer l’archivage" : "Confirmer la restauration"} close={() => openModal(null)}>
      <form className="settings-form" onSubmit={(event) => submit(`/admin/${stateTarget.collection}/${stateTarget.id}/state`, event, stateTarget.isActive ? "Archivage effectué." : "Restauration effectuée.", "PATCH")}>
        <p>{stateTarget.name}</p>
        {stateTarget.isActive && <p className="form-note">{t(stateTarget.collection === "countries" ? "Le pays restera visible sur les établissements déjà rattachés." : "Les comptes rattachés ne pourront plus ouvrir cet établissement tant qu’il est archivé.")}</p>}
        {formError && <p className="form-error" role="alert">{formError}</p>}
        <button className="primary-button" disabled={submitting}>{t(stateTarget.isActive ? "Archiver" : "Restaurer")}</button>
      </form>
    </Modal>}
    {section === "permissions" && <>
      <section className="panel permissions-panel">
        <h2><ShieldCheck size={18} /> {t("Affecter les privilèges")}</h2>
        <Field label="Rôle"><SelectMenu value={role} onChange={setRole} ariaLabel="Rôle" options={accountRoleOptions.filter((option) => option.value !== "PATIENT")} /></Field>
        <div className="permission-checklist">{permissions.map((permission) => <label key={permission.id}>
          <input type="checkbox" checked={(rolePermissions[role] ?? []).includes(permission.code)} onChange={() => toggle(permission.code)} />
          <span><b>{permission.label}</b><small>{permission.code}</small></span>
        </label>)}</div>
        <button className="primary-button" onClick={saveRole}>{t("Enregistrer les privilèges")}</button>
        <button className="secondary-button admin-add-button" onClick={() => openModal("permission")}>{t("Créer une permission")}</button>
      </section>
      {modal === "permission" && <Modal title="Créer une permission" close={() => openModal(null)}>
        <form className="settings-form" onSubmit={(event) => submit("/admin/permissions", event, "Permission créée.")}>
          <Field label="Code"><input name="code" pattern="[a-z0-9:_-]+" required placeholder="reports:export" /></Field>
          <Field label="Libellé"><input name="label" required /></Field>
          <Field label="Description"><textarea name="description" rows={3} /></Field>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <button className="primary-button" disabled={submitting}>{t("Créer la permission")}</button>
        </form>
      </Modal>}
    </>}
  </>;
}

function StateButton({ active, onClick }: { active: boolean; onClick: () => void }) {
  const { t } = useLanguage();
  const label = t(active ? "Archiver" : "Restaurer");
  return <button type="button" className={`table-action icon-action${active ? " danger" : ""}`} title={label} aria-label={label} onClick={onClick}>
    {active ? <Archive size={15} /> : <ArchiveRestore size={15} />}
  </button>;
}

function ListFilter({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) { const { t } = useLanguage(); return <div className="list-toolbar"><input className="list-filter" value={value} onChange={(event) => onChange(event.target.value)} placeholder={t(placeholder)} aria-label={t(placeholder)} /></div>; }
function Modal({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) { const { t } = useLanguage(); return <div className="modal-backdrop"><section className="editor-dialog admin-modal" role="dialog" aria-modal="true"><header className="editor-heading"><h2>{t(title)}</h2><button type="button" className="round-button" onClick={close} aria-label={t("Fermer")}><X size={18} /></button></header>{children}</section></div>; }


