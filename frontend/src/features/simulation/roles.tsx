import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

export type Role = 'soc_analyst' | 'security_manager' | 'admin';

export const roleLabel: Record<Role, string> = {
  soc_analyst: 'Analyste SOC',
  security_manager: 'Responsable de sécurité',
  admin: 'Administrateur',
};

export type Permission = 'approve_decisions' | 'control_simulation' | 'change_settings' | 'ack_alerts';

/** Modèle cible des permissions — l'autorisation réelle devra être appliquée par le backend. */
const matrix: Record<Role, Permission[]> = {
  soc_analyst: ['ack_alerts'],
  security_manager: ['approve_decisions', 'control_simulation', 'ack_alerts'],
  admin: ['control_simulation', 'change_settings', 'ack_alerts'],
};

interface RoleCtx {
  role: Role;
  setRole: (r: Role) => void;
  can: (p: Permission) => boolean;
}

const Ctx = createContext<RoleCtx | null>(null);
const KEY = 'jarvis.role';

function initialRole(): Role {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'soc_analyst' || v === 'security_manager' || v === 'admin') return v;
  } catch {
    /* ignore */
  }
  return 'security_manager';
}

export function RoleProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<Role>(initialRole);
  const value = useMemo<RoleCtx>(
    () => ({
      role,
      setRole: (r) => {
        setRoleState(r);
        try {
          localStorage.setItem(KEY, r);
        } catch {
          /* ignore */
        }
      },
      can: (p) => matrix[role].includes(p),
    }),
    [role],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRole() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useRole doit être utilisé dans RoleProvider');
  return v;
}
