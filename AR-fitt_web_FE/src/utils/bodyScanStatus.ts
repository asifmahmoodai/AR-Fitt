export const bodyScanStatusKey = (userId?: string) => ['body-scan-status', userId] as const;

export const bodyScanStatusOptions = { staleTime: 5_000, retry: false };
