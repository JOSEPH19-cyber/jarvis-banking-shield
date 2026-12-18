import { Link } from 'react-router-dom';
import { Bell, Menu, Moon, Sun, UserCircle2 } from 'lucide-react';
import { api } from '@/api';
import { qk } from '@/api/queryKeys';
import { useScenarioQuery } from '@/hooks/useScenarioQuery';
import { useSimulation } from '@/features/simulation/SimulationProvider';
import { roleLabel, useRole, type Role } from '@/features/simulation/roles';
import { AgentStatusPill } from '@/components/jarvis/AgentStatusPill';
import { SimulationControls } from '@/components/jarvis/SimulationControls';
import { ConnectionDot, MockNotice } from '@/components/common/Misc';
import { simulationStatusLabel } from '@/utils/labels';
import { STAGES } from '@/mocks/stages';
import { useTheme } from '@/features/theme/ThemeProvider';

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const { connection, sim } = useSimulation();
  const { role, setRole } = useRole();
  const { theme, toggleTheme } = useTheme();
  const alerts = useScenarioQuery(qk.alerts, (s) => api.listAlerts(s));
  const unread = alerts.data?.filter((a) => !a.acknowledged).length ?? 0;

  return (
    <header className="sticky top-0 z-30 border-b border-panel-line bg-night/90 backdrop-blur">
      <div className="flex h-16 items-center gap-2 px-4 sm:gap-3 lg:px-6">
        <button type="button" onClick={onMenu} className="rounded-md p-2 text-ink-muted hover:bg-panel hover:text-ink lg:hidden" aria-label="Ouvrir le menu" aria-controls="sidebar">
          <Menu className="h-5 w-5" />
        </button>
        <AgentStatusPill />
        <div className="hidden min-w-0 items-center gap-3 md:flex">
          <ConnectionDot state={connection} />
          {sim?.scenarioId && (
            <span className="hidden truncate text-xs text-ink-muted xl:inline">
              {simulationStatusLabel[sim.status]} · {STAGES[sim.stageIndex] ?? ''} · <span className="font-mono">t+{sim.tick}s</span>
            </span>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <MockNotice compact className="hidden sm:inline-flex" />
          <div className="hidden sm:block">
            <SimulationControls />
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-md p-2 text-ink-muted hover:bg-panel hover:text-ink"
            aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
            title={theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
          >
            {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
          <Link to="/alerts" className="relative rounded-md p-2 text-ink-muted hover:bg-panel hover:text-ink" aria-label={`Alertes SOC : ${unread} non traitée${unread > 1 ? 's' : ''}`}>
            <Bell className="h-5 w-5" />
            {unread > 0 && (
              <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-critical px-1 font-mono text-[10px] font-semibold text-white">{unread}</span>
            )}
          </Link>
          <div className="flex items-center gap-1.5">
            <UserCircle2 className="hidden h-5 w-5 text-ink-muted sm:block" aria-hidden />
            <label htmlFor="role" className="sr-only">
              Rôle de l’utilisateur
            </label>
            <select
              id="role"
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              className="h-8 max-w-[9.5rem] rounded-lg border border-panel-line bg-panel px-2 text-xs text-ink sm:max-w-none"
            >
              {(Object.keys(roleLabel) as Role[]).map((r) => (
                <option key={r} value={r}>
                  {roleLabel[r]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </header>
  );
}
