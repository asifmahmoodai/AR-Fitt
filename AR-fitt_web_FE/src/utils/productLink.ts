export const productPath = (id: string) => `/product/${encodeURIComponent(id)}`;

export const tryOnReturnPath = (state?: { tryOnProductId?: unknown } | null) =>
  typeof state?.tryOnProductId === "string" && state.tryOnProductId
    ? productPath(state.tryOnProductId)
    : undefined;
