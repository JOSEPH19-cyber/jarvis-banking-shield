import { useState } from 'react';
import type { RelationKind } from '@/types';

export const ALL_RELATIONS: RelationKind[] = ['initiated', 'paid_to', 'shares_signal', 'part_of', 'exposed_via'];

export function useGraphFilters() {
  const [relations, setRelations] = useState<Set<RelationKind>>(new Set(ALL_RELATIONS));
  const [showTransactions, setShowTransactions] = useState(true);
  const [showProtections, setShowProtections] = useState(true);
  const toggleRelation = (k: RelationKind) =>
    setRelations((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  return { relations, toggleRelation, showTransactions, setShowTransactions, showProtections, setShowProtections };
}
