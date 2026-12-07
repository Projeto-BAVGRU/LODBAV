# Guia de Layout e Estilo Visual — Livro de Ocorrência Digital

Este documento consolida todos os padrões visuais, tokens de estilo, componentes e regras de interação adotados no **Livro de Ocorrência Digital — Relatório de Turno**, garantindo consistência total em novas telas, módulos e evoluções do sistema.

---

## 1. Identidade Visual e Paleta de Cores

A interface segue uma estética **operacional limpa e técnica**, inspirada na identidade visual da **Vibra Energia**, priorizando alto contraste, leitura rápida em turno e hierarquia sem ruído visual.

| Papel | Classe Tailwind | Hex de Referência | Uso Principal |
| :--- | :--- | :--- | :--- |
| **Primária Escura (Cabeçalho)** | `bg-emerald-950` | `#022c22` | Barra superior, cabeçalho de modais de autenticação, destaques institucionais |
| **Primária Ação** | `bg-emerald-900` / `hover:bg-emerald-800` | `#064e3b` / `#065f46` | Botões principais ("Concluir", "Entrar no Turno", "Salvar") |
| **Destaque Ativo / Foco** | `emerald-700` / `bg-emerald-50` | `#047857` / `#ecfdf5` | Anel de foco (`focus:ring-emerald-700`), seção aberta, item ativo em listas |
| **Acento Secundário (Vibra)** | `text-amber-400` / `bg-amber-50` | `#fbbf24` / `#fffbeb` | Ícones de destaque sobre fundo escuro, alertas de atenção e avisos operacionais |
| **Superfície Principal** | `bg-white` | `#ffffff` | Cartões, seções, campos de texto, dropdowns e modais |
| **Superfície Neutra** | `bg-slate-50` / `bg-slate-100` | `#f8fafc` / `#f1f5f9` | Cabeçalhos recolhidos, áreas secundárias, fundo de fallback |
| **Bordas Padrão** | `border-slate-200` / `border-slate-300` | `#e2e8f0` / `#cbd5e1` | Contornos de cartões, inputs e divisórias (`divide-slate-100`) |
| **Texto Principal / Secundário** | `text-slate-900` / `text-slate-500` | `#0f172a` / `#64748b` | Títulos, valores preenchidos, rótulos e subtítulos |
| **Erro / Obrigatório** | `text-red-700` / `border-red-400` / `bg-red-50` | `#b91c1c` / `#f87171` / `#fef2f2` | Validação de campos obrigatórios, bordas de erro e banners de falha |

---

## 2. Tipografia e Raios de Borda

### Fontes
- **Interface Geral (`Inter`)**: configurada globalmente em `body` (`font-family: 'Inter', system-ui, -apple-system, sans-serif`).
- **Dados Técnicos e Códigos (`.font-mono-report`)**: `JetBrains Mono` (`ui-monospace, SFMono-Regular, monospace`) aplicada a códigos de frotas, ilhas, números de registro, horários e campos de PIN (`tabular-nums`).

### Sistema de Cantos (Geometria Técnica `4px`)
O projeto padroniza **cantos precisos de `4px`** em todo o tema Tailwind v4 (`src/index.css`):

```css
@theme {
  --radius: 4px;
  --radius-xs: 4px;
  --radius-sm: 4px;
  --radius-md: 4px;
  --radius-lg: 4px;
  --radius-xl: 4px;
  --radius-2xl: 4px;
  --radius-3xl: 4px;
  --radius-4xl: 4px;
}
```

> **Regra:** Mantém a aparência geométrica, sóbria e corporativa em botões, cartões, inputs, modais e listas suspensas. Em **todos os avatares de pessoas** (`PersonAvatar`), o padrão universal é `shape="square"` (`rounded-none`) encostado de ponta a ponta nas bordas do contêiner (`overflow-hidden`), sem espaços nos cantos e sem avatares circulares.

---

## 3. Plano de Fundo Arquitetônico (`AppBackground`)

O componente de fundo (`fixed inset-0 z-0 pointer-events-none no-print`) opera com **dois modos distintos** conforme a tela ativa:

