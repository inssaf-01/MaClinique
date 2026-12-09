"use client";

import {
  Activity, BookOpen, CalendarDays, ChevronRight, ClipboardList, FileText, FlaskConical, LayoutDashboard,
  LogOut, Menu, Package, Settings2, ShieldCheck, Stethoscope, UserRound, Users, X, type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useClinic } from "./clinic-provider";
import { clinicSections, isClinicSection } from "./navigation";
import { clearAuthSession, getAuthSession, type AuthSession } from "../auth-client";

export function ClinicShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const clinic = useClinic();
  const organization = clinic?.data.organization;
  const [session, setSession] = useState<AuthSession | null>(null);
  const isPlatformAdmin = session?.user.isPlatformAdmin ?? false;

  useEffect(() => {
    const refreshSession = () => setSession(getAuthSession());
    refreshSession();
    window.addEventListener("maclinique-auth-changed", refreshSession);
    return () => window.removeEventListener("maclinique-auth-changed", refreshSession);
  }, []);

  function logout() {
    void fetch(`${(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "")}/auth/logout`, { method: "POST", credentials: "include" });
    clearAuthSession();
    setSession(null);
    window.location.assign("/login");
  }
  const section = pathname.split("/")[1];
  const currentTitle = pathname === "/referentiels" ? "Référentiels" : isClinicSection(section) ? clinicSections[section] : "Tableau de bord";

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
      <a className="skip-link" href="#contenu">Aller au contenu</a>
      {sidebarOpen && <button type="button" className="sidebar-backdrop" aria-label="Fermer la navigation" onClick={() => setSidebarOpen(false)} />}
      <aside id="navigation" className={`sidebar${sidebarOpen ? " sidebar-open" : ""}`}>
        <Link href="/" className="brand-link" aria-label="Accueil MaClinique" onClick={() => setSidebarOpen(false)}>
          <span className="brand-mark"><Activity size={21} strokeWidth={2.8} /></span>
          <span className="brand-copy"><strong>MaClinique</strong></span>
        </Link>
        <button type="button" className="sidebar-close" aria-label="Fermer le menu" onClick={() => setSidebarOpen(false)}><X size={19} /></button>

        {isPlatformAdmin && <>
          <div className="nav-section-label">Plateforme</div>
          <nav aria-label="Plateforme">
            {navItem("/admin", "Administration", ShieldCheck)}
            {navItem("/referentiels", "Référentiels", BookOpen)}
          </nav>
        </>}

        {!isPlatformAdmin && <>
          <div className="nav-section-label">Vue d’ensemble</div>
          <nav aria-label="Vue d’ensemble">
            {navItem("/", "Tableau de bord", LayoutDashboard)}
            {navItem("/agenda", clinicSections.agenda, CalendarDays)}
            {navItem("/patients", clinicSections.patients, Users)}
            {navItem("/consultations", clinicSections.consultations, ClipboardList)}
          </nav>

          <div className="nav-section-label">Établissement</div>
          <nav aria-label="Établissement">
            {navItem("/operations", clinicSections.operations, Stethoscope)}
            {navItem("/stocks", clinicSections.stocks, Package)}
            {navItem("/documents", clinicSections.documents, FileText)}
          </nav>
        </>}

        <div className="sidebar-bottom">
          {!isPlatformAdmin && navItem("/admin", "Administration", ShieldCheck)}
          {!isPlatformAdmin && navItem("/parametres", "Configuration établissement", Settings2)}
          {session && <div className="sidebar-profile">
            <span className="sidebar-profile-avatar"><UserRound size={16} /></span>
            <span className="sidebar-profile-copy"><strong>{session.user.name}</strong><small>{session.user.isPlatformAdmin ? "Administrateur plateforme" : session.user.roles.map((role) => role === "DOCTOR" ? "Médecin" : role === "ADMIN" ? "Administrateur organisation" : role === "NURSE" ? "Infirmier" : role).join(" · ") || "Utilisateur"}</small></span>
            <button type="button" className="logout-button" onClick={logout} aria-label="Se déconnecter" title="Se déconnecter"><LogOut size={16} /></button>
          </div>}
        </div>
      </aside>

      <div className="content-shell">
        <header className="topbar">
          <button type="button" className="mobile-menu" aria-label="Ouvrir le menu" aria-controls="navigation" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(true)}><Menu size={21} /></button>
          <div className="breadcrumb"><span>{organization?.name ?? "MaClinique"}</span><ChevronRight size={14} /><b>{currentTitle}</b></div>
          <span className="demo-label"><FlaskConical size={14} /> Données en direct</span>
        </header>
        <main id="contenu" className="page-content" tabIndex={-1}>
          {clinic?.storageUnavailable && <p className="form-notice" role="status">Le navigateur conserve les modifications en mémoire jusqu’au prochain rechargement.</p>}
          {children}
        </main>
      </div>
    </>
  );
}
