import NextAuth from "next-auth";
import type { OAuthConfig } from "next-auth/providers";
import { getDb } from "@/lib/server/db/client";
import { isDbPaused } from "@/lib/server/env";
import { upsertUser } from "@/lib/server/sync";

/** The part of the WCA profile ("/api/v0/me", scope "public") that Timeroni keeps. */
interface WcaProfile extends Record<string, unknown> {
  me: { id: number; wca_id: string | null; name: string; avatar?: { url?: string | null; thumb_url?: string | null } | null };
}

const S_WCA = "https://www.worldcubeassociation.org";

/** WCA OAuth (Doorkeeper): only the public profile is requested. */
const wcaProvider: OAuthConfig<WcaProfile> = {
  id: "wca",
  name: "WCA",
  type: "oauth",
  authorization: { url: `${S_WCA}/oauth/authorize`, params: { scope: "public" } },
  token: `${S_WCA}/oauth/token`,
  userinfo: `${S_WCA}/api/v0/me`,
  checks: ["state"],
  clientId: process.env.AUTH_WCA_ID,
  clientSecret: process.env.AUTH_WCA_SECRET,
  profile(profile) {
    return { id: String(profile.me.id), name: profile.me.name, image: profile.me.avatar?.thumb_url ?? null, wcaId: profile.me.wca_id ?? null };
  },
};

/**
 * Auth.js with JWT sessions (no session table). At sign-in the WCA account row is created or updated
 * with WCA ID, name and avatar URL only (spec); nothing else about the user is stored.
 */
export const { handlers, auth } = NextAuth({
  providers: [wcaProvider],
  session: { strategy: "jwt" },
  trustHost: true,
  callbacks: {
    async jwt({ token, profile }) {
      if (profile) {
        const me = (profile as unknown as WcaProfile).me;
        const user = { id: String(me.id), wcaId: me.wca_id ?? null, name: me.name, avatarUrl: me.avatar?.thumb_url ?? null };
        // During a database move nothing is written; the first sync after it creates the row (ensureUser).
        if (!isDbPaused()) await upsertUser(getDb(), user, Date.now());
        token.sub = user.id;
        token.name = user.name;
        token.picture = user.avatarUrl;
        token.wcaId = user.wcaId;
      }
      return token;
    },
    session({ session, token }) {
      return { ...session, user: { ...session.user, id: token.sub ?? "", wcaId: typeof token.wcaId === "string" ? token.wcaId : null } };
    },
  },
});
