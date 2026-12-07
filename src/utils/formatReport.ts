import {
  AbsenceItem,
  JetLeakItem,
  ShiftReportForm,
  WorkPermitItem,
} from '../types/report';

export interface ShiftOption {
  label: string;
  hours: string;
  value: string;
}

export const SHIFT_OPTIONS: ShiftOption[] = [
  {
    label: 'MANHÃ',
    hours: '06:00 às 15:00',
    value: 'MANHÃ (06:00 às 15:00)',
  },
  {
    label: 'TARDE',
    hours: '15:00 às 00:00',
    value: 'TARDE (15:00 às 00:00)',
  },
  {
    label: 'MADRUGADA',
    hours: '21:00 às 06:00',
    value: 'MADRUGADA (21:00 às 06:00)',
  },
];

export function detectCurrentShift(): string {
  const hour = new Date().getHours();
  if (hour >= 6 && hour < 15) {
    return SHIFT_OPTIONS[0].value;
  }
  if (hour >= 15 && hour < 21) {
    return SHIFT_OPTIONS[1].value;
  }
  return SHIFT_OPTIONS[2].value;
}

export function getTodayISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('T')[0].split('-');
  if (parts.length !== 3) return isoDate;
  const [year, month, day] = parts;
  return `${day}/${month}/${year}`;
}

export function calculateDateRangePeriod(
  startIso?: string,
  endIso?: string
): { label: string; isInvalid: boolean } {
  const start = (startIso || '').trim();
  const end = (endIso || '').trim();
  if (!start || !end) {
    return { label: '', isInvalid: false };
  }
  const startParts = start.split('T')[0].split('-').map(Number);
  const endParts = end.split('T')[0].split('-').map(Number);
  if (
    startParts.length !== 3 ||
    endParts.length !== 3 ||
    startParts.some(Number.isNaN) ||
    endParts.some(Number.isNaN)
  ) {
    return { label: '', isInvalid: false };
  }
  const startUtc = Date.UTC(startParts[0], startParts[1] - 1, startParts[2]);
  const endUtc = Date.UTC(endParts[0], endParts[1] - 1, endParts[2]);
  const diffDays = Math.round((endUtc - startUtc) / 86_400_000);
  if (diffDays < 0) {
    return { label: 'Data inválida', isInvalid: true };
  }
  return {
    label: diffDays === 1 ? '1 dia' : `${diffDays} dias`,
    isInvalid: false,
  };
}

export function parseShiftPeriod(periodo: string): {
  turno: string;
  horarioTurno: string;
} {
  const trimmed = (periodo || '').trim();
  if (!trimmed) return { turno: '', horarioTurno: '' };
  const match = trimmed.match(/^([^(]+?)\s*\(([^)]+)\)\s*$/);
  if (match) {
    return { turno: match[1].trim(), horarioTurno: match[2].trim() };
  }
  const preset = SHIFT_OPTIONS.find(
    (opt) => opt.label.toLowerCase() === trimmed.toLowerCase()
  );
  if (preset) {
    return { turno: preset.label, horarioTurno: preset.hours };
  }
  return { turno: trimmed, horarioTurno: '' };
}

export function composeShiftPeriod(turno: string, horarioTurno: string): string {
  const t = turno.trim();
  const h = horarioTurno.trim();
  if (t && h) return `${t} (${h})`;
  return t || h || '';
}

export function formatAbsenceReason(item: AbsenceItem): string {
  const obsPart = item.observacao?.trim() ? ` — ${item.observacao.trim()}` : '';
  if (item.motivo === 'sem_justificativa') {
    return `Não Justificado${obsPart}`;
  }
  if (item.motivo === 'atestado') {
    return `Justificada${obsPart}`;
  }
  const timePart = item.horarioSaida?.trim() ? ` (${item.horarioSaida.trim()})` : '';
  return `Durante Turno${timePart}${obsPart}`;
}

