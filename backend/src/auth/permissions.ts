export const permissions = {
  PATIENTS_READ: "patients:read",
  PATIENTS_WRITE: "patients:write",
  APPOINTMENTS_READ: "appointments:read",
  APPOINTMENTS_WRITE: "appointments:write",
  CONSULTATIONS_READ: "consultations:read",
  CONSULTATIONS_WRITE: "consultations:write",
  DOCUMENTS_READ: "documents:read",
  DOCUMENTS_WRITE: "documents:write",
  PRESCRIPTIONS_WRITE: "prescriptions:write",
  OPERATIONS_READ: "operations:read",
  OPERATIONS_WRITE: "operations:write",
  STOCK_READ: "stock:read",
  STOCK_WRITE: "stock:write",
  STAFF_READ: "staff:read",
  STAFF_WRITE: "staff:write",
  ORGANIZATION_SETTINGS: "organization:settings",
} as const;

// Les permissions peuvent être ajoutées depuis l’administration plateforme.
export type Permission = string;

export const permissionCatalog = Object.entries(permissions).map(([name, code]) => ({ code, label: name.toLowerCase().replaceAll("_", " "), description: `Autorise l’action ${code}.` }));

