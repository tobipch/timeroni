import { encode } from "next-auth/jwt";

/** Sync E2E (needs E2E_DATABASE_URL): the app server gets these settings and a test database. */
export const S_E2E_AUTH_SECRET = "timeroni-e2e-only-secret-0123456789abcdef";

export function syncServerEnv(): Record<string, string> | null {
  const sUrl = process.env.E2E_DATABASE_URL;
  if (!sUrl) return null;
  // The WCA client id / secret are placeholders: the test signs a session cookie instead of logging in at the WCA.
  return { DATABASE_URL: sUrl, AUTH_SECRET: S_E2E_AUTH_SECRET, AUTH_WCA_ID: "e2e", AUTH_WCA_SECRET: "e2e" };
}

/** A signed Auth.js session cookie for a test user (what the WCA sign-in would produce). */
export async function sessionCookie(sUserId: string, sName: string): Promise<{ name: string; value: string; domain: string; path: string }> {
  const sCookie = "authjs.session-token";
  const value = await encode({ token: { sub: sUserId, name: sName, picture: null, wcaId: null }, secret: S_E2E_AUTH_SECRET, salt: sCookie });
  return { name: sCookie, value, domain: "localhost", path: "/" };
}
