# Livro de Ocorrência Digital — Relatório de Turno

Aplicação full-stack (React + Vite + Express / Cloudflare Workers) integrada ao **Supabase** via conexão exclusiva no servidor usando chave secreta (`sb_secret_...` / `service_role`).

## Turnos Configurados
- **MANHÃ (06:00 às 15:00)**
- **TARDE (15:00 às 00:00)**
- **MADRUGADA (21:00 às 06:00)**

## 1. Banco de Dados (Supabase — Múltiplos Registros)
1. No SQL Editor do seu projeto Supabase, execute integralmente o script `supabase/schema.sql`.
   - Ele cria/atualiza a tabela `public.shift_reports` com `id` (UUID), `numero_registro` sequencial, trigger de `updated_at`, índices para múltiplos registros no mesmo dia/turno e RLS habilitado bloqueando acessos públicos (`anon` / `sb_publishable_`).
2. Em **Project Settings > API Keys**, copie:
   - `SUPABASE_URL` (URL do projeto `https://...supabase.co`)
   - `SUPABASE_SERVICE_ROLE_KEY` (sua **Secret Key** no formato `sb_secret_...`)

> **Importante:** Nunca use `sb_secret_...` em variáveis `VITE_*` ou código de navegador. O Supabase bloqueia automaticamente requisições de navegador com `sb_secret_` retornando `401 Unauthorized`.

## 2. Configuração de Secrets no Cloudflare (Workers & Pages)
O arquivo `wrangler.jsonc` direciona `/api/*` para o Worker (`src/worker.ts`) via `run_worker_first` e serve `./dist` como SPA estática:
1. No painel da Cloudflare, acesse seu Worker **`relatorio`** > **Settings** > **Variables and Secrets**.
2. Clique em **+ Add** e crie duas variáveis do tipo **Secret** (criptografadas):
   - `SUPABASE_URL` = URL do seu projeto Supabase
   - `SUPABASE_SERVICE_ROLE_KEY` = sua chave `sb_secret_...`
3. Salve e faça um novo deploy (ou `npx wrangler secret put SUPABASE_URL` e `npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY`).
4. Para desenvolvimento local com Wrangler, crie `.dev.vars` (já ignorado no `.gitignore`) com `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`.

## 3. Execução Local (Node / Express)
1. Configure `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` no `.env` local (ou Secrets do AI Studio).
2. Instale e execute:
   ```bash
   npm install
   npm run dev
   ```
3. Para produção Node:
   ```bash
   npm run build
   npm start
   ```

## 4. Documentação de Layout e Estilo Visual
- Consulte [`docs/DESIGN_SYSTEM.md`](./docs/DESIGN_SYSTEM.md) para o guia completo de paleta de cores, tipografia, raios de borda (`4px`), fundo técnico, seções expansíveis, listas suspensas com foto quadrada edge-to-edge, modais compactos, responsividade e regras de filtragem.