export function formatWorkPermitDetails(item: WorkPermitItem): string {
  const parts: string[] = [];
  if (item.local?.trim()) {
    parts.push(`Local: ${item.local.trim()}`);
  }
  if (item.descricao?.trim()) {
    parts.push(item.descricao.trim());
  }
  if (item.emissor?.trim()) {
    parts.push(`Emissor: ${item.emissor.trim()}`);
  }
  return parts.join(' — ') || 'Registrada';
}

export function getJetLeakLocationDetailLabel(local?: string): string {
  if (local === 'Pátio' || local === 'Pista') return 'Posição';
  if (local === 'Outros') return 'Descrição';
  return 'Nº da Ilha';
}

export function formatJetLeakDetails(item: JetLeakItem): string {
  const details: string[] = [];
  if (item.local?.trim()) {
    details.push(`Local: ${item.local.trim()}`);
  }
  if (item.detalheLocal?.trim()) {
    const detailLabel = getJetLeakLocationDetailLabel(item.local);
    details.push(`${detailLabel}: ${item.detalheLocal.trim()}`);
  }
  if (item.frota?.trim()) {
    details.push(`Frota: ${item.frota.trim()}`);
  }
  if (item.operador?.trim()) {
    details.push(`Operador: ${item.operador.trim()}`);
  }
  if (item.usouMantas) {
    const qtd = item.qtdMantas?.trim();
    details.push(`Uso de mantas: SIM${qtd ? ` (${qtd})` : ''}`);
  }
  if (item.horaFato?.trim()) {
    details.push(`Hr. Fato: ${item.horaFato.trim()}`);
  }
  return details.join(' | ') || 'Registrado';
}

