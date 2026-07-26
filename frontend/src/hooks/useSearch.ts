import { useQuery } from '@tanstack/react-query';
import api from '../lib/api';

export function useSearch(q: string) {
  return useQuery({
    queryKey: ['search', q],
    queryFn: () => api.get('/search', { params: { q } }).then((r) => r.data),
    enabled: q.length >= 3,
    staleTime: 30_000,
  });
}
