'use client';
import { createContext, useContext } from 'react';

/**
 * Administration shares the game's lock with Dashboard: while another action
 * runs it is `locked`, and its own unsaved work reports through `onLockChange`.
 * Dashboard provides it; only the /admin page includes the admin code itself.
 */
export type AdminLocks = { locked: boolean; onLockChange: (locked: boolean) => void };
export const AdminLocksContext = createContext<AdminLocks | null>(null);
export function useAdminLocks(): AdminLocks {
  const locks = useContext(AdminLocksContext);
  if (!locks) throw new Error('Administration must be shown inside the game dashboard.');
  return locks;
}