- **Modo Vídeo / Noturno (`variant="video"`) — exclusivo para Login e Boas-vindas (`"Olá, {usuário}!"`)**:
  - **Vídeo de fundo em loop**: reprodução silenciosa, em tela cheia (`cover 16:9`, sem controles, `scale-[1.08]`) por trás da interface.
  - **Base e fallback noturno (GRU / BR Aviation)**: ilustração noturna do pátio de Guarulhos sob céu esmeralda escuro (`/src/assets/images/guarulhos_br_night_1796677279714.jpg`, `object-cover opacity-80`) carregada instantaneamente atrás do vídeo para evitar piscar na abertura e servir como fallback caso o vídeo falhe.
  - **Véu escuro de legibilidade**: gradiente escuro calibrado (`from-slate-950/65 via-emerald-950/45 to-slate-950/75`) e vinheta radial garantindo destaque dos cartões e leitura nítida de textos claros na tela inicial (`text-white` / `text-amber-300`).
- **Modo Claro Arquitetônico (`variant="light"`) — todas as demais seções e telas (`Novo Registro`, `Registros` e `Gerenciar`)**:
  - **Base clara**: cinza-azulado suave (`bg-[#f1f5f9]`) com gradiente luminoso discreto (`from-slate-50 via-[#f1f5f9] to-emerald-50/45`), brilhos direcionais sutis em esmeralda/âmbar (`blur-3xl`) e malha técnica SVG (`48×48px`, `strokeOpacity="0.045"`), garantindo foco e descanso visual durante preenchimento e conferência operacional.
- **Cabeçalho de Autenticação**: fundo branco puro com arte minimalista plana 2D em branco e detalhes lineares em verde esmeralda (`/src/assets/images/minimal_white_emerald_art_1796680040542.jpg`) no topo do cartão de login, com logotipo e título em verde esmeralda escuro (`text-emerald-950`).
- Oculto automaticamente em impressão (`no-print`).

---

## 4. Cabeçalho Superior e Barra de Contexto

- **Topbar Institucional**: fundo `bg-emerald-950 text-white` nas telas operacionais e verde esmeralda translúcido com desfoque (`bg-emerald-950/45 backdrop-blur-md border-white/15`) na tela de boas-vindas para integrar ao vídeo ao fundo; logo Vibra Energia à esquerda (`h-7 w-auto object-contain`), título **Livro de Ocorrência Digital** em negrito e botão de menu do usuário à direita em altura `h-9` com avatar quadrado edge-to-edge (`h-full w-9`) à esquerda e apenas ícone de menu (`Menu`) + seta (`ChevronDown`), sem texto. O cabeçalho interno do menu suspenso segue o mesmo padrão (`h-14` com avatar quadrado `h-full w-14`).
- **Subbarra de Ações do Relatório**: cartão branco flutuante com navegação (`← Início`), contexto do turno (`Relatório de Turno | DD/MM/AAAA • TURNO`) e ações agrupadas (`Expandir`, `Pré-visualizar`, `Concluir` em `bg-emerald-900` com ícone âmbar, e botão de limpeza).

---

## 5. Seções Expansíveis (`CollapsibleSection`)

Cada bloco numerado do relatório (1 a 7) segue o mesmo padrão estrutural:
- **Contêiner**: `bg-white rounded-2xl border shadow-2xs transition-colors`.
  - Fechada: `border-slate-200`, cabeçalho `bg-slate-50/80 hover:bg-slate-100/80`.
  - Aberta: `border-emerald-200`, cabeçalho `bg-emerald-50/80 border-b border-emerald-100`, título `text-emerald-950`.
  - Com erro de validação: `border-red-400`, cabeçalho `bg-red-50/80`, título `text-red-900`.
- **Cabeçalho**: altura mínima `min-h-[48px]`, `px-5 py-1`, ícone temático à esquerda, título `font-bold truncate`, asterisco vermelho `*` quando obrigatório, resumo/contador discreto à direita quando recolhida e chevron animado (`rotate-180`).
- **Corpo**: padding interno padronizado `p-5 space-y-4`.

---

## 6. Listas Suspensas Inteligentes (`SmartCombobox`) e Avatares (`PersonAvatar`)

### 6.1 Listas com Foto / Iniciais (Moldura Quadrada Edge-to-Edge — Padrão Universal)
Padrão **universal** obrigatório para todos os campos de seleção de pessoas (`Supervisão`, `Líder de Turno (LT)`, `Editor`, `Nome do colaborador`, `Emissor`, `Operador`, `Responsável` e `Login`):
- **Contêiner do Dropdown (`role="listbox"`)**:
  - Renderizado via `createPortal(..., document.body)` com `z-[9999]`, `bg-white border border-slate-200 rounded-lg shadow-xl overflow-x-hidden overflow-y-auto`.
  - Quando contém itens com avatar: `py-0 divide-y divide-slate-100` — **zero padding vertical**, fazendo com que a primeira e a última foto encostem perfeitamente nos cantos do menu sem nenhum espaço vazio.