export function generateFormattedReport(
  form: ShiftReportForm,
  mode: 'whatsapp' | 'plain',
  options?: { includeTitle?: boolean; includeHeaderMetadata?: boolean }
): string {
  const b = (text: string) => (mode === 'whatsapp' ? `*${text}*` : text);

  const parsed = parseShiftPeriod(form.periodo);
  const turnoLabel =
    form.periodo?.trim() || (form.turno || parsed.turno).trim() || 'Não informado';
  const supervisao = form.supervisao.trim();
  const liderTurnoLt = form.editorLt.trim();
  const editor = form.editor.trim();
  const dataFormatada = formatDateBR(form.dataTurno) || 'Não informada';

  const ausencias = form.ausencias;
  const ausenciaTexto =
    ausencias.length > 0 ? `SIM (${ausencias.length})` : 'NÃO';

  const ptsLista = form.ptsLista;
  const ptsResumo = ptsLista.length > 0 ? `SIM (${ptsLista.length})` : 'NÃO';

  const vazamentosLista = form.vazamentosLista;
  const vazamentoTexto =
    vazamentosLista.length > 0 ? `SIM (${vazamentosLista.length})` : 'NÃO';

  const formatFleetLines = (
    fleetItems: ShiftReportForm['frotasForaServico'],
    emptyMessage: string,
    descLabel?: string,
    statusLabel?: string
  ) =>
    fleetItems.length > 0
      ? fleetItems
          .map((item) => {
            const timePart = item.horaRegistro?.trim()
              ? ` (${item.horaRegistro.trim()})`
              : '';
            const periodInfo = calculateDateRangePeriod(
              item.dataInicial,
              item.dataFim
            );
            const periodSuffix =
              periodInfo.label && !periodInfo.isInvalid
                ? ` (${periodInfo.label})`
                : '';
            const statusPart =
              item.dataInicial?.trim() || item.dataFim?.trim()
                ? item.dataInicial?.trim() && item.dataFim?.trim()
                  ? `${formatDateBR(item.dataInicial.trim())} a ${formatDateBR(item.dataFim.trim())}${periodSuffix}`
                  : item.dataInicial?.trim()
                    ? `Início: ${formatDateBR(item.dataInicial.trim())}`
                    : `Fim: ${formatDateBR(item.dataFim!.trim())}`
                : `${statusLabel ? `${statusLabel}: ` : ''}${item.motivo}`;
            const descPart = item.descricao?.trim()
              ? ` — ${descLabel ? `${descLabel}: ` : ''}${item.descricao.trim()}`
              : '';
            const base = `- ${b(item.prefixo)}${timePart}: ${statusPart}${descPart}`;
            const obs = item.observacoes?.trim();
            return obs ? `${base}\n  Observações: ${obs}` : base;
          })
          .join('\n')
      : `- ${emptyMessage}`;

  const foraServicoLines = formatFleetLines(
    form.frotasForaServico,
    'Nenhuma frota fora de serviço.'
  );

  const hibernacaoLines = formatFleetLines(
    form.frotasHibernacao,
    'Nenhuma frota em hibernação.'
  );

  const liberadasLines = formatFleetLines(
    form.frotasLiberadas,
    'Nenhuma frota liberada.',
    'Responsável',
    'Setor'
  );

  const includeTitle = options?.includeTitle !== false;
  const includeHeaderMetadata = options?.includeHeaderMetadata !== false;
  const lines: string[] = [
    ...(includeTitle
      ? [b('LIVRO DE OCORRÊNCIA DIGITAL — RELATÓRIO DE TURNO'), '']
      : []),
  ];

  if (includeHeaderMetadata) {
    lines.push(
      `${b('DATA:')} ${dataFormatada}`,
      `${b('TURNO:')} ${turnoLabel}`
    );

    if (supervisao) {
      lines.push(`${b('SUPERVISÃO:')} ${supervisao}`);
    }

    if (liderTurnoLt) {
      lines.push(`${b('LÍDER DE TURNO (LT):')} ${liderTurnoLt}`);
    }

    if (editor) {
      lines.push(`${b('EDITOR:')} ${editor}`);
    }

    lines.push('');
  }

  lines.push(`${b('AUSÊNCIA:')} ${ausenciaTexto}`);

  if (ausencias.length > 0) {
    const absenceLines = ausencias
      .map((item) => `- ${b(item.nome)} — ${formatAbsenceReason(item)}`)
      .join('\n');
    lines.push(absenceLines);
  }

  lines.push('', `${b("PT'S (PERMISSÕES DE TRABALHO):")} ${ptsResumo}`);

  if (ptsLista.length > 0) {
    const ptLines = ptsLista
      .map(
        (item) =>
          `- ${b(`PT ${item.numero}`)} — ${formatWorkPermitDetails(item)}`
      )
      .join('\n');
    lines.push(ptLines);
  }

  lines.push(`${b('VAZAMENTO DE JET:')} ${vazamentoTexto}`);

  if (vazamentosLista.length > 0) {
    const leakLines = vazamentosLista
      .map((item) => {
        const base = `- ${formatJetLeakDetails(item)}`;
        const obs = item.observacoes?.trim();
        return obs ? `${base}\n  Observações: ${obs}` : base;
      })
      .join('\n');
    lines.push(leakLines);
  }

  lines.push(
    '',
    b('FROTAS FORA DE SERVIÇO:'),
    foraServicoLines,
    '',
    b('OBSERVAÇÕES — FROTAS EM HIBERNAÇÃO:'),
    hibernacaoLines,
    '',
    b('FROTAS LIBERADAS:'),
    liberadasLines
  );

  if (form.observacoesExtra.trim()) {
    lines.push('', b('OBSERVAÇÕES ADICIONAIS:'), form.observacoesExtra.trim());
  }

  const anexos = Array.isArray(form.anexos) ? form.anexos : [];
  if (anexos.length > 0) {
    lines.push('', `${b('ANEXOS:')} ${anexos.length}`);
    for (const att of anexos) {
      const label = att.caption?.trim()
        ? `${att.caption.trim()} (${att.fileName})`
        : att.fileName;
      lines.push(`- ${label}`);
    }
  }

  return lines.join('\n');
}
