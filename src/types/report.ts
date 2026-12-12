export type TriStateFlag = 'sim' | 'nao' | null;

export interface FleetItem {
  id: string;
  prefixo: string;
  motivo: string;
  dataInicial?: string;
  dataFim?: string;
  descricao?: string;
  horaRegistro?: string;
  observacoes?: string;
}

export type AbsenceReasonType =
  | 'atestado'
  | 'sem_justificativa'
  | 'saida_turno';

export interface AbsenceItem {
  id: string;
  nome: string;
  motivo: AbsenceReasonType;
  horarioSaida?: string;
  observacao?: string;
}

export interface WorkPermitItem {
  id: string;
  numero: string;
  local?: string;
  descricao?: string;
  emissor?: string;
}

export interface JetLeakItem {
  id: string;
  local: string;
  detalheLocal?: string;
  frota?: string;
  operador?: string;
  usouMantas?: boolean;
  qtdMantas?: string;
  horaFato?: string;
  observacoes?: string;
}

export interface ReportAttachment {
  id: string;
  url: string;
  storagePath?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  caption?: string;
  uploadedAt: string;
  uploadedByName?: string;
}

export type ReportRevisionAction = 'created' | 'edited' | 'deleted' | 'restored';

export type ReportsRegistryScope = 'active' | 'edited' | 'deleted';

export interface ReportFieldChange {
  field: string;
  label: string;
  summary: string;
}

export interface ReportSnapshotPayload {
  periodo: string;
  data_turno: string;
  supervisao: string;
  editor_lt: string;
  editor: string;
  ausencia: TriStateFlag;
  ausencias: AbsenceItem[];
  teve_pts: TriStateFlag;
  pts_lista: WorkPermitItem[];
  vazamento_jet: TriStateFlag;
  vazamentos_lista: JetLeakItem[];
  frotas_fora_servico: FleetItem[];
  frotas_hibernacao: FleetItem[];
  frotas_liberadas: FleetItem[];
  observacoes_extra: string;
  anexos?: ReportAttachment[];
}

export interface ShiftReportForm {
  id?: string;
  numeroRegistro?: number;
  versionCount?: number;
  viewingVersion?: number;
  createdAt?: string;
  createdByName?: string;
  lastEditedAt?: string | null;
  lastEditedByName?: string;
  lastEditReason?: string;
  deletedAt?: string | null;
  deletedByName?: string;
  deleteReason?: string;
  periodo: string;
  turno: string;
  horarioTurno: string;
  supervisao: string;
  editorLt: string;
  editor: string;
  dataTurno: string;
  ausencia: TriStateFlag;
  ausencias: AbsenceItem[];
  tevePts: TriStateFlag;
  ptsLista: WorkPermitItem[];
  vazamentoJet: TriStateFlag;
  vazamentosLista: JetLeakItem[];
  frotasForaServico: FleetItem[];
  frotasHibernacao: FleetItem[];
  frotasLiberadas: FleetItem[];
  observacoesExtra: string;
  anexos: ReportAttachment[];
}

export interface ShiftReportDBRow {
  id: string;
  numero_registro?: number;
  created_at: string;
  updated_at: string;
  created_by_member_id?: string | null;
  created_by_name?: string;
  version_count?: number;
  last_edited_at?: string | null;
  last_edited_by_member_id?: string | null;
  last_edited_by_name?: string;
  last_edit_reason?: string;
  deleted_at?: string | null;
  deleted_by_member_id?: string | null;
  deleted_by_name?: string;
  delete_reason?: string;
  data_turno: string;
  periodo: string;
  supervisao: string;
  editor_lt: string;
  editor: string;
  ausencia: TriStateFlag;
  ausencias: AbsenceItem[];
  teve_pts: TriStateFlag;
  pts_lista: WorkPermitItem[];
  vazamento_jet: TriStateFlag;
  vazamentos_lista: JetLeakItem[];
  frotas_fora_servico: FleetItem[];
  frotas_hibernacao: FleetItem[];
  frotas_liberadas: FleetItem[];
  observacoes_extra: string;
  anexos?: ReportAttachment[];
}

export interface ShiftReportRevisionRow {
  id: string;
  report_id: string;
  version_number: number;
  action: ReportRevisionAction;
  actor_member_id?: string | null;
  actor_name: string;
  actor_role: MemberRole;
  reason: string;
  changed_fields: ReportFieldChange[];
  snapshot: ReportSnapshotPayload;
  created_at: string;
}

export interface ReportsRegistryCounts {
  active: number;
  edited: number;
  deleted: number;
}

// ============================================================================
// Governança, Acesso por PIN e Catálogos Mestres Unificados
// ============================================================================

export type AccessProfile = 'admin' | 'editor' | 'none';

export type MemberRole =
  | AccessProfile
  | 'superadmin'
  | 'user'
  | 'supervisor'
  | 'lt';

export type CatalogEntityKey = 'collaborators' | 'fleets' | 'islands' | 'positions';

export interface AuthUser {
  id: string;
  nome: string;
  nomeCompleto?: string;
  iso?: string | null;
  funcao: string;
  role: AccessProfile;
  avatarUrl: string | null;
}

export interface PublicLoginMember {
  id: string;
  nome: string;
  funcao: string;
  role: AccessProfile;
  avatarUrl: string | null;
}

export interface AuthStatusResponse {
  configured: boolean;
  schemaReady: boolean;
  needsBootstrap: boolean;
  members: PublicLoginMember[];
  error?: string;
}

export interface CatalogCollaborator {
  id: string;
  nome: string; // Nome de guerra
  nomeCompleto: string;
  iso: string | null; // 4 dígitos numéricos somente
  funcao: string; // Cargo operacional (Operador, Líder de Turno (LT), Supervisor, Gerência)
  accessProfile: AccessProfile; // admin | editor | none
  hasPin: boolean;
  avatarUrl: string | null;
  ativo: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface FleetEventBreakdown {
  foraServico: number;
  hibernacao: number;
  liberadas: number;
  vazamentos: number;
}

export interface CatalogFleet {
  id: string;
  codigo: string;
  prefixo: string;
  numero: string;
  categoria: string;
  ativo: boolean;
  eventCount?: number;
  eventBreakdown?: FleetEventBreakdown;
  createdAt?: string;
  updatedAt?: string;
}

export interface CatalogIsland {
  id: string;
  numero: string;
  descricao: string;
  ativo: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type PositionType = 'posicao' | 'remota';

export interface PositionPitItem {
  codigo: string;
  ativo: boolean;
  observacoes: string;
}

export interface CatalogPosition {
  id: string;
  codigo: string;
  patio: string;
  pit: string;
  pits: PositionPitItem[];
  observacoes: string;
  tipo?: PositionType;
  ativo: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CatalogBundle {
  collaborators: CatalogCollaborator[];
  fleets: CatalogFleet[];
  islands: CatalogIsland[];
  positions: CatalogPosition[];
}

export interface BatchImportResult {
  created: number;
  updated: number;
  skipped: number;
  errors: { row: number; reason: string }[];
}
