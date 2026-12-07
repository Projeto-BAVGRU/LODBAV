import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import {
  handleCreateReport,
  handleDeleteReport,
  handleHealth,
  handleListReports,
  handleUpdateReport,
  type ApiResult,
  type ServerEnv,
} from './src/server/reportsApi.ts';

function getProcessEnv(): ServerEnv {
  return {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  };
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

  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    sendApiResult(res, handleHealth(getProcessEnv()));
  });

  app.get('/api/reports', async (_req: Request, res: Response) => {
    sendApiResult(res, await handleListReports(getProcessEnv()));
  });

  app.post('/api/reports', async (req: Request, res: Response) => {
    sendApiResult(res, await handleCreateReport(getProcessEnv(), req.body));
  });

  app.put('/api/reports/:id', async (req: Request, res: Response) => {
    sendApiResult(
      res,
      await handleUpdateReport(
        getProcessEnv(),
        String(req.params.id || ''),
        req.body
      )
    );
  });

  app.delete('/api/reports/:id', async (req: Request, res: Response) => {
    sendApiResult(
      res,
      await handleDeleteReport(getProcessEnv(), String(req.params.id || ''))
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
