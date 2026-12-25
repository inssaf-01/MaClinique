"use client";

import {
  Activity, BookOpen, Building2, CalendarDays, CalendarPlus, ChevronRight, ClipboardList, FileText, Globe2, History, KeyRound, LayoutDashboard,
  LogOut, Menu, Moon, Network, Package, Pencil, Settings2, ShieldCheck, Stethoscope, Sun, UserRound, Users, X, type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useClinic } from "./clinic-provider";
import { clinicSections, isClinicSection } from "./navigation";
import { clearAuthSession, getAuthSession, isPatientOnly, switchAuthOrganization, type AuthSession } from "../auth-client";
import { useLanguage } from "../i18n";
import { LanguagePicker } from "../shared/language-picker";
import { SelectMenu } from "../shared/components";
import { CareAssistant } from "../shared/care-assistant";

const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");

export function ClinicShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const clinic = useClinic();
  const { t } = useLanguage();
  const organization = clinic?.data.organization;
  const [session, setSession] = useState<AuthSession | null>(null);
  const [darkMode, setDarkMode] = useState(false);
  const [switchingOrganization, setSwitchingOrganization] = useState(false);
  const [organizationError, setOrganizationError] = useState(false);
  const organizations = session?.user.organizations ?? [];
  const isPlatformAdmin = session?.user.isPlatformAdmin ?? false;
  const roles = session?.user.roles ?? [];
  const permissions = session?.user.permissions ?? [];
  const isOrganizationAdmin = roles.includes("ORGANIZATION_ADMIN") || roles.includes("CABINET_ADMIN");
  const isNurse = roles.includes("NURSE") && !isOrganizationAdmin && !isPlatformAdmin;
  const patientOnly = isPatientOnly(session);
  const home = patientOnly ? "/patient/rendez-vous" : "/";
  const redirectPatient = patientOnly && pathname !== "/login" && pathname !== "/profil" && !pathname.startsWith("/patient/");
  const can = (permission: string) => isPlatformAdmin || permissions.includes(permission);
  const canReadClinical = (permission: string) => can(permission) || can(permission.replace(":read", ":write"));

  useEffect(() => {
    const refreshSession = () => setSession(getAuthSession());
    refreshSession();
    window.addEventListener("maclinique-auth-changed", refreshSession);
    return () => window.removeEventListener("maclinique-auth-changed", refreshSession);
  }, []);

  useEffect(() => {
    if (session === null && pathname !== "/login" && typeof window !== "undefined" && !getAuthSession()) {
      window.location.replace("/login");
    }
  }, [pathname, session]);

  useEffect(() => {
    if (redirectPatient) router.replace(home);
  }, [redirectPatient, home, router]);

  useEffect(() => {
    if (!isNurse) return;
    const allowed = pathname === "/" || pathname === "/agenda" || pathname === "/historiqueRdv" || pathname === "/patients" || pathname === "/operations" || pathname === "/profil";
    if (!allowed) router.replace("/");
  }, [isNurse, pathname, router]);

  useEffect(() => {
    const saved = window.localStorage.getItem("maclinique-theme");
    setDarkMode(saved === "dark");
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark-mode", darkMode);
    window.localStorage.setItem("maclinique-theme", darkMode ? "dark" : "light");
  }, [darkMode]);

  function logout() {
    void fetch(`${apiBase}/auth/logout`, { method: "POST", credentials: "include" });
    clearAuthSession();
    setSession(null);
    window.location.assign("/login");
  }

  async function changeOrganization(organizationId: string) {
    if (switchingOrganization || organizationId === session?.user.organizationId) return;
    if (organizationId === "__all__") {
      router.push(`${pathname}?etablissements=tous`);
      return;
    }
    setSwitchingOrganization(true);
    setOrganizationError(false);
    try {
      await clinic?.flush();
      await switchAuthOrganization(apiBase, organizationId);
    } catch {
      setOrganizationError(true);
      setSwitchingOrganization(false);
    }
  }

  const section = pathname.split("/")[1];
  const portalTitles: Record<string, string> = {
    "/patient/rendez-vous": "Mes rendez-vous",
    "/patient/nouveau": "Demander un rendez-vous",
    "/patient/ordonnances": "Mes ordonnances",
    "/demandes-rdv": "Demandes de rendez-vous",
  };
  const currentTitle = t(portalTitles[pathname] ?? (pathname === "/profil" ? "Mon profil" : pathname === "/referentiels" ? "Référentiels" : isClinicSection(section) ? clinicSections[section] : "Tableau de bord"));
  const isDashboard = pathname === "/";

  if (pathname === "/login") return <>{children}</>;

  function navItem(href: string, label: string, Icon: LucideIcon) {
    const active = pathname === href;
    return (
      <Link
        href={href}
        className={`nav-item${active ? " nav-item-active" : ""}`}
        aria-current={active ? "page" : undefined}
        onClick={() => setSidebarOpen(false)}
      >
        <Icon size={18} strokeWidth={active ? 2.3 : 1.9} />
        <span>{label}</span>
      </Link>
    );
  }

  return (
    <>
      <a className="skip-link" href="#contenu">{t("Aller au contenu")}</a>
      {sidebarOpen && <button type="button" className="sidebar-backdrop" aria-label={t("Fermer la navigation")} onClick={() => setSidebarOpen(false)} />}
      <aside id="navigation" className={`sidebar${isPlatformAdmin ? " platform-nav" : ""}${sidebarOpen ? " sidebar-open" : ""}`}>
        <Link href={home} className="brand-link" aria-label={t("Accueil MaClinique")} onClick={() => setSidebarOpen(false)}>
          <span className="brand-mark"><Activity size={21} strokeWidth={2.8} /></span>
          <span className="brand-copy"><strong>MaClinique</strong></span>
        </Link>
        <button type="button" className="sidebar-close" aria-label={t("Fermer le menu")} onClick={() => setSidebarOpen(false)}><X size={19} /></button>

        {!isPlatformAdmin && organizations.length > 1 && <div className="organization-picker">
          <div className="organization-picker-heading">
            <span className="organization-picker-icon"><Building2 size={15} aria-hidden="true" /></span>
            <span>{searchParams.get("etablissements") === "tous" && (pathname === "/agenda" || pathname === "/historiqueRdv") ? t("Établissements affichés") : t("Établissement actif")}</span>
          </div>
          <SelectMenu
            className="organization-select"
            value={searchParams.get("etablissements") === "tous" && (pathname === "/agenda" || pathname === "/historiqueRdv") ? "__all__" : (session?.user.organizationId ?? "")}
            onChange={(value) => void changeOrganization(value)}
            ariaLabel="Établissement actif"
            disabled={switchingOrganization}
            options={[...((pathname === "/agenda" || pathname === "/historiqueRdv") ? [{ value: "__all__", label: t("Tous les établissements"), translateLabel: false }] : []), ...organizations.map((item) => ({ value: item.id, label: item.name, translateLabel: false }))]}
          />
          {organizationError && <span className="organization-picker-error" role="alert">{t("Impossible de changer d’établissement.")}</span>}
        </div>}

        {isPlatformAdmin && <PlatformNavigation close={() => setSidebarOpen(false)} />}

        {!isPlatformAdmin && roles.includes("PATIENT") && <>
          <div className="nav-section-label">{t("Espace patient")}</div>
          <nav aria-label={t("Espace patient")}>
            {navItem("/patient/rendez-vous", t("Mes rendez-vous"), CalendarDays)}
            {navItem("/patient/nouveau", t("Demander un rendez-vous"), CalendarPlus)}
            {navItem("/patient/ordonnances", t("Mes ordonnances"), FileText)}
          </nav>
        </>}

        {!isPlatformAdmin && !patientOnly && <>
          <div className="nav-section-label">{t("Vue d’ensemble")}</div>
          <nav aria-label={t("Vue d’ensemble")}>
            {canReadClinical("appointments:read") && navItem("/", t("Tableau de bord"), LayoutDashboard)}
            {canReadClinical("appointments:read") && navItem("/agenda", t(clinicSections.agenda), CalendarDays)}
            {/* Menu temporairement masqué : la page reste disponible via son URL. */}
            {canReadClinical("appointments:read") && navItem("/historiqueRdv", t(clinicSections.historiqueRdv), History)}
            {canReadClinical("patients:read") && navItem("/patients", t(clinicSections.patients), Users)}
            {!isNurse && canReadClinical("consultations:read") && navItem("/consultations", t(clinicSections.consultations), ClipboardList)}
          </nav>

          <div className="nav-section-label">{t("Établissement")}</div>
          <nav aria-label={t("Établissement")}>
            {canReadClinical("operations:read") && navItem("/operations", t(clinicSections.operations), Stethoscope)}
            {!isNurse && canReadClinical("stock:read") && navItem("/stocks", t(clinicSections.stocks), Package)}
            {!isNurse && canReadClinical("consultations:read") && navItem("/documents", t(clinicSections.documents), FileText)}
          </nav>
        </>}

        <div className="sidebar-bottom">
          {(!isPlatformAdmin && isOrganizationAdmin && can("staff:write")) && navItem("/admin", t("Administration"), ShieldCheck)}
          {(!isPlatformAdmin && !patientOnly && can("organization:settings")) && navItem("/parametres", t("Configuration établissement"), Settings2)}
          {session && <div className="sidebar-profile">
            <Link href="/profil" className="sidebar-profile-link" aria-label={`${session.user.name} · ${t("Modifier mon profil")}`} aria-current={pathname === "/profil" ? "page" : undefined} title={t("Modifier mon profil")} onClick={() => setSidebarOpen(false)}>
              <span className="sidebar-profile-avatar"><UserRound size={16} /></span>
              <span className="sidebar-profile-copy"><strong>{session.user.name}</strong><small>{session.user.isPlatformAdmin ? t("Administrateur plateforme") : session.user.roles.map((role) => role === "DOCTOR" ? t("Médecin") : role === "ADMIN" ? t("Administrateur organisation") : role === "NURSE" ? t("Infirmier") : role === "PATIENT" ? t("Patient") : role).join(" · ") || t("Utilisateur")}</small></span>
              <Pencil className="sidebar-profile-edit" size={14} aria-hidden="true" />
            </Link>
            <button type="button" className="logout-button" onClick={logout} disabled={switchingOrganization} aria-label={t("Se déconnecter")} title={t("Se déconnecter")}><LogOut size={16} /></button>
          </div>}
        </div>
      </aside>

      <div className={isPlatformAdmin && isDashboard ? "content-shell platform-home" : "content-shell"}>
        <header className={`topbar${isDashboard && !isPlatformAdmin ? " dashboard-topbar" : ""}`}>
          <button type="button" className="mobile-menu" aria-label={t("Ouvrir le menu")} aria-controls="navigation" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(true)}><Menu size={21} /></button>
          <div className="breadcrumb"><span>{isPlatformAdmin ? "MaClinique" : organization?.name || organizations.find(({ id }) => id === session?.user.organizationId)?.name || "MaClinique"}</span><ChevronRight size={14} /><b>{isPlatformAdmin && isDashboard ? t("Plateforme") : currentTitle}</b></div>
          <div className="topbar-actions"><LanguagePicker /><button type="button" className="theme-toggle" onClick={() => setDarkMode((value) => !value)} aria-label={darkMode ? t("Thème clair") : t("Thème sombre")} title={darkMode ? t("Thème clair") : t("Thème sombre")}>{darkMode ? <Sun size={16} /> : <Moon size={16} />}</button></div>
        </header>
        <main id="contenu" className="page-content" tabIndex={-1} inert={switchingOrganization || undefined}>
          {clinic?.storageUnavailable && <p className="form-notice" role="status">Le navigateur conserve les modifications en mémoire jusqu’au prochain rechargement.</p>}
          {session && !redirectPatient ? children : null}
        </main>
      </div>
      <CareAssistant session={session} />
    </>
  );
}