- **Cada Linha da Lista (`role="option"`)**:
  - Altura fixa `h-12` (`48px`), layout `w-full text-left flex p-0 pr-3 items-stretch gap-3 overflow-hidden`.
  - Estado ativo/hover: `bg-emerald-50 text-emerald-950` (ativo) ou `hover:bg-slate-50`.
- **Foto / Iniciais (`PersonAvatar` com `size="full"` e `shape="square"`)**:
  - Dimensão exata `w-12 h-full` (`48×48px`), ocupando **100% da altura da linha** e encostada na borda esquerda, superior e inferior (`rounded-none`, sem margem ou espaço no canto).
  - Foto real usa `object-cover shrink-0 border-r border-slate-200/80 bg-slate-100`.
  - Fallback de iniciais usa a paleta determinística (`AVATAR_PALETTES`) com tipografia `text-sm font-bold tracking-tight`.
- **Avatar Inline no Campo Selecionado**:
  - Quando uma pessoa é selecionada no `SmartCombobox`, a miniatura à esquerda dentro do input também usa moldura quadrada edge-to-edge preenchendo toda a altura interna do campo (`left-px top-px bottom-px aspect-square rounded-l-[3px]`, input com `!pl-12`).
- **Seta (`showChevron`) e Mensagem Vazia (`emptyHint`)**:
  - Todos os campos de pessoa exibem `showChevron` clicável à direita e `emptyHint` padronizado, garantindo comportamento visual e interativo idêntico em todo o app.
- **Texto à Direita**:
  - Centralizado verticalmente (`flex flex-col justify-center py-1 min-w-0 flex-1`).
  - Nome: `text-sm font-medium leading-tight truncate` (em `text-emerald-800 font-semibold` quando já selecionado).
  - Subtítulo (cargo): `text-[11px] text-slate-500 truncate mt-0.5`.

### 6.2 Listas Sem Foto (Frotas, Ilhas e Itens Simples)
- Contêiner com `py-1`.
- Linhas com `px-3 py-2 items-center gap-2.5`.
- Rótulos de frotas e ilhas em `.font-mono-report font-semibold tracking-tight`.

### 6.3 Regras de Abertura e Filtragem (`mode="person"`)
- **Abertura somente ao digitar**: posicionar o cursor ou clicar dentro do campo de texto **não** abre a lista automaticamente; o menu aparece apenas quando o usuário digita letras (e fecha automaticamente ao apagar todo o texto). A seta lateral (`showChevron`) permanece disponível para abertura manual opcional.
- A busca é normalizada sem acentos e insensível a maiúsculas/minúsculas (`NFD`).
- **Para pessoas (`mode="person"`)**:
  - Filtra **estritamente pelo nome** (nunca pelo cargo/subtítulo como "Supervisor" ou "Líder de Turno").
  - Ao digitar a 1ª letra (ex.: `"S"`), exibe apenas nomes que **começam** com essa letra (`Spedini`), eliminando falso-positivos por cargo (`André — Supervisor`) ou letras no meio da palavra.
  - A partir de 2 caracteres, também permite localizar pelo início de sobrenomes (ex.: `"Silva"` encontra `"Carlos Silva"`), mantendo prioridade máxima para correspondência exata (`100`) e início do primeiro nome (`90`).
  - Em campos operacionais de equipe (`Nome do colaborador` e `Operador`), a lista prioriza **Colaboradores** primeiro e inclui também **LTs e Supervisores** cadastrados, evitando listas vazias ou bloqueios operacionais.

### 6.4 Padrão Universal de Avatares (`PersonAvatar`)
- **Todos** os avatares do sistema usam `shape="square"` (padrão) encostados nas bordas do contêiner (`overflow-hidden`, zero espaçamento nos cantos):
  - **Listas suspensas (`SmartCombobox`)**: `w-12 h-full` dentro de linhas `h-12`.
  - **Campos selecionados (`SmartCombobox`)**: `aspect-square h-full` colado à borda interna esquerda do input.
  - **Cabeçalho e menu de opções**: `w-9 h-full` no botão (`h-9`) e `w-14 h-full` no cabeçalho do menu (`h-14`).
  - **Tabelas de Gerenciamento e Registros**: `w-10 h-full` (`h-10`) em Gerenciar e `w-12 self-stretch` em Registros.
  - **Modais de Cadastro e Auditoria**: `w-24 self-stretch` no cartão de upload de foto e `w-12 h-full` no cabeçalho de cada revisão de auditoria.

