import {
  Bell,
  BrainCircuit,
  ChartNoAxesCombined,
  FileText,
  LayoutDashboard,
  Network,
  PlayCircle,
  Settings,
  ShieldCheck,
  Users,
  ArrowLeftRight,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  priority?: boolean;
}

export const navGroups: { label: string; items: NavItem[] }[] = [
  {
    label: 'Supervision',
    items: [
      { to: '/', label: "Vue d'ensemble", icon: LayoutDashboard },
      { to: '/jarvis', label: 'Centre de commandement', icon: BrainCircuit },
      { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
    ],
  },
  {
    label: 'Menaces',
    items: [
      { to: '/campaigns', label: 'Campagnes et incidents', icon: Network },
      { to: '/shield', label: 'Predictive Shield', icon: ShieldCheck, priority: true },
      { to: '/accounts', label: 'Comptes clients', icon: Users },
    ],
  },
  {
    label: 'Communication',
    items: [
      { to: '/alerts', label: 'Alertes et notifications', icon: Bell },
      { to: '/reports', label: 'Rapports', icon: FileText },
    ],
  },
  {
    label: 'Évaluation',
    items: [
      { to: '/performance', label: 'Performances', icon: ChartNoAxesCombined },
      { to: '/demo', label: 'Centre de démonstration', icon: PlayCircle },
    ],
  },
  { label: 'Système', items: [{ to: '/settings', label: 'Paramètres', icon: Settings }] },
];
