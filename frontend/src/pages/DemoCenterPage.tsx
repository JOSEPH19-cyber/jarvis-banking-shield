import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FlaskConical, Gauge, Pause, Play, PlusCircle, RotateCcw, StepForward } from 'lucide-react';
import { api, DATA_MODE, errorMessage } from '@/api';
import { mockBackend } from '@/mocks/engine';
import { useSimulation } from '@/features/simulation/SimulationProvider';
import { useRole } from '@/features/simulation/roles';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/common/Card';
import { Button } from '@/components/common/Button';
import { Field, TextInput, Toggle } from '@/components/common/Fields';
import { ConnectionDot, MockNotice, Mono } from '@/components/common/Misc';
import { Badge } from '@/components/common/Badge';
import { StageProgress } from '@/components/jarvis/StageProgress';
import type { ScenarioType } from '@/types';
import { scenarioDescription, scenarioLabel, simulationStatusLabel } from '@/utils/labels';
import { cx } from '@/utils/format';

const SCENARIOS: ScenarioType[] = ['coordinated_fraud', 'benign_similarity', 'protection_expiry', 'ai_unavailable'];
const SPEEDS = [0.5, 1, 2, 4];

export default function DemoCenterPage() {
  const { sim, control, controlPending, createScenario, createPending, connection } = useSimulation();
  const { can } = useRole();
  const allowed = can('control_simulation');
  const [type, setType] = useState<ScenarioType>(sim?.scenarioType ?? 'coordinated_fraud');
  const [accounts, setAccounts] = useState(1000);
  const [tps, setTps] = useState(6);
  const [seed, setSeed] = useState(2026);
  const [error, setError] = useState<string | null>(null);
  const [mockCfg, setMockCfg] = useState({ ...mockBackend.config });

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const updateMock = (patch: Partial<typeof mockCfg>) => {
    Object.assign(mockBackend.config, patch);
    setMockCfg({ ...mockBackend.config });
  };

  const progress = sim && sim.totalTicks ? Math.min(100, (sim.tick / sim.totalTicks) * 100) : 0;
  const status = sim?.status ?? 'idle';
  const noScenario = !sim?.scenarioId;

  return (
    <>
      <PageHeader
        eyebrow="Évaluation"
        title="Centre de démonstration"
        description="Pilotez la présentation devant le jury : choix du scénario, lecture, vitesse et rejeu."
        actions={<MockNotice compact />}
      />
      {!allowed && (
        <p className="mb-4 rounded-lg border border-watch/30 bg-watch-soft px-3 py-2 text-sm text-watch" role="note">
          Votre rôle (Analyste SOC) permet de consulter la démonstration, pas de la piloter. Changez de rôle dans l'en-tête.
        </p>
      )}
      {error && (
        <p role="alert" className="mb-4 rounded-lg border border-critical/40 bg-critical-soft px-3 py-2 text-sm text-critical-ink">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="1. Créer un scénario" subtitle="Sélectionnez un scénario puis créez l'environnement bancaire simulé">
          <fieldset>
            <legend className="sr-only">Scénario</legend>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {SCENARIOS.map((s, i) => (
                <label
                  key={s}
                  className={cx(
                    'flex cursor-pointer gap-3 rounded-lg border p-3 transition-colors',
                    type === s ? 'border-jarvis/60 bg-jarvis-soft' : 'border-panel-line hover:border-ink-faint',
                  )}
                >
                  <input type="radio" name="scenario" value={s} checked={type === s} onChange={() => setType(s)} className="mt-1 accent-jarvis" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">
                      {i + 1}. {scenarioLabel[s]}
                    </span>
                    <span className="mt-0.5 block text-xs text-ink-muted">{scenarioDescription[s]}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Nombre de comptes" htmlFor="demo-accounts">
              <TextInput id="demo-accounts" type="number" min={100} max={5000} step={100} value={accounts} onChange={(e) => setAccounts(Number(e.target.value))} />
            </Field>
            <Field label="Transactions par seconde" htmlFor="demo-tps">
              <TextInput id="demo-tps" type="number" min={1} max={30} value={tps} onChange={(e) => setTps(Number(e.target.value))} />
            </Field>
            <Field label="Graine (rejeu reproductible)" htmlFor="demo-seed">
              <TextInput id="demo-seed" type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value))} />
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="primary"
              icon={<PlusCircle className="h-4 w-4" />}
              loading={createPending}
              disabled={!allowed}
              onClick={() => run(() => createScenario({ type, accounts: Math.max(100, Math.min(5000, accounts || 1000)), txPerTick: Math.max(1, Math.min(30, tps || 6)), seed: seed || 1 }))}
            >
              Créer le scénario
            </Button>
            <span className="self-center text-xs text-ink-muted">
              {DATA_MODE === 'api' ? 'POST /scenarios sur le backend FastAPI' : 'Création dans le simulateur local'}
            </span>
          </div>
        </Card>

        <Card title="2. Piloter la simulation" subtitle={sim?.scenarioId ? <>Scénario <Mono>{sim.scenarioId}</Mono></> : 'Aucun scénario créé'}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={status === 'running' ? 'jarvis' : status === 'paused' ? 'watch' : status === 'finished' ? 'ok' : 'neutral'} dot>
              {simulationStatusLabel[status]}
            </Badge>
            {sim?.scenarioType && <Badge>{scenarioLabel[sim.scenarioType]}</Badge>}
            <ConnectionDot state={connection} />
          </div>
          <div className="mt-4" aria-label="Progression du scénario">
            <div className="h-2 overflow-hidden rounded-full bg-panel-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
              <div className="h-full rounded-full bg-jarvis transition-[width] duration-500" style={{ width: `${progress}%` }} />
            </div>
            <p className="mt-1 font-mono text-xs text-ink-muted">
              t+{sim?.tick ?? 0}s / {sim?.totalTicks ?? 0}s · séquence {sim?.lastSeq ?? 0}
            </p>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button variant="primary" icon={<Play className="h-4 w-4" />} disabled={!allowed || noScenario || status === 'running' || status === 'paused'} loading={controlPending} onClick={() => run(() => control({ action: 'start' }))}>
              Démarrer
            </Button>
            <Button icon={<Pause className="h-4 w-4" />} disabled={!allowed || status !== 'running'} onClick={() => run(() => control({ action: 'pause' }))}>
              Pause
            </Button>
            <Button icon={<StepForward className="h-4 w-4" />} disabled={!allowed || status !== 'paused'} onClick={() => run(() => control({ action: 'resume' }))}>
              Reprendre
            </Button>
            <Button icon={<RotateCcw className="h-4 w-4" />} disabled={!allowed || noScenario} onClick={() => run(() => control({ action: 'reset' }))}>
              Réinitialiser
            </Button>
          </div>
          <div className="mt-5">
            <p id="speed-label" className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-ink-muted">
              <Gauge className="h-3.5 w-3.5" aria-hidden /> Vitesse de lecture
            </p>
            <div role="radiogroup" aria-labelledby="speed-label" className="grid grid-cols-4 gap-1 rounded-lg border border-panel-line bg-night p-1">
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={sim?.speed === s}
                  disabled={!allowed || noScenario}
                  onClick={() => run(() => control({ action: 'speed', speed: s }))}
                  className={cx('rounded-md py-1.5 font-mono text-sm transition-colors disabled:opacity-50', sim?.speed === s ? 'bg-primary text-on-primary' : 'text-ink-muted hover:text-ink')}
                >
                  ×{String(s).replace('.', ',')}
                </button>
              ))}
            </div>
          </div>
        </Card>
      </div>

      <Card className="mt-5" title="3. Déroulé et résultats">
        <StageProgress stageIndex={sim?.stageIndex ?? 0} active={status === 'running' || status === 'paused'} />
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          <Link to="/shield" className="text-jarvis hover:underline">Suivre sur Predictive Shield</Link>
          <Link to="/jarvis" className="text-jarvis hover:underline">Centre de commandement</Link>
          <Link to="/performance" className="text-jarvis hover:underline">
            Consulter les résultats {status !== 'finished' && <span className="text-ink-faint">(à la fin du scénario)</span>}
          </Link>
        </div>
      </Card>

      {DATA_MODE === 'mock' && (
        <Card className="mt-5" title={<span className="flex items-center gap-2"><FlaskConical className="h-4 w-4 text-watch" aria-hidden /> Robustesse (mode Mock)</span>} subtitle="Injectez des aléas pour démontrer les états de chargement, d'erreur et de reconnexion">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Toggle id="mock-latency" label="Latence réseau simulée" description="120 à 380 ms par requête" checked={mockCfg.latency} onChange={(v) => updateMock({ latency: v })} />
            <Toggle id="mock-errors" label="Erreurs serveur (15 %)" description="Réponses 503 aléatoires" checked={mockCfg.errorRate > 0} onChange={(v) => updateMock({ errorRate: v ? 0.15 : 0 })} />
            <Toggle id="mock-drops" label="Coupures du flux SSE" description="Reprise automatique avec ?after=" checked={mockCfg.networkDrops} onChange={(v) => updateMock({ networkDrops: v })} />
          </div>
        </Card>
      )}
      {DATA_MODE === 'api' && <p className="mt-4 text-xs text-ink-muted">La disponibilité effective de chaque commande dépend de son implémentation côté backend ({api.origin}).</p>}
    </>
  );
}
