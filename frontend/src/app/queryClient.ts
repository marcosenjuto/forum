import { QueryClient } from '@tanstack/react-query'
import { isApiError } from '@/shared/lib/api'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Los datos legislativos cambian, como mucho, una vez por sesión: cache generosa.
      staleTime: 5 * 60 * 1000,
      gcTime: 30 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        if (isApiError(error) && !error.isRetryable) return false
        return failureCount < 2
      },
    },
  },
})
