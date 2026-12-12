import { Role } from '@prisma/client';

/** Har bir so'rovda guard tomonidan req.user ga yoziladigan foydalanuvchi */
export interface AuthUser {
  id: string;
  name: string;
  // Phase 2: still string ('' when the account has no email yet — creation
  // flows always set one until Phase 3 makes email optional at the DTO level).
  // The DB column is nullable since Phase 1; Phase 3 widens this type.
  email: string;
  role: Role;
  /** Phase 2 (§6.4): tenant fields from the DB-loaded user row. */
  username: string;
  centerId: string | null;
  mustChangePassword: boolean;
  /** true for the platform owner (role super_admin), acting or not. */
  isPlatform: boolean;
  /** Set only when a super_admin acts on a center via X-Acting-Center. */
  actingCenterId: string | null;
  studentProfile: {
    userId: string;
    groupId: string | null;
    isApproved: boolean;
    currentPoints: number;
  } | null;
}
