import type {
  ReportFieldChange,
  ReportSnapshotPayload,
  ShiftReportDBRow,
  ShiftReportForm,
  ShiftReportRevisionRow,
} from '../types/report';
import { formatDateBR, parseShiftPeriod } from './formatReport';

export function formatDateTimeBR(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} às ${hh}:${min}`;
}

export function extractSnapshotFromDBRow(row: ShiftReportDBRow): ReportSnapshotPayload {
  return {
    periodo: row.periodo || '',
    data_turno: row.data_turno || '',
    supervisao: row.supervisao || '',
    editor_lt: row.editor_lt || '',
    editor: row.editor || '',
    ausencia: row.ausencia ?? null,
    ausencias: Array.isArray(row.ausencias) ? row.ausencias : [],
    teve_pts: row.teve_pts ?? null,
    pts_lista: Array.isArray(row.pts_lista) ? row.pts_lista : [],
    vazamento_jet: row.vazamento_jet ?? null,
    vazamentos_lista: Array.isArray(row.vazamentos_lista) ? row.vazamentos_lista : [],
    frotas_fora_servico: Array.isArray(row.frotas_fora_servico)
      ? row.frotas_fora_servico
      : [],
    frotas_hibernacao: Array.isArray(row.frotas_hibernacao) ? row.frotas_hibernacao : [],
    frotas_liberadas: Array.isArray(row.frotas_liberadas) ? row.frotas_liberadas : [],
    observacoes_extra: row.observacoes_extra || '',
    anexos: Array.isArray(row.anexos) ? row.anexos : [],
  };
}

export function dbRowToShiftReportForm(row: ShiftReportDBRow): ShiftReportForm {
  const parsedShift = parseShiftPeriod(row.periodo || '');
  const ausencias = Array.isArray(row.ausencias) ? row.ausencias : [];
  const ptsLista = Array.isArray(row.pts_lista) ? row.pts_lista : [];
  const vazamentosLista = Array.isArray(row.vazamentos_lista) ? row.vazamentos_lista : [];

  return {
    id: row.id,
    numeroRegistro: row.numero_registro,
    versionCount: row.version_count ?? 1,
    createdAt: row.created_at,
    createdByName: row.created_by_name || '',
    lastEditedAt: row.last_edited_at ?? null,
    lastEditedByName: row.last_edited_by_name || '',
    lastEditReason: row.last_edit_reason || '',
    deletedAt: row.deleted_at ?? null,
    deletedByName: row.deleted_by_name || '',
    deleteReason: row.delete_reason || '',
    periodo: row.periodo || '',
    turno: parsedShift.turno,
    horarioTurno: parsedShift.horarioTurno,
    supervisao: row.supervisao || '',
    editorLt: row.editor_lt || '',
    editor: row.editor || '',
    dataTurno: row.data_turno || '',
    ausencia: ausencias.length > 0 ? 'sim' : row.ausencia ?? 'nao',
    ausencias,
    tevePts: ptsLista.length > 0 ? 'sim' : row.teve_pts ?? 'nao',
    ptsLista,
    vazamentoJet: vazamentosLista.length > 0 ? 'sim' : row.vazamento_jet ?? 'nao',
    vazamentosLista,
    frotasForaServico: Array.isArray(row.frotas_fora_servico) ? row.frotas_fora_servico : [],
    frotasHibernacao: Array.isArray(row.frotas_hibernacao) ? row.frotas_hibernacao : [],
    frotasLiberadas: Array.isArray(row.frotas_liberadas) ? row.frotas_liberadas : [],
    observacoesExtra: row.observacoes_extra || '',
    anexos: Array.isArray(row.anexos) ? row.anexos : [],
  };
}

export function snapshotToShiftReportForm(
  report: ShiftReportDBRow,
  revision: ShiftReportRevisionRow
): ShiftReportForm {
  const snap = revision.snapshot;
  const parsedShift = parseShiftPeriod(snap.periodo || '');
  const ausencias = Array.isArray(snap.ausencias) ? snap.ausencias : [];
  const ptsLista = Array.isArray(snap.pts_lista) ? snap.pts_lista : [];
  const vazamentosLista = Array.isArray(snap.vazamentos_lista) ? snap.vazamentos_lista : [];

  return {
    id: report.id,
    numeroRegistro: report.numero_registro,
    versionCount: report.version_count ?? revision.version_number,
    viewingVersion: revision.version_number,
    createdAt: report.created_at,
    createdByName: report.created_by_name || '',
    lastEditedAt: revision.action === 'edited' ? revision.created_at : null,
    lastEditedByName: revision.action === 'edited' ? revision.actor_name : '',
    lastEditReason: revision.action === 'edited' ? revision.reason : '',
    deletedAt: revision.action === 'deleted' ? revision.created_at : null,
    deletedByName: revision.action === 'deleted' ? revision.actor_name : '',
    deleteReason: revision.action === 'deleted' ? revision.reason : '',
    periodo: snap.periodo || '',
    turno: parsedShift.turno,
    horarioTurno: parsedShift.horarioTurno,
    supervisao: snap.supervisao || '',
    editorLt: snap.editor_lt || '',
    editor: snap.editor || '',
    dataTurno: snap.data_turno || '',
    ausencia: ausencias.length > 0 ? 'sim' : snap.ausencia ?? 'nao',
    ausencias,
    tevePts: ptsLista.length > 0 ? 'sim' : snap.teve_pts ?? 'nao',
    ptsLista,
    vazamentoJet: vazamentosLista.length > 0 ? 'sim' : snap.vazamento_jet ?? 'nao',
    vazamentosLista,
    frotasForaServico: Array.isArray(snap.frotas_fora_servico) ? snap.frotas_fora_servico : [],
    frotasHibernacao: Array.isArray(snap.frotas_hibernacao) ? snap.frotas_hibernacao : [],
    frotasLiberadas: Array.isArray(snap.frotas_liberadas) ? snap.frotas_liberadas : [],
    observacoesExtra: snap.observacoes_extra || '',
    anexos: Array.isArray(snap.anexos) ? snap.anexos : [],
  };
}

function stableNormalize(val: unknown): string {
  return JSON.stringify(val ?? null);
}

export function computeReportFieldChanges(
  prev: ReportSnapshotPayload,
  next: ReportSnapshotPayload
): ReportFieldChange[] {
  const changes: ReportFieldChange[] = [];

  if (prev.data_turno !== next.data_turno) {
    changes.push({
      field: 'data_turno',
      label: 'Data do Turno',
      summary: `${formatDateBR(prev.data_turno) || '—'} → ${formatDateBR(next.data_turno) || '—'}`,
    });
  }
  if (prev.periodo !== next.periodo) {
    changes.push({
      field: 'periodo',
      label: 'Turno / Período',
      summary: `${prev.periodo || '—'} → ${next.periodo || '—'}`,
    });
  }
  if ((prev.supervisao || '').trim() !== (next.supervisao || '').trim()) {
    changes.push({
      field: 'supervisao',
      label: 'Supervisão',
      summary: `${prev.supervisao || '—'} → ${next.supervisao || '—'}`,
    });
  }
  if ((prev.editor_lt || '').trim() !== (next.editor_lt || '').trim()) {
    changes.push({
      field: 'editor_lt',
      label: 'LT Responsável',
      summary: `${prev.editor_lt || '—'} → ${next.editor_lt || '—'}`,
    });
  }
  if ((prev.editor || '').trim() !== (next.editor || '').trim()) {
    changes.push({
      field: 'editor',
      label: 'Editor',
      summary: `${prev.editor || '—'} → ${next.editor || '—'}`,
    });
  }
  if (
    prev.ausencia !== next.ausencia ||
    stableNormalize(prev.ausencias) !== stableNormalize(next.ausencias)
  ) {
    changes.push({
      field: 'ausencias',
      label: 'Efetivo / Ausências',
      summary: `${prev.ausencias.length} → ${next.ausencias.length} registro(s)`,
    });
  }
  if (
    prev.teve_pts !== next.teve_pts ||
    stableNormalize(prev.pts_lista) !== stableNormalize(next.pts_lista)
  ) {
    changes.push({
      field: 'pts_lista',
      label: "Permissões de Trabalho (PT's)",
      summary: `${prev.pts_lista.length} → ${next.pts_lista.length} PT(s)`,
    });
  }
  if (
    prev.vazamento_jet !== next.vazamento_jet ||
    stableNormalize(prev.vazamentos_lista) !== stableNormalize(next.vazamentos_lista)
  ) {
    changes.push({
      field: 'vazamentos_lista',
      label: 'Segurança — Vazamento de JET',
      summary: `${prev.vazamentos_lista.length} → ${next.vazamentos_lista.length} ocorrência(s)`,
    });
  }
  if (
    stableNormalize(prev.frotas_fora_servico) !==
    stableNormalize(next.frotas_fora_servico)
  ) {
    changes.push({
      field: 'frotas_fora_servico',
      label: 'Frotas Fora de Serviço',
      summary: `${prev.frotas_fora_servico.length} → ${next.frotas_fora_servico.length} frota(s)`,
    });
  }
  if (
    stableNormalize(prev.frotas_hibernacao) !== stableNormalize(next.frotas_hibernacao)
  ) {
    changes.push({
      field: 'frotas_hibernacao',
      label: 'Frotas em Hibernação',
      summary: `${prev.frotas_hibernacao.length} → ${next.frotas_hibernacao.length} frota(s)`,
    });
  }
  if (
    stableNormalize(prev.frotas_liberadas) !== stableNormalize(next.frotas_liberadas)
  ) {
    changes.push({
      field: 'frotas_liberadas',
      label: 'Frotas Liberadas',
      summary: `${prev.frotas_liberadas.length} → ${next.frotas_liberadas.length} frota(s)`,
    });
  }
  if ((prev.observacoes_extra || '').trim() !== (next.observacoes_extra || '').trim()) {
    changes.push({
      field: 'observacoes_extra',
      label: 'Ocorrências / Observações Adicionais',
      summary: 'Texto de ocorrências atualizado',
    });
  }
  const prevAnexos = Array.isArray(prev.anexos) ? prev.anexos : [];
  const nextAnexos = Array.isArray(next.anexos) ? next.anexos : [];
  if (stableNormalize(prevAnexos) !== stableNormalize(nextAnexos)) {
    changes.push({
      field: 'anexos',
      label: 'Anexos',
      summary: `${prevAnexos.length} → ${nextAnexos.length} anexo(s)`,
    });
  }

  return changes;
}

export interface VersionStampInfo {
  title: string;
  detail: string;
  reason?: string;
  tone: 'original' | 'edited' | 'deleted';
}

export function buildVersionStampInfo(form: ShiftReportForm): VersionStampInfo | null {
  const totalVersions = form.versionCount ?? 1;
  const activeVersion = form.viewingVersion ?? totalVersions;

  if (form.deletedAt) {
    const when = formatDateTimeBR(form.deletedAt);
    const by = form.deletedByName?.trim() || 'Supervisor';
    return {
      title: `REGISTRO EXCLUÍDO (AUDITORIA) · Versão ${activeVersion}`,
      detail: `Excluído logicamente em ${when} por ${by}`,
      reason: form.deleteReason?.trim() || undefined,
      tone: 'deleted',
    };
  }

  // Visualizando explicitamente a Versão 1 Original de um relatório que já teve reedições
  if (form.viewingVersion === 1 && totalVersions > 1) {
    const createdWhen = formatDateTimeBR(form.createdAt);
    const createdBy = form.createdByName?.trim() || form.editor?.trim() || 'Autor original';
    return {
      title: `VERSÃO 1 (ORIGINAL IMUTÁVEL) · Registro atualmente na v${totalVersions}`,
      detail: `Emitido originalmente em ${createdWhen} por ${createdBy}`,
      tone: 'original',
    };
  }

  // Relatório reeditado (v2+)
  if (activeVersion > 1 || form.lastEditedAt) {
    const editedWhen = formatDateTimeBR(form.lastEditedAt);
    const editedBy = form.lastEditedByName?.trim() || form.editor?.trim() || 'Responsável';
    const isHistorical =
      typeof form.viewingVersion === 'number' && form.viewingVersion < totalVersions;
    return {
      title: isHistorical
        ? `VERSÃO ${activeVersion} (HISTÓRICO DE REEDIÇÃO · Atual v${totalVersions})`
        : `VERSÃO ${activeVersion} (REEDITADO)`,
      detail: `Reeditado em ${editedWhen} por ${editedBy}`,
      reason: form.lastEditReason?.trim() || undefined,
      tone: 'edited',
    };
  }

  return null;
}
