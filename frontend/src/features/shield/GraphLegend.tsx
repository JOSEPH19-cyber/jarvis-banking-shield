import { riskColor } from '@/utils/labels';

const items = [
  { label: 'Sans risque particulier', color: riskColor.low },
  { label: 'Sous surveillance', color: riskColor.moderate },
  { label: 'Exposé', color: riskColor.high },
  { label: 'Incident critique', color: riskColor.critical },
];

/** Légende : la couleur porte le risque, le contour cyan porte la protection (deux informations distinctes). */
export function GraphLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-muted">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full" style={{ background: i.color }} aria-hidden />
          {i.label}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-3 rounded-full border-[3px] border-jarvis bg-panel-line" aria-hidden />
        Protection préventive active
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-3 rotate-45 border-2 border-ink-faint bg-panel-line" aria-hidden />
        Signal commun
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-4 rounded-sm border border-critical bg-graph-edge-soft" aria-hidden />
        Bénéficiaire
      </span>
      <span className="flex items-center gap-1.5">
        <span className="w-5 border-t-2 border-dashed border-high" aria-hidden />
        Lien d’exposition
      </span>
    </div>
  );
}
