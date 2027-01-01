const rawBaseUrl = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function getApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (!rawBaseUrl) {
    return normalizedPath;
  }
  return `${rawBaseUrl}${normalizedPath}`;
}

export function hasConfiguredRemoteApi(): boolean {
  return rawBaseUrl.length > 0;
}
