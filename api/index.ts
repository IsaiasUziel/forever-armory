import { createApp } from '../server/app';

// Vercel entrypoint: vercel.json rewrites every /api/* request here. Static
// files are served by the CDN, so this function only ever sees API traffic.
export default createApp();
