import type { GraphData } from '@/types';

type Pos = { x: number; y: number };

/**
 * Disposition concentrique déterministe : campagne au centre, signaux et
 * bénéficiaires au premier anneau, comptes touchés et leurs transactions au
 * second, comptes exposés à l'extérieur. Stable d'une mise à jour à l'autre
 * pour que les animations restent lisibles.
 */
export function computePositions(g: GraphData): Record<string, Pos> {
  const pos: Record<string, Pos> = {};
  const partOf = new Set(g.relations.filter((r) => r.kind === 'part_of').map((r) => r.source));
  const byKind = (k: string) => g.nodes.filter((n) => n.kind === k).sort((a, b) => a.addedSeq - b.addedSeq);

  const ring = (ids: string[], r: number, offset = -Math.PI / 2) => {
    ids.forEach((id, i) => {
      const a = offset + (i / Math.max(1, ids.length)) * Math.PI * 2;
      pos[id] = { x: Math.cos(a) * r, y: Math.sin(a) * r };
    });
  };

  byKind('campaign').forEach((n) => (pos[n.id] = { x: 0, y: 0 }));
  const inner = [...byKind('signal'), ...byKind('beneficiary')].map((n) => n.id);
  ring(inner, 130, -Math.PI / 2 + 0.3);

  const accounts = byKind('account');
  const incidents = accounts.filter((a) => partOf.has(a.id)).map((a) => a.id);
  const exposed = accounts.filter((a) => !partOf.has(a.id)).map((a) => a.id);
  ring(incidents, 250);
  ring(exposed, 430, -Math.PI / 2 + Math.PI / Math.max(2, exposed.length));

  // Transactions positionnées entre leur compte et l'anneau externe
  const txOwner = new Map(g.relations.filter((r) => r.kind === 'initiated').map((r) => [r.target, r.source]));
  const perAccount = new Map<string, number>();
  byKind('transaction').forEach((t) => {
    const owner = txOwner.get(t.id);
    const base = owner ? pos[owner] : undefined;
    if (!base) {
      pos[t.id] = { x: 0, y: 0 };
      return;
    }
    const k = perAccount.get(owner!) ?? 0;
    perAccount.set(owner!, k + 1);
    const a = Math.atan2(base.y, base.x) + (k - 0.5) * 0.12;
    const r = Math.hypot(base.x, base.y) + 60;
    pos[t.id] = { x: Math.cos(a) * r, y: Math.sin(a) * r };
  });
  return pos;
}
