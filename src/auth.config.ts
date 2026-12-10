import type { NextAuthConfig } from "next-auth";

/**
 * Edge-safe config (no Prisma / bcrypt here) used by middleware for route
 * gating. The Credentials provider itself — which does touch the database —
 * lives in `src/auth.ts` and is only loaded in the Node.js runtime.
 */
export const authConfig = {
  pages: {
    signIn: "/login",
    // Without this, Auth.js has no error page configured and falls back to
    // its own bare "Configuration" page for anything that goes wrong in an
    // OAuth sign-in (Google/Microsoft) -- not just real config problems, any
    // unhandled error in that exchange gets labelled "Configuration" too.
    // Routing it back through our own /login?error= instead means it always
    // shows loginErrorMessage()'s copy, not a raw crash-looking page.
    error: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 12 * 60 * 60, // 12 hours
  },
  callbacks: {
    authorized({ auth, request }) {
      const isLoggedIn = !!auth?.user;
      const { pathname } = request.nextUrl;
      const isOnLogin = pathname.startsWith("/login");
      // /set-password: an invited/reset-password user has no session yet — the page
      // and its action re-validate the token themselves, so this just lets them in.
      const isOnSetPassword = pathname.startsWith("/set-password");
      // /api/cron/* and /api/health: authenticated by CRON_SECRET or an admin
      // session inside the route itself, not by this middleware.
      const isOnPublicApi = pathname.startsWith("/api/auth") || pathname.startsWith("/api/cron") || pathname === "/api/health";

      if (isOnPublicApi || isOnSetPassword) return true;
      if (isOnLogin) return isLoggedIn ? Response.redirect(new URL("/dashboard", request.nextUrl)) : true;
      return isLoggedIn;
    },
  },
  providers: [],
} satisfies NextAuthConfig;
