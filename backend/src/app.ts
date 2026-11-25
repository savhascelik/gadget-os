import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { env as defaultEnv, type BackendEnv } from './config/env.js';
import { AppDatabase } from './db/database.js';
import { createAdminApiGuard } from './middleware/adminAuth.js';
import { type AuthVariables, createAuthMiddleware } from './middleware/auth.js';
import { createIpBlockGuard, createRateLimitMiddleware } from './middleware/rateLimit.js';
import { createAdminRolesRoutes } from './routes/adminRoles.js';
import { createAdminSystemSecurityRoutes } from './routes/adminSystemSecurity.js';
import { createAdminUsersRolesRoutes } from './routes/adminUsersRoles.js';
import { createAdminWebRoutes } from './routes/adminWeb.js';
import { createAiProxyRoutes } from './routes/aiProxy.js';
import { createAuthRoutes } from './routes/auth.js';
import { createCreditsRoutes } from './routes/credits.js';
import { createDesktopRoutes } from './routes/desktop.js';
import { createGadgetsRoutes } from './routes/gadgets.js';
import { createMeRoutes } from './routes/me.js';
import { createMediaRoutes } from './routes/media.js';
import { createPwaRoutes } from './routes/pwa.js';
import { createSandboxHostRoutes } from './routes/sandboxHost.js';
import { createStoreRoutes } from './routes/store.js';
import { createTelemetryRoutes } from './routes/telemetry.js';

export interface CreateAppOptions {
  fetchImpl?: typeof fetch;
}

export function createApp(
  customEnv?: Partial<BackendEnv>,
  existingDb?: AppDatabase,
  options?: CreateAppOptions
) {
  const cfg: BackendEnv = { ...defaultEnv, ...customEnv };
  const db = existingDb ?? new AppDatabase(cfg.sqliteDbPath, cfg);

  const app = new Hono<{ Variables: AuthVariables }>();

  app.use('/api/*', createIpBlockGuard(db));
  app.use('/admin/*', createIpBlockGuard(db));
  app.use('/sandbox/*', createIpBlockGuard(db));

  app.use(
    '/api/*',
    cors({
      origin: (requestOrigin) => {
        if (!requestOrigin || cfg.corsOrigin === '*') return '*';
        if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(requestOrigin)) {
          return requestOrigin;
        }
        const allowedList = cfg.corsOrigin
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean);
        return allowedList.includes(requestOrigin) ? requestOrigin : (allowedList[0] ?? cfg.corsOrigin);
      },
      allowHeaders: ['Content-Type', 'Authorization', 'X-Admin-CSRF'],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    })
  );

  app.use('/api/*', createAuthMiddleware(db, cfg.jwtSecret));
  app.use('/api/*', createRateLimitMiddleware(db, 'api-general'));

  app.get('/api/v1/health', (c) => {
    return c.json({
      status: 'ok',
      appName: cfg.appName,
      tagline: cfg.appTagline,
      domain: cfg.appDomain,
      models: {
        architectModel: cfg.architectModel,
        fallbackModel: cfg.fallbackModel,
      },
      metrics: db.getCommunityMetrics(),
    });
  });

  app.route('/api/v1/auth', createAuthRoutes(db, cfg));
  app.route('/api/v1/me', createMeRoutes(db, cfg));
  app.route('/api/v1/credits', createCreditsRoutes(db, cfg));
  app.route('/api/v1/media', createMediaRoutes(db, cfg));
  app.route('/api/v1/store', createStoreRoutes(db, cfg));
  app.route('/api/v1/ai', createAiProxyRoutes(db, cfg, options?.fetchImpl ?? fetch));

  const { gadgetsRouter, sharedRouter } = createGadgetsRoutes(db, cfg);
  app.route('/api/v1/gadgets', gadgetsRouter);
  app.route('/api/v1/shared', sharedRouter);
  app.route('/api/v1/pwa', createPwaRoutes(db, cfg));
  app.route('/api/v1/desktop', createDesktopRoutes(db));

  const { telemetryRouter, quotasRouter } = createTelemetryRoutes(db, cfg);
  app.route('/api/v1/telemetry', telemetryRouter);
  app.route('/api/v1/quotas', quotasRouter);

  const adminApiRouter = new Hono<{ Variables: AuthVariables }>();
  adminApiRouter.use('*', createAdminApiGuard(db, cfg.jwtSecret));
  adminApiRouter.use('*', createRateLimitMiddleware(db, 'admin'));
  adminApiRouter.route('/', createAdminUsersRolesRoutes(db, cfg));
  adminApiRouter.route('/', createAdminRolesRoutes(db, cfg));
  adminApiRouter.route('/', createAdminSystemSecurityRoutes(db, cfg));
  app.route('/api/v1/admin', adminApiRouter);

  app.route('/admin', createAdminWebRoutes(db, cfg));
  app.route('/sandbox', createSandboxHostRoutes());

  return { app, db, cfg };
}
