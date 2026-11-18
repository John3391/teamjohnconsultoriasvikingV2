import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  FileDown,
  FileText,
  Image as ImageIcon,
  Loader2,
  Share2,
  X,
} from 'lucide-react';
import { Student, TeamStore } from '../types';
import {
  exportWorkoutImage,
  exportWorkoutPDF,
  renderWorkoutSummaryDataUrl,
} from '../utils/pdf';
import { appToast } from './AppDialogHost';

export interface WorkoutExportModalConfig {
  scope: 'tab' | 'week' | 'cycle';
  weekIndex: number;
  tab?: string;
}

interface WorkoutExportModalProps {
  isOpen: boolean;
  store: TeamStore;
  student: Student;
  readOnly: boolean;
  initialConfig: WorkoutExportModalConfig | null;
  onClose: () => void;
}

export const WorkoutExportModal: React.FC<WorkoutExportModalProps> = ({
  isOpen,
  store,
  student,
  readOnly,
  initialConfig,
  onClose,
}) => {
  const availableWeeks = useMemo(
    () =>
      (student.weeks || [])
        .map((w, idx) => ({ w, idx }))
        .filter(({ w }) => !readOnly || Boolean(w.pub)),
    [student.weeks, readOnly]
  );

  const [scope, setScope] = useState<'tab' | 'week' | 'cycle'>('tab');
  const [selectedWeekIdx, setSelectedWeekIdx] = useState<number>(0);
  const [selectedTab, setSelectedTab] = useState<string>('A');
  const [format, setFormat] = useState<'png' | 'jpeg' | 'pdf'>('png');
  const [includeResults, setIncludeResults] = useState<boolean>(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  // Sync defaults whenever the modal opens
  useEffect(() => {
    if (!isOpen) return;
    const initScope = initialConfig?.scope || 'tab';
    const validInitWeek = availableWeeks.find(
      ({ idx }) => idx === initialConfig?.weekIndex
    );
    const nextWeekIdx = validInitWeek
      ? validInitWeek.idx
      : availableWeeks[0]?.idx ?? 0;
    const weekObj = student.weeks?.[nextWeekIdx];
    const tabs = weekObj?.tr && weekObj.tr.length > 0 ? weekObj.tr : ['A', 'B', 'C'];
    const nextTab =
      initialConfig?.tab && tabs.includes(initialConfig.tab)
        ? initialConfig.tab
        : tabs[0] || 'A';

    const hasResultsInTarget =
      initScope === 'cycle'
        ? availableWeeks.some(
            ({ w }) =>
              Boolean(w.fin) ||
              (w.completedTabs?.length || 0) > 0 ||
              (w.ex || []).some(
                (ex) =>
                  Object.values(ex.dn || {}).some(Boolean) ||
                  Object.keys(ex.rpe || {}).length > 0 ||
                  Boolean(ex.fl) ||
                  Boolean(ex.studentNotes?.trim())
              )
          )
        : Boolean(weekObj?.fin) ||
          (initScope === 'tab'
            ? Boolean(weekObj?.completedTabs?.includes(nextTab)) ||
              (weekObj?.ex || [])
                .filter((ex) => ex.d === nextTab)
                .some(
                  (ex) =>
                    Object.values(ex.dn || {}).some(Boolean) ||
                    Object.keys(ex.rpe || {}).length > 0 ||
                    Boolean(ex.fl) ||
                    Boolean(ex.studentNotes?.trim())
                )
            : (weekObj?.completedTabs?.length || 0) > 0 ||
              (weekObj?.ex || []).some(
                (ex) =>
                  Object.values(ex.dn || {}).some(Boolean) ||
                  Object.keys(ex.rpe || {}).length > 0 ||
                  Boolean(ex.fl) ||
                  Boolean(ex.studentNotes?.trim())
              ));

    setScope(initScope);
    setSelectedWeekIdx(nextWeekIdx);
    setSelectedTab(nextTab);
    setFormat(initScope === 'cycle' ? 'pdf' : 'png');
    setIncludeResults(readOnly ? true : hasResultsInTarget);
  }, [isOpen, initialConfig, availableWeeks, student.weeks, readOnly]);

  const selectedWeekObj = student.weeks?.[selectedWeekIdx];
  const availableTabs = useMemo(
    () =>
      selectedWeekObj?.tr && selectedWeekObj.tr.length > 0
        ? selectedWeekObj.tr
        : ['A', 'B', 'C'],
    [selectedWeekObj]
  );

  // Keep selectedTab valid if user changes week
  useEffect(() => {
    if (availableTabs.length > 0 && !availableTabs.includes(selectedTab)) {
      setSelectedTab(availableTabs[0]);
    }
  }, [availableTabs, selectedTab]);

  // Generate live card preview when exporting an image
  useEffect(() => {
    if (!isOpen || format === 'pdf' || availableWeeks.length === 0) {
      setPreviewUrl(null);
      return;
    }
    let cancelled = false;
    setIsPreviewLoading(true);

    const effectiveScope: 'tab' | 'week' = scope === 'tab' ? 'tab' : 'week';
    renderWorkoutSummaryDataUrl({
      store,
      student,
      scope: effectiveScope,
      weekIndex: selectedWeekIdx,
      tabLabel: selectedTab,
      includeResults,
    })
      .then((res) => {
        if (!cancelled) {
          setPreviewUrl(res.dataUrl);
          setIsPreviewLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPreviewUrl(null);
          setIsPreviewLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    format,
    scope,
    selectedWeekIdx,
    selectedTab,
    includeResults,
    store,
    student,
    availableWeeks.length,
  ]);

  if (!isOpen) return null;

  const handleSelectScope = (nextScope: 'tab' | 'week' | 'cycle') => {
    setScope(nextScope);
    if (nextScope === 'cycle' && format !== 'pdf') {
      setFormat('pdf');
    }
  };

  const handleSelectFormat = (nextFormat: 'png' | 'jpeg' | 'pdf') => {
    setFormat(nextFormat);
    if (nextFormat !== 'pdf' && scope === 'cycle') {
      setScope('week');
    }
  };

  const handleExecuteExport = async (action: 'share' | 'download') => {
    if (availableWeeks.length === 0) {
      appToast('Nenhuma semana de treino disponível para exportar.', 'info');
      return;
    }

    setIsExporting(true);
    try {
      if (format === 'pdf') {
        const res = await exportWorkoutPDF({
          store,
          student,
          scope,
          weekIndex: selectedWeekIdx,
          tabLabel: selectedTab,
          onlyPublished: readOnly,
          includeResults,
        });
        if (res.method === 'cancelled') return;
        appToast(
          res.method === 'shared'
            ? `PDF pronto para compartilhar (${res.filename})!`
            : `PDF baixado (${res.filename})!`,
          'success'
        );
      } else {
        const effectiveScope: 'tab' | 'week' = scope === 'tab' ? 'tab' : 'week';
        const res = await exportWorkoutImage({
          store,
          student,
          scope: effectiveScope,
          weekIndex: selectedWeekIdx,
          tabLabel: selectedTab,
          includeResults,
          format,
          action,
        });
        if (res.method === 'cancelled') return;
        appToast(
          res.method === 'shared'
            ? 'Imagem pronta para enviar ou salvar!'
            : `Imagem salva (${res.filename})!`,
          'success'
        );
      }
    } catch (err) {
      appToast(
        err instanceof Error ? err.message : 'Não foi possível exportar o treino.',
        'error'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const effectiveSummaryLabel =
    scope === 'tab'
      ? `Semana ${selectedWeekIdx + 1} · Treino ${selectedTab}`
      : scope === 'week'
      ? `Semana ${selectedWeekIdx + 1} · Todos os treinos`
      : `Ciclo completo (${availableWeeks.length} semana${availableWeeks.length === 1 ? '' : 's'})`;

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="card-viking w-full sm:max-w-lg max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-[#d9ac3c]/60 bg-[#150c0c] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-[#3b1b18] bg-[#1a0f0e] shrink-0">
          <div className="min-w-0">
            <h2 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c] truncate flex items-center gap-2">
              <Share2 className="w-4 h-4 shrink-0" />
              <span>Exportar & Compartilhar Treino</span>
            </h2>
            <p className="text-xs text-[#ab9a86] truncate mt-0.5">
              {student.name} · {effectiveSummaryLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#3b1b18] cursor-pointer"
            aria-label="Fechar janela de exportação"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-sm">
          {availableWeeks.length === 0 ? (
            <div className="p-6 text-center rounded-xl border border-[#3b1b18] bg-[#211312] text-[#ab9a86]">
              Nenhuma semana de treino publicada para exportação.
            </div>
          ) : (
            <>
              {/* Scope Selector */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-[#ab9a86]">
                  1. O que exportar
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'tab' as const, label: 'Treino do Dia' },
                    { id: 'week' as const, label: 'Semana Inteira' },
                    { id: 'cycle' as const, label: 'Ciclo Completo' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectScope(opt.id)}
                      className={`min-h-[48px] px-2.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        scope === opt.id
                          ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                          : 'bg-[#211312] text-[#f2e8d2] border-[#3b1b18] hover:border-[#d9ac3c]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Week + Day Pickers */}
              {scope !== 'cycle' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#ab9a86] mb-1">
                      Semana
                    </label>
                    <select
                      value={selectedWeekIdx}
                      onChange={(e) => setSelectedWeekIdx(Number(e.target.value))}
                      className="w-full min-h-[48px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] focus:outline-none"
                    >
                      {availableWeeks.map(({ w, idx }) => (
                        <option key={idx} value={idx}>
                          Semana {idx + 1} · {w.ph}
                        </option>
                      ))}
                    </select>
                  </div>

                  {scope === 'tab' && (
                    <div>
                      <label className="block text-xs font-bold text-[#ab9a86] mb-1">
                        Dia do Treino
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {availableTabs.map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setSelectedTab(t)}
                            className={`min-w-[48px] min-h-[48px] px-3 rounded-xl text-sm font-bold border transition-colors cursor-pointer ${
                              selectedTab === t
                                ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                : 'bg-[#211312] text-[#f2e8d2] border-[#3b1b18] hover:border-[#d9ac3c]'
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Content Mode (Results vs Clean Prescription) */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-[#ab9a86]">
                  2. Conteúdo do resumo
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIncludeResults(true)}
                    className={`min-h-[48px] px-3 py-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      includeResults
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                    }`}
                  >
                    {includeResults && <Check className="w-4 h-4 shrink-0" />}
                    <span>Resultados + Treino</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIncludeResults(false)}
                    className={`min-h-[48px] px-3 py-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      !includeResults
                        ? 'bg-[#d9ac3c]/20 border-[#d9ac3c] text-[#d9ac3c]'
                        : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                    }`}
                  >
                    {!includeResults && <Check className="w-4 h-4 shrink-0" />}
                    <span>Somente Prescrição</span>
                  </button>
                </div>
              </div>

              {/* Format Selector */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-[#ab9a86]">
                  3. Formato de saída
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectFormat('png')}
                    className={`min-h-[48px] px-2.5 py-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      format === 'png'
                        ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                        : 'bg-[#211312] text-[#f2e8d2] border-[#3b1b18] hover:border-[#d9ac3c]'
                    }`}
                  >
                    <ImageIcon className="w-4 h-4 shrink-0" />
                    <span>Imagem PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectFormat('jpeg')}
                    className={`min-h-[48px] px-2.5 py-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      format === 'jpeg'
                        ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                        : 'bg-[#211312] text-[#f2e8d2] border-[#3b1b18] hover:border-[#d9ac3c]'
                    }`}
                  >
                    <ImageIcon className="w-4 h-4 shrink-0" />
                    <span>Imagem JPG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectFormat('pdf')}
                    className={`min-h-[48px] px-2.5 py-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      format === 'pdf'
                        ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                        : 'bg-[#211312] text-[#f2e8d2] border-[#3b1b18] hover:border-[#d9ac3c]'
                    }`}
                  >
                    <FileText className="w-4 h-4 shrink-0" />
                    <span>PDF (A4)</span>
                  </button>
                </div>
                {scope === 'cycle' && (
                  <p className="text-[11px] text-[#ab9a86]">
                    O ciclo completo é exportado como documento PDF A4 paginado. Ao escolher Imagem, o resumo alterna para a semana selecionada.
                  </p>
                )}
              </div>

              {/* Live Visual Preview for Image Mode */}
              {format !== 'pdf' ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-[#ab9a86]">
                    <span className="font-bold uppercase tracking-wider">Prévia do card</span>
                    <span>Pronto para WhatsApp & Redes</span>
                  </div>
                  <div className="rounded-xl border border-[#3b1b18] bg-[#090505] p-2 max-h-[38vh] overflow-y-auto">
                    {isPreviewLoading ? (
                      <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[#ab9a86]">
                        <Loader2 className="w-5 h-5 animate-spin text-[#d9ac3c]" />
                        <span>Gerando prévia do resumo...</span>
                      </div>
                    ) : previewUrl ? (
                      <img
                        src={previewUrl}
                        alt="Prévia do card de resumo do treino"
                        className="w-full h-auto rounded-lg block"
                      />
                    ) : (
                      <div className="py-8 text-center text-xs text-[#ab9a86]">
                        Não foi possível renderizar a prévia desta semana.
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl border border-[#3b1b18] bg-[#211312] space-y-1.5 text-xs text-[#c2b29d]">
                  <p className="font-bold text-[#f2e8d2] flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-[#d9ac3c]" />
                    <span>Documento PDF A4 estruturado</span>
                  </p>
                  <p>
                    Inclui cabeçalho do atleta, 1RMs de referência, tabela completa de séries, cargas, descansos, observações do treinador
                    {includeResults ? ' e séries/RPEs realizados.' : '.'}
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 border-t border-[#3b1b18] bg-[#1a0f0e] shrink-0 flex flex-wrap items-center gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {format !== 'pdf' ? (
            <>
              <button
                type="button"
                disabled={isExporting || availableWeeks.length === 0}
                onClick={() => handleExecuteExport('download')}
                className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#d9ac3c]" />
                <span>Baixar {format === 'jpeg' ? 'JPG' : 'PNG'}</span>
              </button>
              <button
                type="button"
                disabled={isExporting || availableWeeks.length === 0}
                onClick={() => handleExecuteExport('share')}
                className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-sm font-bold flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-50 shadow-md cursor-pointer"
              >
                {isExporting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Share2 className="w-4 h-4" />
                )}
                <span>{readOnly ? 'Compartilhar Resultados' : 'Enviar / Compartilhar'}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={isExporting || availableWeeks.length === 0}
              onClick={() => handleExecuteExport('share')}
              className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-sm font-bold flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-50 shadow-md cursor-pointer"
            >
              {isExporting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileDown className="w-4 h-4" />
              )}
              <span>Gerar e Baixar / Compartilhar PDF</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
