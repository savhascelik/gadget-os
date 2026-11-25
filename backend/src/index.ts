import { serve } from '@hono/node-server';
import { createApp } from './app.js';

const { app, cfg } = createApp();

serve(
  {
    fetch: app.fetch,
    port: cfg.port,
  },
  (info) => {
    console.log(`[${cfg.appName}] Backend API listening on http://localhost:${info.port}/api/v1`);
  }
);
