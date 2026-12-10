"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { ClinicData } from "./model";
import { ClinicRuleError } from "./rules";
import { fetchClinicContext, persistClinicContext } from "./api-client";

type ClinicSession = {
  data: ClinicData;
  save: (change: (data: ClinicData) => ClinicData) => string | null;
  flush: () => Promise<void>;
  storageUnavailable: boolean;
  loading: boolean;
  error: string | null;
};

export const emptyClinicData: ClinicData = {
  organization: { name: "", city: "", type: "CABINET" },
  doctors: [], nurses: [], departments: [], rooms: [], patients: [], medicalRecords: [], appointments: [],
    consultations: [], operations: [], inventory: [], stockMovements: [], documents: [], archivedPatients: [],
};

const ClinicContext = createContext<ClinicSession | null>(null);

export function ClinicProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<ClinicData>(emptyClinicData);
  const [storageUnavailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const currentData = useRef<ClinicData | null>(emptyClinicData);
  const pendingSave = useRef<Promise<void> | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadContext() {
      setLoading(true);
      setError(null);
      try {
        const remote = await fetchClinicContext();
        if (cancelled) return;
        if (!remote) {
          currentData.current = null;
          setData(emptyClinicData);
          setError("Connectez-vous avec un compte rattaché à un établissement pour afficher sa configuration.");
          return;
        }
        currentData.current = remote;
        setData(remote);
      } catch {
        if (!cancelled) setError("Impossible de charger les données de l’établissement depuis le serveur.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadContext();
    const onAuthChanged = () => { void loadContext(); };
    window.addEventListener("maclinique-auth-changed", onAuthChanged);
    return () => {
      cancelled = true;
      window.removeEventListener("maclinique-auth-changed", onAuthChanged);
    };
  }, []);

  function save(change: (data: ClinicData) => ClinicData) {
    if (!currentData.current) return "Les données de l’établissement sont en cours de chargement.";

    let updated: ClinicData;
    try {
      updated = change(currentData.current);
    } catch (error) {
      return error instanceof ClinicRuleError ? error.message : "L’enregistrement a échoué. Réessayez.";
    }

    currentData.current = updated;
    setData(updated);
    pendingSave.current = persistClinicContext(updated).catch((error) => {
      setError("La modification n’a pas pu être enregistrée dans PostgreSQL.");
      throw error;
    }).finally(() => { pendingSave.current = null; });
    return null;
  }

  async function flush() {
    await pendingSave.current;
  }

  return (
    <ClinicContext.Provider value={{ data, save, flush, storageUnavailable, loading, error }}>
      {children}
    </ClinicContext.Provider>
  );
}

export function useClinic() {
  return useContext(ClinicContext);
}
