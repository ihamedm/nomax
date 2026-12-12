import {
  useInfiniteQuery,
  useQuery,
  type UseQueryOptions,
} from "@tanstack/react-query";

import { api, apiWithMeta } from "@/lib/api";

/**
 * Envelope `meta` of the offset-paginated list endpoints (`/posts`, admin
 * tables, …).
 */
export interface ListMeta {
  total?: number;
  limit?: number;
  offset?: number;
}

/**
 * Query options accepted by the `useApi` helpers: everything TanStack accepts
 * except the key/fn, which the helper owns. Keeps `placeholderData`,
 * `refetchOnWindowFocus`, etc. available to callers.
 */
type QueryOptions<T> = Omit<UseQueryOptions<T>, "queryKey" | "queryFn">;

/** Thin wrapper so pages keep using the existing `api` client with Query caching. */
export function useApi<T>(
  key: readonly unknown[],
  path: string,
  options: QueryOptions<T> = {},
) {
  return useQuery<T>({
    queryKey: [...key],
    queryFn: () => api<T>(path),
    ...options,
  });
}

/** Same as `useApi`, but keeps the envelope `meta` (used by paginated admin tables). */
export function useApiWithMeta<T, M>(
  key: readonly unknown[],
  path: string,
  options: QueryOptions<{ data: T; meta: M | undefined }> = {},
) {
  return useQuery<{ data: T; meta: M | undefined }>({
    queryKey: [...key],
    queryFn: () => apiWithMeta<T, M>(path),
    ...options,
  });
}

interface InfinitePage<T> {
  data: { items: T[] };
  meta: ListMeta | undefined;
}

/**
 * Offset-paginated list helper for "load more while scrolling" feeds.
 *
 * The endpoint must expose `data.items` plus `meta.total`; the next page is
 * fetched until the server-reported total is reached. Add `path` query params
 * (e.g. `?type=news`) and let the helper append `limit`/`offset`.
 */
export function useApiInfinite<T>(
  key: readonly unknown[],
  path: string,
  options: { pageSize?: number; enabled?: boolean } = {},
) {
  const { pageSize = 12, enabled = true } = options;
  const separator = path.includes("?") ? "&" : "?";
  return useInfiniteQuery<InfinitePage<T>>({
    queryKey: [...key, pageSize],
    enabled,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      apiWithMeta<{ items: T[] }, ListMeta>(
        `${path}${separator}limit=${pageSize}&offset=${pageParam}`,
      ),
    getNextPageParam: (lastPage, allPages) => {
      const total = lastPage.meta?.total;
      if (total === undefined) return undefined;
      const loaded = allPages.reduce((sum, page) => sum + page.data.items.length, 0);
      return loaded < total ? loaded : undefined;
    },
  });
}
