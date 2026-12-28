import { setupDiscord } from '@convex-dev/auth/methods/discord/server';
import { setupConvexAuth } from '@convex-dev/auth/server';
import { components, internal } from './_generated/api';

const DAY_SECONDS = 86_400;

const auth = setupConvexAuth({
  component: components.auth,
  sessionMaxLifetimeSeconds: 365 * DAY_SECONDS,
  refreshInactivityTimeoutSeconds: 90 * DAY_SECONDS,
});

export const { signOut, refreshSession, isAuthenticated } = auth;

export const { startSignInWithDiscord, completeSignInWithDiscord } = setupDiscord(auth, {
  component: components.authDiscord,
  allowedRedirectOrigins: [process.env.SITE_ORIGIN ?? 'https://forever-armory.vercel.app'],
}).attachUserCallbacks({
  createUser: internal.users.createFromDiscord,
  onSignIn: internal.users.refreshFromDiscord,
});
