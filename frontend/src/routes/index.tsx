import { createBrowserRouter } from 'react-router-dom';
import { AppLayout } from '@/layouts/AppLayout';
import OverviewPage from '@/pages/OverviewPage';
import CommandCenterPage from '@/pages/CommandCenterPage';
import TransactionsPage from '@/pages/TransactionsPage';
import CampaignsPage from '@/pages/CampaignsPage';
import CampaignDetailPage from '@/pages/CampaignDetailPage';
import ShieldPage from '@/pages/ShieldPage';
import AccountsPage from '@/pages/AccountsPage';
import AlertsPage from '@/pages/AlertsPage';
import ReportsPage from '@/pages/ReportsPage';
import ReportDetailPage from '@/pages/ReportDetailPage';
import PerformancePage from '@/pages/PerformancePage';
import DemoCenterPage from '@/pages/DemoCenterPage';
import SettingsPage from '@/pages/SettingsPage';
import NotFoundPage from '@/pages/NotFoundPage';
import { RouteError } from '@/pages/RouteError';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
    errorElement: <RouteError />,
    children: [
      {
        errorElement: <RouteError inline />,
        children: [
      { index: true, element: <OverviewPage /> },
      { path: 'jarvis', element: <CommandCenterPage /> },
      { path: 'transactions', element: <TransactionsPage /> },
      { path: 'campaigns', element: <CampaignsPage /> },
      { path: 'campaigns/:campaignId', element: <CampaignDetailPage /> },
      { path: 'shield', element: <ShieldPage /> },
      { path: 'accounts', element: <AccountsPage /> },
      { path: 'alerts', element: <AlertsPage /> },
      { path: 'reports', element: <ReportsPage /> },
      { path: 'reports/:reportId', element: <ReportDetailPage /> },
      { path: 'performance', element: <PerformancePage /> },
      { path: 'demo', element: <DemoCenterPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
