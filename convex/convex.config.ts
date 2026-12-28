import auth from '@convex-dev/auth/convex.config.js';
import authDiscord from '@convex-dev/auth/components/discord/convex.config.js';
import { defineApp } from 'convex/server';
import { v } from 'convex/values';

const app = defineApp({
  env: {
    AUTH_DISCORD_CLIENT_ID: v.string(),
    AUTH_DISCORD_CLIENT_SECRET: v.string(),
  },
});

app.use(auth);
app.use(authDiscord, {
  httpPrefix: '/oauth/discord',
  env: {
    CLIENT_ID: app.env.AUTH_DISCORD_CLIENT_ID,
    CLIENT_SECRET: app.env.AUTH_DISCORD_CLIENT_SECRET,
  },
});

export default app;