function PlatformNavigation({ close }: { close: () => void }) {
  const { t } = useLanguage();
  const path = usePathname();
  const query = useSearchParams();
  const current = path === "/admin" ? "/admin?section=" + (query.get("section") || "users") : path;
  function navItem(href: string, label: string, Icon: LucideIcon) {
    return <Link href={href} className={href === current ? "nav-item nav-item-active" : "nav-item"}
      aria-current={href === current ? "page" : undefined} onClick={close}>
      <Icon size={18} aria-hidden /><span>{label}</span>
    </Link>;
  }
  return <>
    <div className="nav-section-label">{t("Plateforme")}</div>
    <nav aria-label={t("Plateforme")}>
      {navItem("/", t("Vue d’ensemble"), LayoutDashboard)}
      {navItem("/admin?section=organizations", t("Établissements"), Building2)}
      {navItem("/admin?section=users", t("Utilisateurs"), Users)}
    </nav>
    <div className="nav-section-label">{t("Administration")}</div>
    <nav aria-label={t("Administration")}>
      {navItem("/admin?section=permissions", t("Rôles & privilèges"), KeyRound)}
      {navItem("/admin?section=departments", t("Départements"), Network)}
      {navItem("/admin?section=countries", t("Pays"), Globe2)}
      {navItem("/referentiels", t("Référentiels"), BookOpen)}
    </nav>
  </>;
}
