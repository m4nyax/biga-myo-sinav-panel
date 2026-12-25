import Fastify from 'fastify';
import fastifyCookie from '@fastify/cookie';
import fastifyHelmet from '@fastify/helmet';
import fastifyMultipart from '@fastify/multipart';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import fs from 'node:fs';
import path from 'node:path';
import { env } from './env.js';
import { closeDb, getDb } from './db/connection.js';
import { runMigrations } from './db/migrate.js';
import { healthRoutes } from './routes/health.js';
import { authRoutes } from './routes/auth.js';
import { settingsRoutes } from './routes/settings.js';
import { dashboardRoutes } from './routes/dashboard.js';
import { termsRoutes } from './routes/terms.js';
import { systemRoutes } from './routes/system.js';
import { academicRoutes } from './routes/academic.js';
import { schedulerRoutes } from './routes/scheduler.js';
import { documentsRoutes } from './routes/documents.js';
import { publicRoutes } from './routes/public.js';
import { weeklyRoutes } from './routes/weekly.js';

async function bootstrap() {
  const db = getDb();
  runMigrations(db);

  const app = Fastify({
    logger: env.nodeEnv !== 'production',
    bodyLimit: 5 * 1024 * 1024,
    trustProxy: true,
  });

  app.decorateRequest('currentUser', null);

  await app.register(fastifyHelmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'"],
      },
    },
  });

  await app.register(fastifyCookie, {
    secret: env.sessionSecret,
  });

  await app.register(fastifyMultipart, {
    limits: {
      fileSize: 15 * 1024 * 1024,
    },
  });

  await app.register(fastifyRateLimit, {
    max: 300,
    timeWindow: '1 minute',
  });

  // Register API routes
  await app.register(healthRoutes);
  await app.register(authRoutes);
  await app.register(settingsRoutes);
  await app.register(dashboardRoutes);
  await app.register(termsRoutes);
  await app.register(academicRoutes);
  await app.register(schedulerRoutes);
  await app.register(documentsRoutes);
  await app.register(publicRoutes);
  await app.register(weeklyRoutes);
  await app.register(systemRoutes);

  // Serve built client/dist static assets + SPA fallback
  const clientDistDir = path.join(env.rootDir, 'client', 'dist');
  if (fs.existsSync(clientDistDir)) {
    await app.register(fastifyStatic, {
      root: clientDistDir,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/')) {
        return reply.code(404).send({ error: 'API uç noktası bulunamadı.' });
      }
      return reply.sendFile('index.html');
    });
  }

  const shutdown = async () => {
    await app.close();
    closeDb();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port: env.port, host: env.host });
  console.log(`Biga MYO Sınav Planlama Paneli sunucusu http://${env.host}:${env.port} adresinde çalışıyor.`);
}

bootstrap().catch((err) => {
  console.error('Sunucu başlatma hatası:', err);
  process.exit(1);
});
