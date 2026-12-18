import { useEffect, useRef } from 'react';
import cytoscape, { type Core, type ElementDefinition, type StylesheetStyle } from 'cytoscape';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import type { GraphData, GraphNode, RelationKind } from '@/types';
import { readColor, useTheme } from '@/features/theme/ThemeProvider';
import { computePositions } from './layout';

export interface ThreatGraphProps {
  data: GraphData;
  visibleRelations: Set<RelationKind>;
  showTransactions: boolean;
  showProtections: boolean;
  selectedId: string | null;
  onSelect: (node: GraphNode | null) => void;
  height?: number | string;
  interactive?: boolean;
}

interface GraphPalette {
  relation: Record<RelationKind, string>;
  risk: Record<string, string>;
  label: string;
  strong: string;
  signal: string;
  signalBorder: string;
  beneficiary: string;
  critical: string;
  jarvis: string;
  neutral: string;
}

/** Couleurs résolues depuis les variables CSS du thème courant (Cytoscape dessine sur un canvas). */
function readPalette(): GraphPalette {
  return {
    relation: {
      initiated: readColor('graph-edge'),
      paid_to: readColor('critical'),
      shares_signal: readColor('jarvis'),
      part_of: readColor('graph-edge-soft'),
      exposed_via: readColor('high'),
    },
    risk: { low: readColor('ok'), moderate: readColor('watch'), high: readColor('high'), critical: readColor('critical') },
    label: readColor('ink-muted'),
    strong: readColor('ink'),
    signal: readColor('graph-signal'),
    signalBorder: readColor('ink-faint'),
    beneficiary: readColor('graph-edge-soft'),
    critical: readColor('critical'),
    jarvis: readColor('jarvis'),
    neutral: readColor('ink-faint'),
  };
}

function buildStyle(p: GraphPalette): StylesheetStyle[] {
  return [
    {
      selector: 'node',
      style: {
        'background-color': 'data(color)',
        label: 'data(label)',
        color: p.label,
        'font-family': 'JetBrains Mono Variable, monospace',
        'font-size': 9,
        'text-valign': 'bottom',
        'text-margin-y': 4,
        width: 24,
        height: 24,
        'border-width': 0,
        'transition-property': 'background-color, border-width, border-color, width, height, opacity',
        'transition-duration': 400,
      },
    },
    { selector: 'node[kind = "campaign"]', style: { shape: 'round-octagon', width: 48, height: 48, 'font-size': 11, color: p.strong, 'font-weight': 600 } },
    { selector: 'node[kind = "signal"]', style: { shape: 'diamond', width: 22, height: 22, 'background-color': p.signal, 'border-width': 2, 'border-color': p.signalBorder, color: p.label } },
    { selector: 'node[kind = "beneficiary"]', style: { shape: 'round-rectangle', width: 28, height: 18, 'background-color': p.beneficiary, 'border-width': 1.5, 'border-color': p.critical } },
    { selector: 'node[kind = "transaction"]', style: { width: 10, height: 10, 'font-size': 7, label: '' } },
    { selector: 'node.protected', style: { 'border-width': 4, 'border-color': p.jarvis, 'border-opacity': 1 } },
    { selector: 'node:selected, node.selected', style: { 'overlay-color': p.strong, 'overlay-opacity': 0.12, 'overlay-padding': 8, color: p.strong } },
    { selector: 'node.fresh', style: { 'overlay-color': p.jarvis, 'overlay-opacity': 0.25, 'overlay-padding': 10 } },
    {
      selector: 'edge',
      style: {
        width: 1.4,
        'line-color': 'data(color)',
        'curve-style': 'straight',
        opacity: 0.75,
        'target-arrow-shape': 'none',
      },
    },
    { selector: 'edge[kind = "exposed_via"]', style: { 'line-style': 'dashed', 'line-dash-pattern': [6, 4], width: 1.6 } },
    { selector: 'edge[kind = "paid_to"]', style: { 'target-arrow-shape': 'triangle', 'target-arrow-color': p.critical, 'arrow-scale': 0.7 } },
    { selector: 'edge[kind = "shares_signal"]', style: { width: 1.8 } },
    { selector: '.hidden', style: { display: 'none' } },
  ];
}

function nodeColor(n: GraphNode, p: GraphPalette): string {
  if (n.kind === 'campaign') return p.critical;
  if (n.kind === 'signal') return p.signal;
  if (n.kind === 'beneficiary') return p.beneficiary;
  return n.riskLevel ? p.risk[n.riskLevel] : p.neutral;
}

