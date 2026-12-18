import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/common/States';

export default function NotFoundPage() {
  return (
    <EmptyState
      title="Page introuvable"
      description="Cette adresse ne correspond à aucun espace de JARVIS Banking Shield."
      action={
        <Link to="/" className="text-sm text-jarvis hover:underline">
          Retour à la vue d'ensemble
        </Link>
      }
    />
  );
}
