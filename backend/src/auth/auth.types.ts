import type { Permission } from "./permissions";
export type AuthUser = { userId: string; organizationId: string; doctorId: string | null; nurseId?: string | null; roles: string[]; permissions: Permission[]; isPlatformAdmin: boolean; authVersion: number };
