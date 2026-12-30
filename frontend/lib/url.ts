export function sanitizeExternalUrl(
  rawUrl: string | null | undefined
): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/** Bind Stripe reconciliation to the signed-in workspace, never to a typed email. */
export function stripeCheckoutUrl(raw: string | undefined, workspaceId: string): string | null {
  if (!raw || !workspaceId) return null;
  try {
    const url = new URL(raw);
    if (url.origin !== "https://buy.stripe.com" || url.username || url.password || url.pathname === "/") {
      return null;
    }
    url.searchParams.set("client_reference_id", workspaceId);
    return url.href;
  } catch {
    return null;
  }
}

export function escapeCsvCell(val: unknown): string {
  const raw = String(val ?? "");
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}
