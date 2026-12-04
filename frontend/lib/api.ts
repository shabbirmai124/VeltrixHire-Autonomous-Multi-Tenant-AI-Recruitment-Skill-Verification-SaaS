import { API_BASE_URL, isSupabaseConfigured } from "@/lib/config";
import { createClient } from "@/lib/supabase/client";

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

const LOCAL_TOKEN_KEY = "veltrix_local_token";

export function getStoredLocalToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(LOCAL_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredLocalToken(token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      window.sessionStorage.setItem(LOCAL_TOKEN_KEY, token);
    } else {
      window.sessionStorage.removeItem(LOCAL_TOKEN_KEY);
    }
  } catch {
    // ignore storage restriction
  }
}

async function getAccessToken(): Promise<string | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return session?.access_token ?? null;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { auth?: boolean } = {}
): Promise<T> {
  const { auth = false, headers: customHeaders, body, ...rest } = options;
  const headers = new Headers(customHeaders);

  if (!(body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (!headers.has("X-Requested-With")) {
    headers.set("X-Requested-With", "XMLHttpRequest");
  }

  if (auth) {
    if (isSupabaseConfigured()) {
      const token = await getAccessToken();
      if (!token) {
        throw new ApiError(401, "Your employer session has expired. Please sign in again.");
      }
      headers.set("Authorization", `Bearer ${token}`);
    } else {
      const localToken = getStoredLocalToken();
      if (localToken && !headers.has("Authorization")) {
        headers.set("Authorization", `Bearer ${localToken}`);
      }
    }
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    credentials: rest.credentials ?? "include",
    headers,
    body,
    cache: "no-store",
  });

  if (!response.ok) {
    let detail = `Request failed with status ${response.status}`;
    try {
      const payload = (await response.json()) as { detail?: string };
      if (payload.detail) {
        detail = payload.detail;
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(response.status, detail);
  }

  return (await response.json()) as T;
}

export async function downloadAuthenticatedCsv(
  path: string,
  filename: string
): Promise<void> {
  const headers = new Headers();
  if (isSupabaseConfigured()) {
    const token = await getAccessToken();
    if (!token) {
      throw new ApiError(401, "Please sign in again to export CSV.");
    }
    headers.set("Authorization", `Bearer ${token}`);
  } else {
    const localToken = getStoredLocalToken();
    if (localToken) {
      headers.set("Authorization", `Bearer ${localToken}`);
    }
  }
  const response = await fetch(`${API_BASE_URL}${path}`, {
    credentials: "include",
    headers,
    cache: "no-store",
  });
  if (!response.ok) {
    throw new ApiError(response.status, "Failed to download CSV export.");
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
