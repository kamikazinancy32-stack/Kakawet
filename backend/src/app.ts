/**
 * Builds the Express application (without starting it), so tests can use it directly.
 *
 * Request pipeline, in order:
 *   helmet (security headers) → CORS → JSON body parser → cookies → logging
 *   → CSRF check → load session → rate limit → routes → error handler
 */
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { pinoHttp } from 'pino-http';
import { env, isProduction } from './config/env.js';
import { logger } from './lib/logger.js';
import { loadSession } from './middleware/auth.js';
import { csrfProtection } from './middleware/csrf.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { globalLimiter } from './middleware/rate-limit.js';
import { apiRouter } from './routes/index.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  if (isProduction) app.set('trust proxy', 1); // behind a load balancer / reverse proxy

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // The Angular app (when served from here) loads Google Fonts and shows
          // wishlist images from any HTTPS site; everything else stays same-origin.
          'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
          'img-src': ["'self'", 'data:', 'https:'],
        },
      },
    }),
  );
  app.use(
    cors({
      origin: env.FRONTEND_URL, // only our Angular app may call the API from a browser
      credentials: true, // allow cookies
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(
    pinoHttp({
      logger,
      autoLogging: { ignore: (req) => req.url === '/api/health' },
      // Log only the path, never query strings (they may contain invitation tokens).
      serializers: { req: (req) => ({ method: req.method, url: String(req.url).split('?')[0] }) },
    }),
  );
  app.use(csrfProtection);
  app.use(loadSession);

  app.use('/api', globalLimiter, apiRouter);

  // Single-server mode (production): serve the built Angular app too, so the
  // site and the API share one origin - no CORS, and cookies just work.
  if (env.STATIC_DIR) {
    const root = path.resolve(env.STATIC_DIR);
    // Hashed bundles (main-AB12.js) never change -> cache them for a long time.
    app.use(express.static(root, { index: false, maxAge: '30d', immutable: true }));
    // Angular routes (/groups/123, /events/...) all get index.html, never cached.
    app.get(/^(?!\/api\/).*/, (req, res, next) => {
      if (!req.accepts('html')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(root, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