/** Graphe interactif des menaces. Les éléments sont ajoutés de façon incrémentale et animée à chaque mise à jour. */
export function ThreatGraph({ data, visibleRelations, showTransactions, showProtections, selectedId, onSelect, height = 520, interactive = true }: ThreatGraphProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const nodesRef = useRef<GraphNode[]>([]);
  nodesRef.current = data.nodes;
  const campaignRef = useRef<string | null>(null);
  const fitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { theme } = useTheme();
  const paletteRef = useRef<GraphPalette | null>(null);
  if (!paletteRef.current) paletteRef.current = readPalette();
  useEffect(() => () => {
    if (fitTimer.current) clearTimeout(fitTimer.current);
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;
    const cy = cytoscape({
      container: containerRef.current,
      style: buildStyle(paletteRef.current ?? readPalette()),
      minZoom: 0.25,
      maxZoom: 3,
      wheelSensitivity: 0.25,
      userZoomingEnabled: interactive,
      userPanningEnabled: interactive,
      boxSelectionEnabled: false,
      autoungrabify: true,
    });
    cy.on('tap', 'node', (e) => {
      const n = nodesRef.current.find((x) => x.id === e.target.id()) ?? null;
      onSelectRef.current(n);
    });
    cy.on('tap', (e) => {
      if (e.target === cy) onSelectRef.current(null);
    });
    cyRef.current = cy;
    campaignRef.current = null;
    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [interactive]);

  // Synchronisation incrémentale des éléments
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    const campaignChanged = campaignRef.current !== data.campaignId;
    if (campaignChanged) {
      cy.elements().remove();
      campaignRef.current = data.campaignId;
    }
    const positions = computePositions(data);
    const wanted = new Set<string>();
    const added: ElementDefinition[] = [];

    data.nodes.forEach((n) => {
      wanted.add(n.id);
      const d = { id: n.id, label: n.label, kind: n.kind, color: nodeColor(n, paletteRef.current ?? readPalette()) };
      const existing = cy.getElementById(n.id);
      if (existing.nonempty()) {
        existing.data(d);
        existing.toggleClass('protected', showProtections && n.protected);
      } else {
        added.push({ group: 'nodes', data: d, position: campaignChanged ? positions[n.id] : { x: 0, y: 0 }, classes: showProtections && n.protected ? 'protected' : '' });
      }
    });
    data.relations.forEach((r) => {
      wanted.add(r.id);
      if (cy.getElementById(r.id).empty()) {
        added.push({ group: 'edges', data: { id: r.id, source: r.source, target: r.target, kind: r.kind, color: (paletteRef.current ?? readPalette()).relation[r.kind] } });
      }
    });
    cy.elements().forEach((el) => {
      if (!wanted.has(el.id())) el.remove();
    });

    if (added.length) {
      const els = cy.add(added);
      if (!campaignChanged) {
        els.nodes().forEach((n) => {
          n.style('opacity', 0);
          n.addClass('fresh');
          n.animate({ style: { opacity: 1 } }, { duration: 500 });
          setTimeout(() => {
            if (!cy.destroyed()) n.removeClass('fresh');
          }, 1400);
        });
        els.edges().forEach((e) => {
          e.style('opacity', 0);
          e.animate({ style: { opacity: 0.75 } }, { duration: 700 });
        });
      }
    }
    // Repositionne en douceur (les anneaux se réorganisent quand de nouveaux nœuds apparaissent)
    cy.nodes().forEach((n) => {
      const p = positions[n.id()];
      if (!p) return;
      if (campaignChanged) n.position(p);
      else n.animate({ position: p }, { duration: 600, easing: 'ease-in-out-cubic' });
    });
    // Recentrage différé : attend que les ajouts successifs se stabilisent
    if (campaignChanged || added.some((a) => a.group === 'nodes')) {
      if (fitTimer.current) clearTimeout(fitTimer.current);
      fitTimer.current = setTimeout(() => {
        if (cyRef.current === cy && !cy.destroyed()) cy.animate({ fit: { eles: cy.elements(), padding: 30 } } as never, { duration: 400 });
      }, campaignChanged ? 50 : 700);
    }
  }, [data, showProtections]);

  // Changement de thème : recalcule les couleurs du canvas
  useEffect(() => {
    const p = readPalette();
    const changed = paletteRef.current && JSON.stringify(paletteRef.current) !== JSON.stringify(p);
    paletteRef.current = p;
    const cy = cyRef.current;
    if (!cy || !changed) return;
    cy.batch(() => {
      cy.style(buildStyle(p));
      cy.nodes().forEach((el) => {
        const n = nodesRef.current.find((x) => x.id === el.id());
        if (n) el.data('color', nodeColor(n, p));
      });
      cy.edges().forEach((el) => {
        el.data('color', p.relation[el.data('kind') as RelationKind]);
      });
    });
  }, [theme]);

  // Filtres d'affichage
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.batch(() => {
      cy.nodes('[kind = "transaction"]').toggleClass('hidden', !showTransactions);
      cy.edges().forEach((e) => {
        const kind = e.data('kind') as RelationKind;
        const hiddenTx = !showTransactions && (kind === 'initiated' || kind === 'paid_to');
        e.toggleClass('hidden', !visibleRelations.has(kind) || hiddenTx);
      });
    });
  }, [visibleRelations, showTransactions, data]);

  // Sélection
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().removeClass('selected');
    if (selectedId) cy.getElementById(selectedId).addClass('selected');
  }, [selectedId, data]);

  const zoom = (f: number) => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.animate({ zoom: { level: cy.zoom() * f, position: { x: cy.width() / 2, y: cy.height() / 2 } } } as never, { duration: 200 });
  };

  return (
    <div className="relative overflow-hidden rounded-lg border border-panel-line bg-[radial-gradient(ellipse_at_center,rgb(var(--c-graph-glow))_0%,rgb(var(--c-night))_70%)]" style={{ height }}>
      <div ref={containerRef} className="absolute inset-0" aria-hidden="true" />
      {interactive && (
        <div className="absolute right-2 top-2 flex flex-col gap-1">
          {[
            { label: 'Zoom avant', icon: <ZoomIn className="h-4 w-4" />, fn: () => zoom(1.25) },
            { label: 'Zoom arrière', icon: <ZoomOut className="h-4 w-4" />, fn: () => zoom(0.8) },
            { label: 'Recentrer le graphe', icon: <Maximize2 className="h-4 w-4" />, fn: () => cyRef.current?.fit(undefined, 30) },
          ].map((b) => (
            <button key={b.label} type="button" onClick={b.fn} aria-label={b.label} title={b.label} className="grid h-8 w-8 place-items-center rounded-md border border-panel-line bg-panel/90 text-ink-muted hover:text-ink">
              {b.icon}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
