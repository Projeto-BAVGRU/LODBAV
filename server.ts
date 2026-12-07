import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import {
  handleCreateReport,
  handleDeleteReport,
  handleHealth,
  handleListReportRevisions,
  handleListReports,
  handleRestoreReport,
  handleUpdateReport,
  handleUploadReportAttachment,
  type ApiResult,
  type ServerEnv,
} from './src/server/reportsApi.ts';
import {
  handleAuthBootstrap,
  handleAuthLogin,
  handleAuthLogout,
  handleAuthMe,
  handleAuthStatus,
  handleChangeOwnPin,
  handleCreateCatalogEntity,
  handleDeleteCatalogEntity,
  handleGetCatalogBundle,
  handleImportCatalogEntity,
  handleListCatalogEntity,
  handleUpdateCatalogEntity,
  handleUploadCatalogAvatar,
  parseCatalogEntity,
} from './src/server/catalogAuthApi.ts';

function getProcessEnv(): ServerEnv {
  return {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
  };
}

function getAuthHeader(req: Request): string | undefined {
  const val = req.headers.authorization;
  return typeof val === 'string' ? val : undefined;
}

function sendApiResult(res: Response, result: ApiResult): void {
  res.status(result.status).json(result.body);
}

async function startServer() {
  const app = express();

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Upload binário de avatar (antes do parser JSON)
  app.post(
    '/api/catalog/avatar',
    express.raw({
      type: ['image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'],
      limit: '2.5mb',
    }),
    async (req: Request, res: Response) => {
      const bytes =
        req.body instanceof Buffer
          ? new Uint8Array(req.body.buffer, req.body.byteOffset, req.body.byteLength)
          : new Uint8Array(0);
      sendApiResult(
        res,
        await handleUploadCatalogAvatar(getProcessEnv(), getAuthHeader(req), bytes)
      );
    }
  );

  // Upload binário de anexos do relatório (fotos e PDF, até 10 MB, sem Base64)
  app.post(
    '/api/reports/attachments',
    express.raw({
      type: [
        'image/jpeg',
        'image/png',
        'image/webp',
        'application/pdf',
        'application/octet-stream',
      ],
      limit: '10.5mb',
    }),
    async (req: Request, res: Response) => {
      const bytes =
        req.body instanceof Buffer
          ? new Uint8Array(req.body.buffer, req.body.byteOffset, req.body.byteLength)
          : new Uint8Array(0);
      const rawFileName =
        typeof req.headers['x-file-name'] === 'string'
          ? req.headers['x-file-name']
          : undefined;
      sendApiResult(
        res,
        await handleUploadReportAttachment(
          getProcessEnv(),
          getAuthHeader(req),
          bytes,
          rawFileName
        )
      );
    }
  );

  app.use(express.json({ limit: '1mb' }));

  // Saúde / configuração
  app.get('/api/health', (_req: Request, res: Response) => {
    sendApiResult(res, handleHealth(getProcessEnv()));
  });

  // Autenticação por Nome + PIN (4 dígitos)
  app.get('/api/auth/status', async (_req: Request, res: Response) => {
    sendApiResult(res, await handleAuthStatus(getProcessEnv()));
  });

  app.post('/api/auth/bootstrap', async (req: Request, res: Response) => {
    sendApiResult(res, await handleAuthBootstrap(getProcessEnv(), req.body));
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    sendApiResult(res, await handleAuthLogin(getProcessEnv(), req.body));
  });

  app.get('/api/auth/me', async (req: Request, res: Response) => {
    sendApiResult(res, await handleAuthMe(getProcessEnv(), getAuthHeader(req)));
  });

  app.post('/api/auth/logout', async (req: Request, res: Response) => {
    sendApiResult(res, await handleAuthLogout(getProcessEnv(), getAuthHeader(req)));
  });

  app.put('/api/auth/pin', async (req: Request, res: Response) => {
    sendApiResult(
      res,
      await handleChangeOwnPin(getProcessEnv(), getAuthHeader(req), req.body)
    );
  });

  // Catálogos Mestres (Supervisores, LT's, Colaboradores, Frotas, Ilhas)
  app.get('/api/catalog', async (req: Request, res: Response) => {
    sendApiResult(
      res,
      await handleGetCatalogBundle(getProcessEnv(), getAuthHeader(req))
    );
  });

  app.get('/api/catalog/:entity', async (req: Request, res: Response) => {
    const entity = parseCatalogEntity(String(req.params.entity || ''));
    if (!entity) {
      res.status(404).json({ error: 'Categoria de catálogo não encontrada.' });
      return;
    }
    sendApiResult(
      res,
      await handleListCatalogEntity(getProcessEnv(), getAuthHeader(req), entity)
    );
  });

  app.post('/api/catalog/:entity/import', async (req: Request, res: Response) => {
    const entity = parseCatalogEntity(String(req.params.entity || ''));
    if (!entity) {
      res.status(404).json({ error: 'Categoria de catálogo não encontrada.' });
      return;
    }
    sendApiResult(
      res,
      await handleImportCatalogEntity(
        getProcessEnv(),
        getAuthHeader(req),
        entity,
        req.body
      )
    );
  });

  app.post('/api/catalog/:entity', async (req: Request, res: Response) => {
    const entity = parseCatalogEntity(String(req.params.entity || ''));
    if (!entity) {
      res.status(404).json({ error: 'Categoria de catálogo não encontrada.' });
      return;
    }
    sendApiResult(
      res,
      await handleCreateCatalogEntity(
        getProcessEnv(),
        getAuthHeader(req),
        entity,
        req.body
      )
    );
  });

  app.put('/api/catalog/:entity/:id', async (req: Request, res: Response) => {
    const entity = parseCatalogEntity(String(req.params.entity || ''));
    if (!entity) {
      res.status(404).json({ error: 'Categoria de catálogo não encontrada.' });
      return;
    }
    sendApiResult(
      res,
      await handleUpdateCatalogEntity(
        getProcessEnv(),
        getAuthHeader(req),
        entity,
        String(req.params.id || ''),
        req.body
      )
    );
  });

  app.delete('/api/catalog/:entity/:id', async (req: Request, res: Response) => {
    const entity = parseCatalogEntity(String(req.params.entity || ''));
    if (!entity) {
      res.status(404).json({ error: 'Categoria de catálogo não encontrada.' });
      return;
    }
    sendApiResult(
      res,
      await handleDeleteCatalogEntity(
        getProcessEnv(),
        getAuthHeader(req),
        entity,
        String(req.params.id || '')
      )
    );
  });

  // Relatórios de Turno (protegidos por sessão, com versionamento e auditoria)
  app.get('/api/reports', async (req: Request, res: Response) => {
    sendApiResult(
      res,
      await handleListReports(getProcessEnv(), getAuthHeader(req), {
        scope: typeof req.query.scope === 'string' ? req.query.scope : undefined,
        month: typeof req.query.month === 'string' ? req.query.month : undefined,
        dateFrom: typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
        dateTo: typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined,
        shift: typeof req.query.shift === 'string' ? req.query.shift : undefined,
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        limit: typeof req.query.limit === 'string' ? req.query.limit : undefined,
        offset: typeof req.query.offset === 'string' ? req.query.offset : undefined,
      })
    );
  });

  app.post('/api/reports', async (req: Request, res: Response) => {
    sendApiResult(
      res,
      await handleCreateReport(getProcessEnv(), getAuthHeader(req), req.body)
    );
  });

  app.get('/api/reports/:id/revisions', async (req: Request, res: Response) => {
    sendApiResult(
      res,
      await handleListReportRevisions(
        getProcessEnv(),
        getAuthHeader(req),
        String(req.params.id || '')
      )
    );
  });

  app.post('/api/reports/:id/restore', async (req: Request, res: Response) => {
    sendApiResult(
      res,
      await handleRestoreReport(
        getProcessEnv(),
        getAuthHeader(req),
        String(req.params.id || ''),
        req.body
      )
    );
  });

  app.put('/api/reports/:id', async (req: Request, res: Response) => {
    sendApiResult(
      res,
      await handleUpdateReport(
        getProcessEnv(),
        getAuthHeader(req),
        String(req.params.id || ''),
        req.body
      )
    );
  });

  app.delete('/api/reports/:id', async (req: Request, res: Response) => {
    sendApiResult(
      res,
      await handleDeleteReport(
        getProcessEnv(),
        getAuthHeader(req),
        String(req.params.id || ''),
        req.body
      )
    );
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Rota da API não encontrada.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(import.meta.dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
