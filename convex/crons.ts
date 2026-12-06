import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

const crons = cronJobs();
crons.daily('purge old rows', { hourUTC: 4, minuteUTC: 0 }, internal.cleanup.purge, {});
export default crons;
