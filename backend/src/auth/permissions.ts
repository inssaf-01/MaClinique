export const permissions = {
  PATIENTS_READ: "patients:read",
  PATIENTS_WRITE: "patients:write",
  APPOINTMENTS_READ: "appointments:read",
  APPOINTMENTS_WRITE: "appointments:write",
  CONSULTATIONS_READ: "consultations:read",
  CONSULTATIONS_WRITE: "consultations:write",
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

const rolePermissions: Record<string, Permission[]> = {
  ADMIN: Object.values(permissions),
  DOCTOR: [permissions.PATIENTS_READ, permissions.PATIENTS_WRITE, permissions.APPOINTMENTS_READ, permissions.APPOINTMENTS_WRITE, permissions.CONSULTATIONS_READ, permissions.CONSULTATIONS_WRITE, permissions.PRESCRIPTIONS_WRITE, permissions.OPERATIONS_READ, permissions.OPERATIONS_WRITE, permissions.STOCK_READ],
  NURSE: [permissions.PATIENTS_READ, permissions.APPOINTMENTS_READ, permissions.CONSULTATIONS_READ, permissions.OPERATIONS_READ, permissions.OPERATIONS_WRITE, permissions.STOCK_READ, permissions.STOCK_WRITE],
  SECRETARY: [permissions.PATIENTS_READ, permissions.PATIENTS_WRITE, permissions.APPOINTMENTS_READ, permissions.APPOINTMENTS_WRITE, permissions.STOCK_READ],
  PATIENT: [permissions.APPOINTMENTS_READ, permissions.CONSULTATIONS_READ],
};

export function permissionsForRoles(roles: string[]) {
  return [...new Set(roles.flatMap((role) => rolePermissions[role] ?? []))];
}
