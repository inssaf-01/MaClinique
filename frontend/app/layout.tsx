import type { Metadata } from "next";
import "./globals.css";
import "./clinique/clinic.css";
import { ClinicProvider } from "./clinique/clinic-provider";
import { ClinicShell } from "./clinique/shell";
import { LanguageProvider } from "./i18n";
import { Suspense } from "react";

export const metadata: Metadata = {
  title: { default: "MaClinique · Tableau de bord", template: "%s · MaClinique" },
  description: "Gestion des patients, rendez-vous et consultations pour les établissements médicaux.",
  icons: { icon: "/icon.svg", shortcut: "/icon.svg", apple: "/icon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr">
      <body>
        <LanguageProvider><ClinicProvider><Suspense fallback={null}><ClinicShell>{children}</ClinicShell></Suspense></ClinicProvider></LanguageProvider>
      </body>
    </html>
  );
}

