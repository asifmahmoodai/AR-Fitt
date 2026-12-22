import { QueryClient } from 'react-query';

const catalogueQueries = new Set([
  'catalogue-categories', 'category-products', 'interest-products', 'interest-catalogue', 'public-product',
]);

export function invalidateCatalogue(client: QueryClient) {
  return client.invalidateQueries({
    predicate: ({ queryKey }) => catalogueQueries.has(String(Array.isArray(queryKey) ? queryKey[0] : queryKey)),
  });
}
