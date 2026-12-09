import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';

/** Access token lives only in memory; the refresh token is an httpOnly cookie the browser sends to /api/auth. */
let accessToken: string | null = null;
export const setAccessToken = (t: string | null) => {
  accessToken = t;
};

export const api = axios.create({ baseURL: '/api', withCredentials: true });

api.interceptors.request.use((cfg) => {
  if (accessToken) cfg.headers.Authorization = `Bearer ${accessToken}`;
  return cfg;
});

let refreshing: Promise<string | null> | null = null;
let onSessionExpired: () => void = () => {};
export const setSessionExpiredHandler = (fn: () => void) => {
  onSessionExpired = fn;
};

/** In a view-as tab the session is a fixed, read-only token: it is never refreshed. */
let viewAsMode = false;
export const setViewAsMode = (on: boolean) => {
  viewAsMode = on;
};

/** Called when the server answers 503 "under maintenance". */
let onMaintenance: (message: string) => void = () => {};
export const setMaintenanceHandler = (fn: (message: string) => void) => {
  onMaintenance = fn;
};

/** Gets a new access token; concurrent 401s share one refresh call. */
export function refreshAccessToken(): Promise<string | null> {
  refreshing ??= axios
    .post('/api/auth/refresh', {}, { withCredentials: true })
    .then((r) => {
      setAccessToken(r.data.accessToken);
      return r.data as { accessToken: string; user: unknown };
    })
    .then((d) => d.accessToken)
    .catch(() => null)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const cfg = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    const body = error.response?.data as { error?: string; details?: { maintenance?: boolean } } | undefined;
    if (error.response?.status === 503 && body?.details?.maintenance) onMaintenance(body.error ?? 'Under maintenance');
    if (error.response?.status === 401 && viewAsMode) {
      onSessionExpired();
      return Promise.reject(error);
    }
    if (error.response?.status === 401 && cfg && !cfg._retried && !cfg.url?.startsWith('/auth/')) {
      cfg._retried = true;
      const token = await refreshAccessToken();
      if (token) return api(cfg);
      onSessionExpired();
    }
    return Promise.reject(error);
  },
);

/** Human-readable message from an API error. */
export function errorMessage(e: unknown): string {
  if (axios.isAxiosError(e)) {
    const data = e.response?.data as { error?: string } | Blob | undefined;
    if (data && !(data instanceof Blob) && data.error) return data.error;
    if (!e.response) return 'Cannot reach the server. Check your connection.';
    return `Request failed (${e.response.status})`;
  }
  return e instanceof Error ? e.message : 'Something went wrong';
}

export interface Paged<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

/** Opens a server-generated PDF (needs the auth header, so it is fetched as a blob). */
export async function openPdf(url: string) {
  const win = window.open('', '_blank');
  const r = await api.get(url, { responseType: 'blob' });
  const blobUrl = URL.createObjectURL(r.data);
  if (win) win.location.href = blobUrl;
  else window.location.href = blobUrl;
}