---

## 7. Modais Compactos e Autenticação (`PinLoginGate`)

- **Proporção Compacta e Vidro Jateado**: modais de login e primeiro acesso usam largura máxima enxuta (`max-w-[340px]`) com vidro jateado translúcido (`bg-emerald-950/30 backdrop-blur-md backdrop-saturate-150 border-white/35 ring-1 ring-inset ring-white/25`) e reflexo diagonal (`from-white/25 via-white/[0.06]`) deixando passar luzes e movimento do vídeo ao fundo, com rótulos brancos e inputs em `bg-white/90`.
- **Cabeçalho Centralizado**: fundo branco puro (`bg-white text-emerald-950 px-5 py-5 border-b border-emerald-900/10`) com arte minimalista plana 2D e linhas geométricas finas em verde esmeralda nas laterais, logo Vibra centralizada em esmeralda escuro (`h-7`) e título `text-base font-bold text-center text-emerald-950` logo abaixo, sem badges ou subtítulos redundantes.
- **Campo de PIN Único**: entrada única de 4 dígitos (`w-full h-10 px-3 text-sm font-mono-report font-semibold tracking-[0.25em] tabular-nums`), com opção discreta `Mostrar / Ocultar` alinhada à direita do rótulo.
- **Botões Full-Width**: botão principal `w-full py-2.5 px-4 bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold` e ação secundária `w-full py-2 px-4 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold`.

---

## 8. Campos de Formulário, Botões e Ações de Linha

- **Inputs e Selects**: altura confortável (`h-10` ou `py-2.5 px-3`), fundo `bg-white`, borda `border-slate-300`, foco `focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700`, texto `text-sm`.
- **Rótulos**: `text-xs font-semibold text-slate-700 mb-1` (ou `mb-1.5`).
- **Ações Laterais em Linhas de Cadastro** (ex.: PTs, Ausências, Vazamentos): botões quadrados empilhados/alinhados à direita com ícones limpos (`Check` para confirmar/adicionar e `BrushCleaning` para limpar), desabilitados visualmente quando incompletos.
- **Feedbacks e Erros**:
  - Erro inline: `bg-red-50 border border-red-200 text-xs font-medium text-red-700 p-3`.
  - Aviso / Informação: `bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 p-3` ou `bg-amber-50 border-amber-200 text-amber-950`.

---

## 9. Anexos, Mídia e Responsividade

- **Seção 7. Anexos (`ReportAttachmentsManager`)**:
  - Grade responsiva de miniaturas com legenda editável, remoção com confirmação e abertura em **Lightbox** em tela cheia para zoom/inspeção.
  - **Botão "Tirar Foto" (Câmera Traseira `capture="environment"`)**: visível em celulares e tablets (retrato e paisagem) e automaticamente oculto em computadores desktop via `[@media(min-width:1024px)_and_(pointer:fine)]:hidden`.
  - **Botão "Selecionar Imagens"**: disponível em todos os dispositivos.

---

## 10. Impressão e PDF (Folha A4)

- Regra `@media print` em `src/index.css` define `@page { size: A4; margin: 0; }`, fundo branco puro e `-webkit-print-color-adjust: exact`.
- Elementos de navegação e controles recebem `.no-print`; apenas a folha oficial timbrada (`.print-letterhead-page`) é renderizada na impressão.
- No PDF gerado (`generateReportPdf.ts`), imagens anexadas são embutidas em grade de **2 colunas** com legendas e preservação de proporção.

---

## 11. Checklist Rápido para Novos Componentes

1. Usar a paleta oficial (`emerald-950/900/700`, `amber-400`, `slate-*`, `red-*`) sem cores fora do padrão.
2. Manter a geometria técnica de `4px` (`--radius`) herdada do tema global.
3. Em qualquer lista suspensa de pessoas, reutilizar `<SmartCombobox mode="person" />` com `showAvatar: true` — nunca recriar dropdown manual.
4. Manter modais de poucos campos compactos (`max-w-[340px]` a `max-w-md`) com campos e botões `w-full`.
5. Garantir contraste legível, estados `focus:ring-emerald-700`, `disabled:opacity-50` e `cursor-pointer` em elementos clicáveis.
