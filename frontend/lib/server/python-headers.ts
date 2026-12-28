import { LOCAL_SESSION_COOKIE } from "@/lib/server/local-auth";

// FastAPI verifies one credential. Supabase SSR cookies (including refresh
// state) and unrelated cookies belong to the Next.js origin.
export function pythonRequestHeaders(incoming: Headers): Headers {
  const headers = new Headers();
  for (const name of ["content-type", "x-requested-with", "origin", "x-forwarded-proto"]) {
    const value = incoming.get(name);
    if (value) headers.set(name, value);
  }
  const host = incoming.get("x-forwarded-host") || incoming.get("host");
  if (host) headers.set("x-forwarded-host", host);

  const authorization = incoming.get("authorization");
  if (authorization !== null) {
    headers.set("authorization", authorization);
  } else {
    const cookie = incoming.get("cookie")?.split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${LOCAL_SESSION_COOKIE}=`));
    if (cookie) headers.set("cookie", cookie);
  }
  return headers;
}
