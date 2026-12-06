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

  app.use(helmet());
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

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
