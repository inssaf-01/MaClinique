"use client";

import { useLanguage, type Language } from "../i18n";
import { SelectMenu } from "./components";

const languageOptions = [
  {
    value: "fr",
    label: "Français",
    icon: (
      <svg className="language-flag" viewBox="0 0 3 2" aria-hidden="true">
        <path fill="#002395" d="M0 0h1v2H0z" />
        <path fill="#fff" d="M1 0h1v2H1z" />
        <path fill="#ED2939" d="M2 0h1v2H2z" />
      </svg>
    ),
  },
  {
    value: "en",
    label: "English",
    icon: (
      <svg className="language-flag" viewBox="0 0 60 30" preserveAspectRatio="none" aria-hidden="true">
        <path fill="#012169" d="M0 0h60v30H0z" />
        <path stroke="#fff" strokeWidth="6" d="M0 0l60 30M60 0L0 30" />
        <path fill="#C8102E" d="M0 0v2.24L25.53 15H30zM60 0h-4.47L30 12.76V15zM60 30v-2.24L34.47 15H30zM0 30h4.47L30 17.24V15z" />
        <path fill="#fff" d="M25 0h10v30H25zM0 10h60v10H0z" />
        <path fill="#C8102E" d="M27 0h6v30h-6zM0 12h60v6H0z" />
      </svg>
    ),
  },
];

export function LanguagePicker({ className = "" }: { className?: string }) {
  const { language, setLanguage } = useLanguage();

  return (
    <div className={className ? `language-picker ${className}` : "language-picker"}>
      <SelectMenu
        className="language-select"
        value={language}
        onChange={(value) => setLanguage(value as Language)}
        ariaLabel="Langue"
        options={languageOptions}
      />
    </div>
  );
}
