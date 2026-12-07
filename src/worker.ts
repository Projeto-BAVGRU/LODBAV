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
} from './server/reportsApi';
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
} from './server/catalogAuthApi';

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

async function parseJsonBody(
  request: Request
): Promise<{ body: unknown } | { errorResponse: Response }> {
  try {
    const body = await request.json();
    return { body };
  } catch {
    return {
      errorResponse: toWorkerResponse({
        status: 400,
        body: { error: 'Corpo JSON inválido.' },
      }),
    };
  }
}

async function handleApiRequest(
  request: Request,
  env: WorkerEnv
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const authHeader = request.headers.get('authorization') ?? undefined;

  if (path === '/api/health' && method === 'GET') {
    return toWorkerResponse(handleHealth(env));
  }

  // Autenticação
  if (path === '/api/auth/status' && method === 'GET') {
    return toWorkerResponse(await handleAuthStatus(env));
  }
  if (path === '/api/auth/bootstrap' && method === 'POST') {
    const parsed = await parseJsonBody(request);
    if ('errorResponse' in parsed) return parsed.errorResponse;
    return toWorkerResponse(await handleAuthBootstrap(env, parsed.body));
  }
  if (path === '/api/auth/login' && method === 'POST') {
    const parsed = await parseJsonBody(request);
    if ('errorResponse' in parsed) return parsed.errorResponse;
    return toWorkerResponse(await handleAuthLogin(env, parsed.body));
  }
  if (path === '/api/auth/me' && method === 'GET') {
    return toWorkerResponse(await handleAuthMe(env, authHeader));
  }
  if (path === '/api/auth/logout' && method === 'POST') {
    return toWorkerResponse(await handleAuthLogout(env, authHeader));
  }
  if (path === '/api/auth/pin' && method === 'PUT') {
    const parsed = await parseJsonBody(request);
    if ('errorResponse' in parsed) return parsed.errorResponse;
    return toWorkerResponse(await handleChangeOwnPin(env, authHeader, parsed.body));
  }

  // Upload de avatar
  if (path === '/api/catalog/avatar' && method === 'POST') {
    const buffer = await request.arrayBuffer();
    return toWorkerResponse(
      await handleUploadCatalogAvatar(env, authHeader, new Uint8Array(buffer))
    );
  }

  // Upload binário de anexos do relatório (fotos e PDF, sem Base64)
  if (path === '/api/reports/attachments' && method === 'POST') {
    const buffer = await request.arrayBuffer();
    const rawFileName = request.headers.get('x-file-name') ?? undefined;
    return toWorkerResponse(
      await handleUploadReportAttachment(
        env,
        authHeader,
        new Uint8Array(buffer),
        rawFileName
      )
    );
  }

  // Catálogo unificado
  if (path === '/api/catalog' && method === 'GET') {
    return toWorkerResponse(await handleGetCatalogBundle(env, authHeader));
  }

  // Importação em lote de catálogo
  const importMatch = path.match(/^\/api\/catalog\/([^/]+)\/import$/);
  if (importMatch && method === 'POST') {
    const entity = parseCatalogEntity(decodeURIComponent(importMatch[1]));
    if (!entity) {
      return toWorkerResponse({
        status: 404,
        body: { error: 'Categoria de catálogo não encontrada.' },
      });
    }
    const parsed = await parseJsonBody(request);
    if ('errorResponse' in parsed) return parsed.errorResponse;
    return toWorkerResponse(
      await handleImportCatalogEntity(env, authHeader, entity, parsed.body)
    );
  }

  // Catálogo por entidade (GET / POST)
  const catalogEntityMatch = path.match(/^\/api\/catalog\/([^/]+)$/);
  if (catalogEntityMatch) {
    const entity = parseCatalogEntity(decodeURIComponent(catalogEntityMatch[1]));
    if (!entity) {
      return toWorkerResponse({
        status: 404,
        body: { error: 'Categoria de catálogo não encontrada.' },
      });
    }
    if (method === 'GET') {
      return toWorkerResponse(await handleListCatalogEntity(env, authHeader, entity));
    }
    if (method === 'POST') {
      const parsed = await parseJsonBody(request);
      if ('errorResponse' in parsed) return parsed.errorResponse;
      return toWorkerResponse(
        await handleCreateCatalogEntity(env, authHeader, entity, parsed.body)
      );
    }
    return toWorkerResponse({
      status: 405,
      body: { error: 'Método não permitido.' },
    });
  }

  // Catálogo por entidade + ID (PUT / DELETE)
  const catalogItemMatch = path.match(/^\/api\/catalog\/([^/]+)\/([^/]+)$/);
  if (catalogItemMatch) {
    const entity = parseCatalogEntity(decodeURIComponent(catalogItemMatch[1]));
    const id = decodeURIComponent(catalogItemMatch[2]);
    if (!entity) {
      return toWorkerResponse({
        status: 404,
        body: { error: 'Categoria de catálogo não encontrada.' },
      });
    }
    if (method === 'PUT') {
      const parsed = await parseJsonBody(request);
      if ('errorResponse' in parsed) return parsed.errorResponse;
      return toWorkerResponse(
        await handleUpdateCatalogEntity(env, authHeader, entity, id, parsed.body)
      );
    }
    if (method === 'DELETE') {
      return toWorkerResponse(
        await handleDeleteCatalogEntity(env, authHeader, entity, id)
      );
    }
    return toWorkerResponse({
      status: 405,
      body: { error: 'Método não permitido.' },
    });
  }

  // Relatórios de turno (versionados e auditáveis)
  if (path === '/api/reports') {
    if (method === 'GET') {
      return toWorkerResponse(
        await handleListReports(env, authHeader, {
          scope: url.searchParams.get('scope') ?? undefined,
          month: url.searchParams.get('month') ?? undefined,
          dateFrom: url.searchParams.get('dateFrom') ?? undefined,
          dateTo: url.searchParams.get('dateTo') ?? undefined,
          shift: url.searchParams.get('shift') ?? undefined,
          q: url.searchParams.get('q') ?? undefined,
          limit: url.searchParams.get('limit') ?? undefined,
          offset: url.searchParams.get('offset') ?? undefined,
        })
      );
    }
    if (method === 'POST') {
      const parsed = await parseJsonBody(request);
      if ('errorResponse' in parsed) return parsed.errorResponse;
      return toWorkerResponse(
        await handleCreateReport(env, authHeader, parsed.body)
      );
    }
    return toWorkerResponse({
      status: 405,
      body: { error: 'Método não permitido.' },
    });
  }

  const reportRevisionsMatch = path.match(/^\/api\/reports\/([^/]+)\/revisions$/);
  if (reportRevisionsMatch && method === 'GET') {
    const id = decodeURIComponent(reportRevisionsMatch[1]);
    return toWorkerResponse(await handleListReportRevisions(env, authHeader, id));
  }

  const reportRestoreMatch = path.match(/^\/api\/reports\/([^/]+)\/restore$/);
  if (reportRestoreMatch && method === 'POST') {
    const id = decodeURIComponent(reportRestoreMatch[1]);
    const parsed = await parseJsonBody(request);
    if ('errorResponse' in parsed) return parsed.errorResponse;
    return toWorkerResponse(
      await handleRestoreReport(env, authHeader, id, parsed.body)
    );
  }

  const reportByIdMatch = path.match(/^\/api\/reports\/([^/]+)$/);
  if (reportByIdMatch) {
    const id = decodeURIComponent(reportByIdMatch[1]);
    if (method === 'PUT') {
      const parsed = await parseJsonBody(request);
      if ('errorResponse' in parsed) return parsed.errorResponse;
      return toWorkerResponse(
        await handleUpdateReport(env, authHeader, id, parsed.body)
      );
    }
    if (method === 'DELETE') {
      const parsed = await parseJsonBody(request);
      if ('errorResponse' in parsed) return parsed.errorResponse;
      return toWorkerResponse(
        await handleDeleteReport(env, authHeader, id, parsed.body)
      );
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
