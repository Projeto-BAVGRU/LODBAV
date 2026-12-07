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

export interface ShiftReportForm {
  id?: string;
  numeroRegistro?: number;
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
}

export interface ShiftReportDBRow {
  id: string;
  numero_registro?: number;
  created_at: string;
  updated_at: string;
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
}
