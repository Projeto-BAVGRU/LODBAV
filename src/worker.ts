import {
  handleCreateReport,
  handleDeleteReport,
  handleHealth,
  handleListReports,
  handleUpdateReport,
  type ApiResult,
  type ServerEnv,
} from './server/reportsApi';

interface AssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

export interface WorkerEnv extends ServerEnv {
  ASSETS: AssetsFetcher;
}

function toWorkerResponse(result: ApiResult): Response {
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function handleApiRequest(
  request: Request,
  env: WorkerEnv
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  if (path === '/api/health' && method === 'GET') {
    return toWorkerResponse(handleHealth(env));
  }

  if (path === '/api/reports') {
    if (method === 'GET') {
      return toWorkerResponse(await handleListReports(env));
    }

    if (method === 'POST') {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return toWorkerResponse({
          status: 400,
          body: { error: 'Corpo JSON inválido.' },
        });
      }
      return toWorkerResponse(await handleCreateReport(env, body));
    }

    return toWorkerResponse({
      status: 405,
      body: { error: 'Método não permitido.' },
    });
  }

  const reportByIdMatch = path.match(/^\/api\/reports\/([^/]+)$/);
  if (reportByIdMatch) {
    const id = decodeURIComponent(reportByIdMatch[1]);

    if (method === 'PUT') {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return toWorkerResponse({
          status: 400,
          body: { error: 'Corpo JSON inválido.' },
        });
      }
      return toWorkerResponse(await handleUpdateReport(env, id, body));
    }

    if (method === 'DELETE') {
      return toWorkerResponse(await handleDeleteReport(env, id));
    }

    return toWorkerResponse({
      status: 405,
      body: { error: 'Método não permitido.' },
    });
  }

  return toWorkerResponse({
    status: 404,
    body: { error: 'Rota da API não encontrada.' },
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      return handleApiRequest(request, env);
    }

    return env.ASSETS.fetch(request);
  },
};
