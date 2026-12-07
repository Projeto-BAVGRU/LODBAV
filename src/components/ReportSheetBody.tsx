import React from 'react';
import {
  ClipboardCheck,
  ExternalLink,
  FileText,
  Paperclip,
  ShieldAlert,
  Truck,
  Users,
} from 'lucide-react';
import {
  AbsenceReasonType,
  FleetItem,
  ReportAttachment,
  ShiftReportForm,
} from '../types/report';
import {
  calculateDateRangePeriod,
  formatDateBR,
  parseShiftPeriod,
} from '../utils/formatReport';
import { buildVersionStampInfo } from '../utils/reportMapper';

interface ReportSheetBodyProps {
  form: ShiftReportForm;
  onPreviewAttachment?: (attachment: ReportAttachment) => void;
}

function getAbsenceReasonMeta(motivo: AbsenceReasonType): {
  label: string;
  textClass: string;
} {
  if (motivo === 'atestado') {
    return { label: 'Justificada', textClass: 'text-sky-700' };
  }
  if (motivo === 'saida_turno') {
    return { label: 'Durante Turno', textClass: 'text-amber-700' };
  }
  return { label: 'Não Justificado', textClass: 'text-red-700' };
}

export const ReportSheetBody: React.FC<ReportSheetBodyProps> = ({
  form,
  onPreviewAttachment,
}) => {
  const parsed = parseShiftPeriod(form.periodo);
  const dataFormatada = formatDateBR(form.dataTurno) || 'Não informada';
  const turnoName = (form.turno || parsed.turno || '').trim() || 'Não informado';
  const horarioTurno =
    (form.horarioTurno || parsed.horarioTurno || '').trim() || '—';
  const supervisores = form.supervisao.trim() || '—';
  const ltRespo = form.editorLt.trim() || '—';
  const editor = form.editor.trim() || '—';

  const ausencias = form.ausencias;
  const ptsLista = form.ptsLista;
  const vazamentosLista = form.vazamentosLista;

  const frotasFora = form.frotasForaServico;
  const frotasHibernacao = form.frotasHibernacao;
  const frotasLiberadas = form.frotasLiberadas;

  const ocorrenciasExtra = form.observacoesExtra.trim();
  const anexos = Array.isArray(form.anexos) ? form.anexos : [];
  const imageAnexos = anexos.filter((a) => a.mimeType.startsWith('image/'));
  const fileAnexos = anexos.filter((a) => !a.mimeType.startsWith('image/'));
  const versionStamp = buildVersionStampInfo(form);

  const renderFleetSubTable = (
    title: string,
    accentClass: string,
    items: FleetItem[],
    emptyText: string,
    mode: 'fora' | 'hibernacao' | 'liberado'
  ) => {
    return (
      <div className="break-inside-avoid">
        <div
          className={`h-[20px] px-2.5 bg-slate-100/75 border-l-2 ${accentClass} border-b border-slate-200 flex items-center`}
        >
          <span className="text-[10px] font-bold text-slate-800 leading-none">
            {title}
          </span>
        </div>

        {items.length === 0 ? (
          <div className="px-2.5 py-1.5 text-[10px] text-slate-400 italic border-b border-slate-100">
            {emptyText}
          </div>
        ) : (
          <table className="w-full text-left border-collapse table-fixed">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="w-[16%] py-[3px] pl-2.5 pr-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                  Frota nº
                </th>
                {mode === 'hibernacao' ? (
                  <>
                    <th className="w-[15%] py-[3px] px-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                      Data Inicial
                    </th>
                    <th className="w-[15%] py-[3px] px-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                      Data Fim
                    </th>
                    <th className="w-[38%] py-[3px] px-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                      Observações
                    </th>
                    <th className="w-[16%] py-[3px] pl-1.5 pr-2.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                      Período
                    </th>
                  </>
                ) : mode === 'liberado' ? (
                  <>
                    <th className="w-[18%] py-[3px] px-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                      Setor
                    </th>
                    <th className="w-[20%] py-[3px] px-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                      Responsável
                    </th>
                    <th className="w-[33%] py-[3px] px-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                      Observação
                    </th>
                    <th className="w-[13%] py-[3px] pl-1.5 pr-2.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                      Hr. Reg.
                    </th>
                  </>
                ) : (
                  <>
                    <th className="w-[22%] py-[3px] px-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                      Motivo
                    </th>
                    <th className="w-[48%] py-[3px] px-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                      Observações
                    </th>
                    <th className="w-[14%] py-[3px] pl-1.5 pr-2.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                      Hr. Reg.
                    </th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[10.5px] leading-[13.5px]">
              {items.map((item) => {
                const period =
                  mode === 'hibernacao'
                    ? calculateDateRangePeriod(item.dataInicial, item.dataFim)
                    : null;

                return (
                  <tr key={item.id} className="align-top break-inside-avoid">
                    <td className="py-[4px] pl-2.5 pr-1.5 font-mono-report font-semibold text-slate-900 break-words">
                      {item.prefixo}
                    </td>

                    {mode === 'hibernacao' ? (
                      <>
                        <td className="py-[4px] px-1.5 text-slate-800 whitespace-nowrap">
                          {item.dataInicial ? (
                            formatDateBR(item.dataInicial)
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-[4px] px-1.5 text-slate-800 whitespace-nowrap">
                          {item.dataFim ? (
                            formatDateBR(item.dataFim)
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-[4px] px-1.5 text-slate-700 whitespace-pre-wrap break-words">
                          {item.descricao || <span className="text-slate-400">—</span>}
                        </td>
                        <td className="py-[4px] pl-1.5 pr-2.5 font-medium text-slate-800 whitespace-nowrap">
                          {period?.label && !period.isInvalid ? (
                            period.label
                          ) : (
                            <span className="text-slate-400 font-normal">—</span>
                          )}
                        </td>
                      </>
                    ) : mode === 'liberado' ? (
                      <>
                        <td className="py-[4px] px-1.5 font-medium text-slate-800 break-words">
                          {item.motivo || <span className="text-slate-400">—</span>}
                        </td>
                        <td className="py-[4px] px-1.5 text-slate-700 break-words">
                          {item.descricao || <span className="text-slate-400">—</span>}
                        </td>
                        <td className="py-[4px] px-1.5 text-slate-700 whitespace-pre-wrap break-words">
                          {item.observacoes || <span className="text-slate-400">—</span>}
                        </td>
                        <td className="py-[4px] pl-1.5 pr-2.5 font-medium text-slate-800 whitespace-nowrap">
                          {item.horaRegistro || (
                            <span className="text-slate-400 font-normal">—</span>
                          )}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-[4px] px-1.5 font-medium text-slate-800 break-words">
                          {item.motivo || <span className="text-slate-400">—</span>}
                        </td>
                        <td className="py-[4px] px-1.5 text-slate-700 whitespace-pre-wrap break-words">
                          {item.descricao || <span className="text-slate-400">—</span>}
                        </td>
                        <td className="py-[4px] pl-1.5 pr-2.5 font-medium text-slate-800 whitespace-nowrap">
                          {item.horaRegistro || (
                            <span className="text-slate-400 font-normal">—</span>
                          )}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3 text-slate-800">
      {/* Cabeçalho em 3 colunas (faixa editorial limpa, sem caixa fechada) */}
      <div className="border-y border-slate-200 bg-slate-50/60 px-2.5 py-2">
        <div className="grid grid-cols-3 gap-x-4 text-[11px] leading-[15px]">
          <div className="min-w-0 space-y-0.5">
            <div className="break-words">
              <span className="font-semibold text-slate-900">DATA:</span>{' '}
              <span className="text-slate-800">{dataFormatada}</span>
            </div>
            <div className="break-words">
              <span className="font-semibold text-slate-900">TURNO:</span>{' '}
              <span className="font-medium text-slate-800">{turnoName}</span>
            </div>
          </div>

          <div className="min-w-0 space-y-0.5">
            <div className="break-words">
              <span className="font-semibold text-slate-900">Supervisores:</span>{' '}
              <span className="text-slate-800">{supervisores}</span>
            </div>
            <div className="break-words">
              <span className="font-semibold text-slate-900">LT Respo.:</span>{' '}
              <span className="text-slate-800">{ltRespo}</span>
            </div>
          </div>

          <div className="min-w-0 space-y-0.5">
            <div className="break-words">
              <span className="font-semibold text-slate-900">Editor:</span>{' '}
              <span className="text-slate-800">{editor}</span>
            </div>
            <div className="break-words">
              <span className="font-semibold text-slate-900">Horário:</span>{' '}
              <span className="text-slate-800">{horarioTurno}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Selo oficial de versão e última reedição (quando aplicável) */}
      {versionStamp && (
        <div
          className={`px-2.5 py-1.5 border-y text-[9.5px] leading-[13px] break-inside-avoid ${
            versionStamp.tone === 'deleted'
              ? 'bg-red-50/80 border-red-200 text-red-950'
              : versionStamp.tone === 'edited'
                ? 'bg-amber-50/80 border-amber-200 text-amber-950'
                : 'bg-slate-100/80 border-slate-300 text-slate-900'
          }`}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <span className="font-bold tracking-wide">{versionStamp.title}</span>
            <span className="text-[9px] font-medium opacity-90">{versionStamp.detail}</span>
          </div>
          {versionStamp.reason && (
            <div className="mt-0.5 text-[9px] opacity-90 break-words">
              <span className="font-semibold">Motivo:</span> {versionStamp.reason}
            </div>
          )}
        </div>
      )}

      {/* Efetivo / Ausências */}
      <section className="break-inside-avoid">
        <div className="h-[22px] px-2.5 bg-emerald-50/70 border-l-[3px] border-emerald-700 border-b border-emerald-200/80 flex items-center">
          <div className="flex items-center gap-1.5 min-w-0">
            <Users className="w-3 h-3 text-emerald-800 shrink-0" />
            <h4 className="text-[10px] font-bold uppercase tracking-wider text-emerald-950 truncate leading-none">
              Efetivo — Ausências
            </h4>
          </div>
        </div>

        {ausencias.length > 0 ? (
          <table className="w-full text-left border-collapse table-fixed">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="w-[34%] py-[3px] pl-2.5 pr-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                  Nome do colaborador
                </th>
                <th className="w-[21%] py-[3px] px-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                  Ausência
                </th>
                <th className="w-[31%] py-[3px] px-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                  Motivo
                </th>
                <th className="w-[14%] py-[3px] pl-1.5 pr-2.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                  Hr. Saída
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[10.5px] leading-[13.5px]">
              {ausencias.map((item) => {
                const meta = getAbsenceReasonMeta(item.motivo);
                return (
                  <tr key={item.id} className="align-top break-inside-avoid">
                    <td className="py-[4px] pl-2.5 pr-1.5 font-semibold text-slate-900 break-words">
                      {item.nome}
                    </td>
                    <td className={`py-[4px] px-1.5 font-medium whitespace-nowrap ${meta.textClass}`}>
                      {meta.label}
                    </td>
                    <td className="py-[4px] px-1.5 text-slate-700 break-words">
                      {item.observacao || <span className="text-slate-400">—</span>}
                    </td>
                    <td className="py-[4px] pl-1.5 pr-2.5 font-medium text-slate-800 whitespace-nowrap">
                      {item.motivo === 'saida_turno' && item.horarioSaida ? (
                        item.horarioSaida
                      ) : (
                        <span className="text-slate-400 font-normal">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="px-2.5 py-1.5 text-[10px] text-slate-400 italic border-b border-slate-100">
            Nenhuma ausência registrada no turno.
          </div>
        )}
      </section>

      {/* Permissões de Trabalho (PT's) */}
      <section className="break-inside-avoid">
        <div className="h-[22px] px-2.5 bg-emerald-50/70 border-l-[3px] border-emerald-700 border-b border-emerald-200/80 flex items-center">
          <div className="flex items-center gap-1.5 min-w-0">
            <ClipboardCheck className="w-3 h-3 text-emerald-800 shrink-0" />
            <h4 className="text-[10px] font-bold uppercase tracking-wider text-emerald-950 truncate leading-none">
              Permissões de Trabalho (PT&apos;s)
            </h4>
          </div>
        </div>

        {ptsLista.length > 0 ? (
          <table className="w-full text-left border-collapse table-fixed">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="w-[14%] py-[3px] pl-2.5 pr-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                  Nº da PT
                </th>
                <th className="w-[24%] py-[3px] px-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                  Local
                </th>
                <th className="w-[40%] py-[3px] px-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                  Serviço / Descrição
                </th>
                <th className="w-[22%] py-[3px] pl-1.5 pr-2.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                  Emissor
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[10.5px] leading-[13.5px]">
              {ptsLista.map((item) => (
                <tr key={item.id} className="align-top break-inside-avoid">
                  <td className="py-[4px] pl-2.5 pr-1.5 font-semibold text-slate-900 whitespace-nowrap">
                    {item.numero}
                  </td>
                  <td className="py-[4px] px-1.5 text-slate-800 break-words">
                    {item.local || <span className="text-slate-400">—</span>}
                  </td>
                  <td className="py-[4px] px-1.5 text-slate-700 break-words">
                    {item.descricao || <span className="text-slate-400">—</span>}
                  </td>
                  <td className="py-[4px] pl-1.5 pr-2.5 text-slate-800 break-words">
                    {item.emissor || <span className="text-slate-400">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="px-2.5 py-1.5 text-[10px] text-slate-400 italic border-b border-slate-100">
            Nenhuma Permissão de Trabalho emitida no turno.
          </div>
        )}
      </section>

      {/* Segurança Operacional / Vazamento de JET */}
      <section className="break-inside-avoid">
        <div className="h-[22px] px-2.5 bg-emerald-50/70 border-l-[3px] border-emerald-700 border-b border-emerald-200/80 flex items-center">
          <div className="flex items-center gap-1.5 min-w-0">
            <ShieldAlert className="w-3 h-3 text-amber-600 shrink-0" />
            <h4 className="text-[10px] font-bold uppercase tracking-wider text-emerald-950 truncate leading-none">
              Segurança Operacional — Vazamento de JET
            </h4>
          </div>
        </div>

        {vazamentosLista.length > 0 ? (
          <table className="w-full text-left border-collapse table-fixed">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="w-[26%] py-[3px] pl-2.5 pr-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                  Local
                </th>
                <th className="w-[16%] py-[3px] px-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                  Frota
                </th>
                <th className="w-[28%] py-[3px] px-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                  Operador
                </th>
                <th className="w-[15%] py-[3px] px-1.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                  Mantas
                </th>
                <th className="w-[15%] py-[3px] pl-1.5 pr-2.5 text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
                  Hr. Fato
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[10.5px] leading-[13.5px]">
              {vazamentosLista.map((item) => (
                <React.Fragment key={item.id}>
                  <tr className="align-top break-inside-avoid">
                    <td className="py-[4px] pl-2.5 pr-1.5 text-slate-900 break-words">
                      <span className="font-semibold">{item.local || '—'}</span>
                      {item.detalheLocal ? (
                        <span className="text-slate-600"> — {item.detalheLocal}</span>
                      ) : null}
                    </td>
                    <td className="py-[4px] px-1.5 font-mono-report font-semibold text-slate-800 whitespace-nowrap">
                      {item.frota || (
                        <span className="text-slate-400 font-sans font-normal">—</span>
                      )}
                    </td>
                    <td className="py-[4px] px-1.5 text-slate-700 break-words">
                      {item.operador || <span className="text-slate-400">—</span>}
                    </td>
                    <td className="py-[4px] px-1.5 text-slate-800 whitespace-nowrap">
                      {item.usouMantas && item.qtdMantas ? item.qtdMantas : '0'}
                    </td>
                    <td className="py-[4px] pl-1.5 pr-2.5 font-medium text-slate-800 whitespace-nowrap">
                      {item.horaFato || (
                        <span className="text-slate-400 font-normal">—</span>
                      )}
                    </td>
                  </tr>
                  {item.observacoes ? (
                    <tr className="break-inside-avoid !border-t-0">
                      <td colSpan={5} className="pl-2.5 pr-2.5 pb-1.5 pt-0">
                        <div className="border-l-2 border-amber-300 pl-2 py-0.5 text-[10px] leading-[13px] text-slate-600 whitespace-pre-wrap break-words">
                          <span className="font-semibold text-slate-700">Obs.: </span>
                          {item.observacoes}
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="px-2.5 py-1.5 text-[10px] text-slate-400 italic border-b border-slate-100">
            Sem registro de vazamento de JET no turno.
          </div>
        )}
      </section>

      {/* Status Frotas (sem caixa envolvendo sub-caixas) */}
      <section>
        <div className="h-[22px] px-2.5 bg-emerald-50/70 border-l-[3px] border-emerald-700 border-b border-emerald-200/80 flex items-center">
          <div className="flex items-center gap-1.5 min-w-0">
            <Truck className="w-3 h-3 text-emerald-800 shrink-0" />
            <h4 className="text-[10px] font-bold uppercase tracking-wider text-emerald-950 truncate leading-none">
              Status Frotas
            </h4>
          </div>
        </div>

        <div className="mt-2 space-y-3">
          {renderFleetSubTable(
            'Fora de Serviço',
            'border-l-amber-500',
            frotasFora,
            'Nenhuma frota fora de serviço.',
            'fora'
          )}
          {renderFleetSubTable(
            'Em Hibernação',
            'border-l-sky-500',
            frotasHibernacao,
            'Nenhuma frota em hibernação.',
            'hibernacao'
          )}
          {renderFleetSubTable(
            'Liberado',
            'border-l-emerald-600',
            frotasLiberadas,
            'Nenhuma frota liberada.',
            'liberado'
          )}
        </div>
      </section>

      {/* Ocorrências */}
      <section className="break-inside-avoid">
        <div className="h-[22px] px-2.5 bg-emerald-50/70 border-l-[3px] border-emerald-700 border-b border-emerald-200/80 flex items-center">
          <div className="flex items-center gap-1.5 min-w-0">
            <FileText className="w-3 h-3 text-emerald-800 shrink-0" />
            <h4 className="text-[10px] font-bold uppercase tracking-wider text-emerald-950 truncate leading-none">
              Ocorrências / Observações Adicionais
            </h4>
          </div>
        </div>

        {ocorrenciasExtra ? (
          <div className="px-2.5 py-2 text-[10.5px] leading-[15px] text-slate-800 whitespace-pre-wrap break-words border-b border-slate-100">
            {ocorrenciasExtra}
          </div>
        ) : (
          <div className="px-2.5 py-1.5 text-[10px] text-slate-400 italic border-b border-slate-100">
            Nenhuma ocorrência adicional registrada.
          </div>
        )}
      </section>

      {/* Anexos */}
      {anexos.length > 0 && (
        <section>
          <div className="h-[22px] px-2.5 bg-emerald-50/70 border-l-[3px] border-emerald-700 border-b border-emerald-200/80 flex items-center justify-between">
            <div className="flex items-center gap-1.5 min-w-0">
              <Paperclip className="w-3 h-3 text-emerald-800 shrink-0" />
              <h4 className="text-[10px] font-bold uppercase tracking-wider text-emerald-950 truncate leading-none">
                Anexos ({anexos.length})
              </h4>
            </div>
          </div>

          {imageAnexos.length > 0 && (
            <div className="grid grid-cols-2 gap-2.5 pt-2">
              {imageAnexos.map((att) => {
                const isSafe =
                  att.url.startsWith('https://') ||
                  att.url.startsWith('http://') ||
                  att.url.startsWith('blob:');
                if (!isSafe) return null;
                return (
                  <div
                    key={att.id}
                    className="break-inside-avoid border border-slate-200 rounded-[4px] overflow-hidden bg-white"
                  >
                    {onPreviewAttachment ? (
                      <button
                        type="button"
                        onClick={() => onPreviewAttachment(att)}
                        className="block w-full h-[140px] bg-slate-50 overflow-hidden cursor-pointer hover:opacity-95 transition-opacity"
                        title="Clique para ampliar"
                      >
                        <img
                          src={att.url}
                          alt={att.caption || att.fileName}
                          className="w-full h-full object-contain"
                        />
                      </button>
                    ) : (
                      <div className="w-full h-[140px] bg-slate-50 overflow-hidden flex items-center justify-center">
                        <img
                          src={att.url}
                          alt={att.caption || att.fileName}
                          className="w-full h-full object-contain"
                        />
                      </div>
                    )}
                    <div className="px-2 py-1.5 border-t border-slate-100 bg-slate-50/50">
                      {att.caption?.trim() && (
                        <p className="text-[10px] font-semibold text-slate-900 leading-snug break-words">
                          {att.caption.trim()}
                        </p>
                      )}
                      <p className="text-[9px] text-slate-500 truncate">
                        {att.fileName}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {fileAnexos.length > 0 && (
            <div className="mt-2 divide-y divide-slate-100 border-t border-slate-200">
              {fileAnexos.map((att) => {
                const isSafe =
                  att.url.startsWith('https://') ||
                  att.url.startsWith('http://') ||
                  att.url.startsWith('blob:');
                return (
                  <div
                    key={att.id}
                    className="py-1.5 px-2.5 flex items-center justify-between gap-2 text-[10px] break-inside-avoid"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="font-mono text-[9px] font-bold uppercase text-rose-700 shrink-0">
                        PDF
                      </span>
                      <span className="font-semibold text-slate-800 truncate">
                        {att.caption?.trim() ? `${att.caption.trim()} — ` : ''}
                        <span className="font-normal text-slate-600">{att.fileName}</span>
                      </span>
                    </div>
                    {isSafe && (
                      <a
                        href={att.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[9.5px] font-semibold text-emerald-700 hover:underline shrink-0 print:hidden"
                      >
                        Abrir
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
