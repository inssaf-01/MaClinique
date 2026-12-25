"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { getAuthSession, isPatientOnly } from "../auth-client";
import type { ClinicData } from "./model";
import { ClinicRuleError } from "./rules";
import { fetchClinicContext, fetchClinicContexts, persistClinicContext } from "./api-client";

type ClinicSession = {
  data: ClinicData;
  contexts: ClinicData[];
  save: (change: (data: ClinicData) => ClinicData) => string | null;
  flush: () => Promise<void>;
  reload: () => Promise<void>;
  storageUnavailable: boolean;
  loading: boolean;
  error: string | null;
};

export const emptyClinicData: ClinicData = {
  organization: { name: "", city: "", type: "CABINET", countryIds: [] },
  countries: [],
  medications: [],
  prescriptionParameters: [],
  bloodGroups: [],
  documentTypes: [], patientIdentifierTypes: [],
  doctors: [], nurses: [], departments: [], rooms: [], patients: [], medicalRecords: [], appointments: [],
    consultations: [], operations: [], inventory: [], stockMovements: [], documents: [], archivedPatients: [],
};

const ClinicContext = createContext<ClinicSession | null>(null);

export function ClinicProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [data, setData] = useState<ClinicData>(emptyClinicData);
  const [contexts, setContexts] = useState<ClinicData[]>([emptyClinicData]);
  const [storageUnavailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const currentData = useRef<ClinicData | null>(emptyClinicData);
  const pendingSave = useRef<Promise<void> | null>(null);
  const loadSequence = useRef(0);
  const lastScheduleRoute = useRef(pathname);
  const persistedData = useRef<ClinicData | null>(emptyClinicData);

  const loadContext = useCallback(async (showLoading = true) => {
    const sequence = ++loadSequence.current;
    if (showLoading) setLoading(true);
    await pendingSave.current?.catch(() => undefined);
    const previous = currentData.current;
    try {
      if (getAuthSession()?.user.isPlatformAdmin) {
        currentData.current = persistedData.current = emptyClinicData;
        setData(emptyClinicData);
        setContexts([emptyClinicData]);
        setError(null);
        return;
      }
      const remotes = await fetchClinicContexts();
      const currentOrganizationId = getAuthSession()?.user.organizationId;
      const remote = remotes.find((entry) => entry.organization.id === currentOrganizationId) ?? remotes[0] ?? await fetchClinicContext();
      if (loadSequence.current !== sequence || currentData.current !== previous) return;
      currentData.current = remote;
      persistedData.current = remote;
      setData(remote ?? emptyClinicData);
      setContexts(remotes.length ? remotes : (remote ? [remote] : [emptyClinicData]));
      if (showLoading) {
        setError(remote || isPatientOnly(getAuthSession()) ? null : "Connectez-vous avec un compte rattaché à un établissement pour afficher sa configuration.");
      }
    } catch {
      if (loadSequence.current === sequence) setError("Impossible de charger les données de l’établissement depuis le serveur.");
    } finally {
      if (loadSequence.current === sequence) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadContext();
    const onAuthChanged = () => { void loadContext(); };
    window.addEventListener("maclinique-auth-changed", onAuthChanged);
    return () => {
      loadSequence.current++;
      window.removeEventListener("maclinique-auth-changed", onAuthChanged);
    };
  }, [loadContext]);

  useEffect(() => {
    const previous = lastScheduleRoute.current;
    lastScheduleRoute.current = pathname;
    if (pathname !== "/agenda") return;
    if (pathname !== previous) void loadContext(false);
    const refreshOnFocus = () => { void loadContext(false); };
    window.addEventListener("focus", refreshOnFocus);
    return () => window.removeEventListener("focus", refreshOnFocus);
  }, [pathname, loadContext]);

  function save(change: (data: ClinicData) => ClinicData) {
    if (!currentData.current) return "Les données de l’établissement sont en cours de chargement.";

    const previous = currentData.current;
    let updated: ClinicData;
    try {
      updated = change(previous);
    } catch (error) {
      return error instanceof ClinicRuleError ? error.message : "L’enregistrement a échoué. Réessayez.";
    }

    currentData.current = updated;
    setData(updated);
    // Keep every in-memory organization context in sync with the edited one.
    // Availability views read `contexts`, while settings edits update `data`.
    setContexts((current) => current.map((entry) => entry.organization.id === updated.organization.id ? updated : entry));
    const previousCountryIds = previous.organization.countryIds ?? [];
    const countryIds = updated.organization.countryIds ?? [];
    const countriesChanged = countryIds.length !== previousCountryIds.length || countryIds.some((id) => !previousCountryIds.includes(id));
    const previousSave = pendingSave.current;
    const request = (previousSave ?? Promise.resolve())
      .catch(() => undefined)
      .then(async () => {
        await persistClinicContext(updated, persistedData.current ?? previous, countriesChanged);
        persistedData.current = updated;
      });
    pendingSave.current = request;
    void request.then(() => {
      if (pendingSave.current === request) pendingSave.current = null;
    }, (error: unknown) => {
      if (pendingSave.current === request) {
        pendingSave.current = null;
        void loadContext(false);
      }
      setError(error instanceof Error ? error.message : "La modification n’a pas pu être enregistrée dans PostgreSQL.");
    });
    return null;
  }

  async function flush() {
    await pendingSave.current;
  }

  return (
    <ClinicContext.Provider value={{ data, contexts, save, flush, reload: () => loadContext(false), storageUnavailable, loading, error }}>
      {children}
    </ClinicContext.Provider>
  );
}

export function useClinic() {
  return useContext(ClinicContext);
}
