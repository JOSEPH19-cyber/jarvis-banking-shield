import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { router } from '@/routes';
import { SimulationProvider } from '@/features/simulation/SimulationProvider';
import { RoleProvider } from '@/features/simulation/roles';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 1000 },
    mutations: { retry: 0 },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RoleProvider>
        <SimulationProvider>
          <RouterProvider router={router} />
        </SimulationProvider>
      </RoleProvider>
    </QueryClientProvider>
  );
}
