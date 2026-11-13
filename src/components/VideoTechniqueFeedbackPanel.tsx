import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  Loader2,
  Camera,
  CheckCircle2,
  MessageSquarePlus,
  BookOpen,
  AlertCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { ExerciseLibraryItem, Student, VideoFeedbackResult } from '../types';
import { getDivisionMeta, getExerciseStandardDescription, matchLibraryExercise } from '../utils/calc';

interface VideoTechniqueFeedbackPanelProps {
  lib: ExerciseLibraryItem[];
  student?: Student;
  initialHint?: string | null;
  fixedExercise?: ExerciseLibraryItem | null;
  athleteMessage?: string;
  getVideoElement?: () => HTMLVideoElement | null;
  onUseInChat?: (summaryText: string, exerciseName: string) => void;
  defaultOpen?: boolean;
}

const captureVideoFrame = (
  videoEl: HTMLVideoElement | null | undefined
): { base64: string; mimeType: string } | null => {
  if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth || !videoEl.videoHeight) {
    return null;
  }
  try {
    const maxW = 640;
    const scale = Math.min(1, maxW / videoEl.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(videoEl.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(videoEl.videoHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    const base64 = dataUrl.split(',')[1];
    if (!base64) return null;
    return { base64, mimeType: 'image/jpeg' };
  } catch {
    return null;
  }
};

export const VideoTechniqueFeedbackPanel: React.FC<VideoTechniqueFeedbackPanelProps> = ({
  lib,
  student,
  initialHint,
  fixedExercise,
  athleteMessage,
  getVideoElement,
  onUseInChat,
  defaultOpen = false,
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [showStandardDetails, setShowStandardDetails] = useState(false);

  // Deduplicated clean exercise options prioritizing base exercises (no modifier suffix) and student's exercises
  const selectableExercises = useMemo(() => {
    const studentExNames = new Set<string>();
    student?.weeks.forEach((w) => w.ex.forEach((x) => studentExNames.add(x.n)));

    const baseItems = lib.filter((item) => !/\(.*v\d+\)$/i.test(item.n));
    const pool = baseItems.length > 0 ? baseItems : lib;

    return [...pool].sort((a, b) => {
      const aStudent = studentExNames.has(a.n) ? 0 : 1;
      const bStudent = studentExNames.has(b.n) ? 0 : 1;
      if (aStudent !== bStudent) return aStudent - bStudent;
      return a.n.localeCompare(b.n, 'pt-BR');
    });
  }, [lib, student]);

  const matchedDefault = useMemo(() => {
    if (fixedExercise) return fixedExercise;
    return (
      matchLibraryExercise(initialHint, lib) ||
      matchLibraryExercise(athleteMessage, lib) ||
      selectableExercises[0]
    );
  }, [fixedExercise, initialHint, athleteMessage, lib, selectableExercises]);

  const [selectedExName, setSelectedExName] = useState<string>(
    matchedDefault?.n || 'Agachamento'
  );
  const [includeFrame, setIncludeFrame] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VideoFeedbackResult | null>(null);

  useEffect(() => {
    if (fixedExercise?.n) {
      setSelectedExName(fixedExercise.n);
      setResult(null);
      setError(null);
    }
  }, [fixedExercise?.n]);

  const activeLibItem = useMemo(() => {
    if (fixedExercise) return fixedExercise;
    return (
      lib.find((item) => item.n.toLowerCase() === selectedExName.toLowerCase()) ||
      matchedDefault
    );
  }, [fixedExercise, lib, selectedExName, matchedDefault]);

  const activeExName = fixedExercise?.n || activeLibItem?.n || selectedExName;
  const standard = useMemo(
    () => getExerciseStandardDescription(activeExName, activeLibItem),
    [activeExName, activeLibItem]
  );

  // Find student's matching prescribed exercise metadata if available
  const prescribedExMeta = useMemo(() => {
    if (!student) return null;
    for (let i = student.weeks.length - 1; i >= 0; i--) {
      const found = student.weeks[i].ex.find(
        (x) => x.n.toLowerCase() === activeExName.toLowerCase()
      );
      if (found) return found;
    }
    return null;
  }, [student, activeExName]);

  const handleAnalyze = async () => {
    setLoading(true);
    setError(null);

    try {
      const videoEl = getVideoElement?.() || null;
      const frame = includeFrame ? captureVideoFrame(videoEl) : null;

      const divisionLabel =
        student?.mod === 'Powerlifting'
          ? getDivisionMeta(student.division).label
          : student?.mod;

      const studentNote =
        student?.techniqueNotes?.[activeExName] ||
        student?.techniqueNotes?.[activeLibItem?.n || ''];

      const resp = await fetch('/api/ai-video-feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          exerciseName: activeExName,
          muscleGroup: activeLibItem?.g || 'Pernas',
          libraryDescription: standard.summary,
          method: prescribedExMeta?.method || activeLibItem?.defaultMethod,
          methodDetail: prescribedExMeta?.methodDetail || activeLibItem?.defaultMethodDetail,
          studentDivision: divisionLabel,
          studentNote,
          athleteMessage,
          frameBase64: frame?.base64,
          frameMimeType: frame?.mimeType,
        }),
      });

      const rawText = await resp.text();
      let data: any = null;
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch {
        data = null;
      }
      if (!resp.ok || !data) {
        throw new Error(
          data?.error ||
            `Falha ao gerar correções técnicas com IA (HTTP ${resp.status}).`
        );
      }

      setResult(data as VideoFeedbackResult);
    } catch (err: any) {
      setError(err?.message || 'Não foi possível gerar a análise técnica agora.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-1.5 rounded-xl border border-[#d9ac3c]/40 bg-[#120a09]/90 overflow-hidden">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left bg-[#1a0f0e] hover:bg-[#241513] transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-1.5 text-[11px] font-bold text-[#d9ac3c]">
          <Sparkles className="w-3.5 h-3.5 flex-none" />
          <span>Análise Técnica IA (Postura · Profundidade · Trajetória)</span>
        </span>
        {isOpen ? (
          <ChevronUp className="w-3.5 h-3.5 text-[#ab9a86] flex-none" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-[#ab9a86] flex-none" />
        )}
      </button>

      {isOpen && (
        <div className="p-3 space-y-2.5 text-xs border-t border-[#3b1b18]">
          {/* Exercise selector + frame capture option */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            {!fixedExercise ? (
              <div className="flex-1 min-w-0">
                <label className="block text-[10px] font-semibold text-[#ab9a86] mb-1">
                  Exercício base da Biblioteca
                </label>
                <select
                  value={activeExName}
                  onChange={(e) => {
                    setSelectedExName(e.target.value);
                    setResult(null);
                  }}
                  className="w-full bg-[#1a0f0e] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-xs text-[#f2e8d2] focus:outline-none"
                >
                  {selectableExercises.map((ex) => (
                    <option key={ex.n} value={ex.n}>
                      {ex.n} ({ex.g})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="flex-1 text-[11px] text-[#f2e8d2]">
                <span className="text-[#ab9a86]">Referência da Biblioteca: </span>
                <strong className="text-[#d9ac3c]">{activeExName}</strong> ({activeLibItem?.g})
              </div>
            )}

            {getVideoElement && (
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[#ab9a86] cursor-pointer select-none sm:pt-4">
                <input
                  type="checkbox"
                  checked={includeFrame}
                  onChange={(e) => setIncludeFrame(e.target.checked)}
                  className="accent-[#d9ac3c] rounded"
                />
                <Camera className="w-3.5 h-3.5 text-[#d9ac3c]" />
                <span>Ler frame pausado</span>
              </label>
            )}
          </div>

          {/* Library Standard Preview Toggle */}
          <div className="rounded-lg bg-[#1a0f0e] border border-[#3b1b18] px-2.5 py-2 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold text-[#d9ac3c] flex items-center gap-1">
                <BookOpen className="w-3 h-3" />
                <span>Padrão da Biblioteca · {activeExName}</span>
              </span>
              <button
                type="button"
                onClick={() => setShowStandardDetails((v) => !v)}
                className="text-[10px] text-[#ab9a86] hover:text-[#d9ac3c] cursor-pointer"
              >
                {showStandardDetails ? 'Ocultar base' : 'Ver critérios'}
              </button>
            </div>
            {showStandardDetails ? (
              <div className="text-[11px] text-[#ab9a86] space-y-1 pt-1 border-t border-[#3b1b18]/60 leading-relaxed">
                {activeLibItem?.desc && (
                  <p className="text-[#f2e8d2] whitespace-pre-wrap">{activeLibItem.desc}</p>
                )}
                {!activeLibItem?.desc && (
                  <>
                    <p>
                      <strong className="text-[#f2e8d2]">Postura:</strong> {standard.postura}
                    </p>
                    <p>
                      <strong className="text-[#f2e8d2]">Profundidade:</strong>{' '}
                      {standard.profundidade}
                    </p>
                    <p>
                      <strong className="text-[#f2e8d2]">Trajetória:</strong> {standard.trajetoria}
                    </p>
                  </>
                )}
              </div>
            ) : (
              <p className="text-[10px] text-[#ab9a86] truncate">
                {activeLibItem?.desc || standard.postura}
              </p>
            )}
          </div>

          {/* Analyze CTA */}
          <button
            type="button"
            disabled={loading}
            onClick={handleAnalyze}
            className="w-full py-2 px-3 rounded-lg bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs flex items-center justify-center gap-1.5 hover:brightness-110 disabled:opacity-50 cursor-pointer shadow-sm"
          >
            {loading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Analisando técnica com base na biblioteca...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {result ? 'Reanalisar Vídeo (IA)' : 'Sugerir Correções Técnicas (IA)'}
                </span>
              </>
            )}
          </button>

          {error && (
            <div className="p-2.5 rounded-lg bg-[#c0261c]/15 border border-[#c0261c]/60 text-[11px] text-[#f2e8d2] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-[#c0261c] flex-none mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Structured 3-Pillar Results */}
          {result && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-[10px] text-[#ab9a86]">
                <span className="font-semibold text-[#d9ac3c]">
                  Sugestões Técnicas · {activeExName}
                </span>
                <span>
                  {result.usedFrame
                    ? '📸 Análise com frame do vídeo + biblioteca'
                    : '📘 Análise baseada no padrão da biblioteca'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2">
                <div className="p-2.5 rounded-lg bg-[#1a0f0e] border-l-2 border-l-[#d9ac3c] border border-[#3b1b18] space-y-0.5">
                  <strong className="text-[11px] text-[#d9ac3c] block">🧍 Postura</strong>
                  <p className="text-[11px] text-[#f2e8d2] leading-relaxed">{result.postura}</p>
                </div>

                <div className="p-2.5 rounded-lg bg-[#1a0f0e] border-l-2 border-l-[#6fa8bf] border border-[#3b1b18] space-y-0.5">
                  <strong className="text-[11px] text-[#6fa8bf] block">📏 Profundidade</strong>
                  <p className="text-[11px] text-[#f2e8d2] leading-relaxed">
                    {result.profundidade}
                  </p>
                </div>

                <div className="p-2.5 rounded-lg bg-[#1a0f0e] border-l-2 border-l-[#4ade80] border border-[#3b1b18] space-y-0.5">
                  <strong className="text-[11px] text-[#4ade80] block">📈 Trajetória</strong>
                  <p className="text-[11px] text-[#f2e8d2] leading-relaxed">
                    {result.trajetoria}
                  </p>
                </div>
              </div>

              {result.checklist?.length > 0 && (
                <div className="p-2.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] space-y-1">
                  <span className="text-[10px] font-bold text-[#ab9a86] uppercase tracking-wider block">
                    Checklist rápido do vídeo
                  </span>
                  <ul className="space-y-1">
                    {result.checklist.map((item, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-1.5 text-[11px] text-[#f2e8d2]/90"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#d9ac3c] flex-none mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {onUseInChat && result.resumoChat && (
                <button
                  type="button"
                  onClick={() => onUseInChat(result.resumoChat, activeExName)}
                  className="w-full py-2 px-3 rounded-lg bg-[#211312] border border-[#d9ac3c]/60 hover:bg-[#d9ac3c] hover:text-black text-[#d9ac3c] font-bold text-[11px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" />
                  <span>Usar sugestão como resposta no Chat</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
