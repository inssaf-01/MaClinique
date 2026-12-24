"use client";

import { Bot, ChevronRight, CircleHelp, ExternalLink, MessageCircle, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import type { AuthSession } from "../auth-client";
import { useLanguage } from "../i18n";

type Guide = { title: string; description: string; href: string; permission?: string; steps: string[] };

const guides: Guide[] = [
  { title: "Ajouter un patient", description: "Créer une fiche patient complète et sécurisée.", href: "/patients?nouveau=1", permission: "patients:write", steps: ["Renseignez l’identité du patient.", "Ajoutez ses coordonnées et son identifiant.", "Enregistrez la fiche pour la retrouver dans les patients."] },
  { title: "Créer un rendez-vous", description: "Trouver un créneau et planifier la consultation.", href: "/agenda?nouveau=1", permission: "appointments:write", steps: ["Choisissez le patient et le médecin.", "Sélectionnez le jour et le créneau.", "Vérifiez le motif avant de confirmer."] },
  { title: "Ajouter un professionnel", description: "Créer un accès pour un membre de l’équipe.", href: "/admin?section=users", permission: "staff:write", steps: ["Choisissez le rôle et l’organisation.", "Renseignez la spécialité ou le service.", "Générez un mot de passe puis créez le compte."] },
  { title: "Rédiger une consultation", description: "Ouvrir un dossier et documenter la consultation.", href: "/consultations?nouveau=1", permission: "consultations:write", steps: ["Sélectionnez le patient.", "Complétez les observations et le diagnostic.", "Enregistrez le brouillon ou validez la consultation."] },
  { title: "Consulter un rendez-vous", description: "Voir ou modifier un rendez-vous existant.", href: "/agenda", permission: "appointments:read", steps: ["Recherchez le rendez-vous dans l’agenda.", "Ouvrez la ligne du rendez-vous.", "Modifiez les informations puis enregistrez."] },
  { title: "Planifier une opération", description: "Préparer une intervention et son équipe.", href: "/operations?nouveau=1", permission: "operations:write", steps: ["Sélectionnez le patient et le rendez-vous.", "Choisissez la salle, l’équipe et les horaires.", "Enregistrez la programmation de l’intervention."] },
  { title: "Consulter les opérations", description: "Retrouver un dossier opératoire et le modifier.", href: "/operations", permission: "operations:read", steps: ["Filtrez les interventions à venir ou passées.", "Ouvrez le dossier opératoire concerné.", "Consultez ou modifiez les informations autorisées."] },
  { title: "Gérer le stock", description: "Ajouter du matériel ou mettre à jour les quantités.", href: "/stocks?nouveau=1", permission: "stock:write", steps: ["Ajoutez le matériel et son unité.", "Indiquez le stock initial.", "Utilisez la fiche pour enregistrer les mouvements."] },
  { title: "Consulter les documents", description: "Retrouver un document lié à une consultation.", href: "/documents", permission: "consultations:read", steps: ["Recherchez le document ou le patient.", "Ouvrez la référence pour voir ses détails.", "Accédez à la consultation associée si nécessaire."] },
];

export function CareAssistant({ session }: { session: AuthSession | null }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<Guide | null>(null);
  const [query, setQuery] = useState("");
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const permissions = session?.user.permissions ?? [];
  const available = useMemo(() => guides.filter((guide) => session?.user.isPlatformAdmin || !guide.permission || permissions.includes(guide.permission)), [permissions, session?.user.isPlatformAdmin]);
  const currentContext = pathname === "/patients" ? "Vous êtes dans les patients." : pathname === "/agenda" ? "Vous êtes dans l’agenda." : pathname === "/operations" ? "Vous êtes dans les opérations." : pathname === "/stocks" ? "Vous êtes dans le stock." : pathname === "/consultations" ? "Vous êtes dans les consultations." : pathname === "/documents" ? "Vous êtes dans les documents." : "Je peux vous guider dans les actions disponibles.";
  const selectedRecord = searchParams.get("fiche") || searchParams.get("record");
  const contextualGuides = useMemo(() => {
    const route = pathname.replace("/", "");
    return [...available].sort((a, b) => {
      const aMatch = a.href.includes(`/${route}`) ? 0 : 1;
      const bMatch = b.href.includes(`/${route}`) ? 0 : 1;
      return aMatch - bMatch;
    });
  }, [available, pathname]);
  const filteredGuides = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) return contextualGuides;
    return contextualGuides.filter((guide) => `${t(guide.title)} ${t(guide.description)}`.toLocaleLowerCase().includes(normalized));
  }, [contextualGuides, query, t]);
  if (!session || !available.length) return null;

  return <div className="care-assistant">
    {open && <section className="care-assistant-panel" aria-label={t("Assistant MaClinique")}>
      <header><div className="care-assistant-title"><span><Bot size={17} /></span><div><strong>{t("Assistant MaClinique")}</strong><small>{t("Je vous guide selon vos accès")}</small></div></div><button type="button" className="care-assistant-close" onClick={() => setOpen(false)} aria-label={t("Fermer")}><X size={17} /></button></header>
      {!active ? <div className="care-assistant-content"><p className="care-assistant-context">{selectedRecord ? `${t(currentContext)} ${t("Un élément est ouvert : vous pouvez le consulter ou le modifier.")}` : t(currentContext)}</p><label className="care-assistant-search"><Search size={16} aria-hidden="true" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Rechercher une aide...")} aria-label={t("Rechercher dans l’aide")} /></label><p className="care-assistant-intro">{t("Actions recommandées")}</p>{filteredGuides.length ? filteredGuides.map((guide) => <div className="care-guide-card" key={guide.title}><button type="button" className="care-guide-main" onClick={() => setActive(guide)}><span><strong>{t(guide.title)}</strong><small>{t(guide.description)}</small></span><ChevronRight size={16} /></button><Link className="care-guide-open" href={guide.href} onClick={() => setOpen(false)}>{t("Ouvrir")}</Link></div>) : <p className="care-assistant-empty">{t("Aucune aide ne correspond à votre recherche.")}</p>}</div>
        : <div className="care-assistant-content"><button type="button" className="care-back-link" onClick={() => setActive(null)}>← {t("Toutes les actions")}</button><h3>{t(active.title)}</h3><p className="care-assistant-description">{t(active.description)}</p><ol className="care-steps">{active.steps.map((step) => <li key={step}>{t(step)}</li>)}</ol><Link className="primary-button care-start-button" href={active.href} onClick={() => setOpen(false)}>{t("Commencer") } <ExternalLink size={14} /></Link></div>}
    </section>}
    <button type="button" className={`care-assistant-trigger${open ? " is-open" : ""}`} onClick={() => { setOpen((value) => !value); setActive(null); setQuery(""); }} aria-label={t("Ouvrir l’assistant MaClinique")}><MessageCircle size={19} /><span>{t("Besoin d’aide ?")}</span><CircleHelp size={15} /></button>
  </div>;
}
