import React, { useState } from 'react';
import { Bot, Send, X, Loader2, Sparkles } from 'lucide-react';
import { Student } from '../types';

interface AIConsultantModalProps {
  isOpen: boolean;
  student: Student | null;
  onClose: () => void;
}

export const AIConsultantModal: React.FC<AIConsultantModalProps> = ({
  isOpen,
  student,
  onClose,
}) => {
  const [prompt, setPrompt] = useState('');
  const [response, setResponse] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleAsk = async (questionText?: string) => {
    const query = (questionText ?? prompt).trim();
    if (!query || loading) return;

    setLoading(true);
    setError(null);
    setResponse(null);

    try {
      const currentWeek = student?.weeks.find((w) => !w.fin) || student?.weeks[student.weeks.length - 1];
      const res = await fetch('/api/ai-coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: query,
          studentData: student
            ? {
                name: student.name,
                modality: student.mod,
                division: student.mod === 'Powerlifting' ? student.division || 'raw_joelheira' : undefined,
                bodyweight: student.bw,
                rm: student.rm,
                recentLogsCount: student.logs.length,
                lastLogs: student.logs.slice(-5),
                lastWeeksCount: student.weeks.length,
                currentWeek: currentWeek
                  ? {
                      phase: currentWeek.ph,
                      pct: currentWeek.p,
                      rpe: currentWeek.r,
                      division: currentWeek.division,
                    }
                  : null,
              }
            : null,
        }),
      });

      const rawBody = await res.text();
      let data: { text?: string; error?: string } = {};
      try {
        data = JSON.parse(rawBody);
      } catch {
        // Non-JSON server response
      }

      if (!res.ok) {
        throw new Error(data.error || `Erro na requisição (${res.status}).`);
      }

      if (!data.text) {
        throw new Error('A IA não retornou nenhuma resposta.');
      }

      setResponse(data.text);
    } catch (err: any) {
      setError(err.message || 'Falha ao consultar Mimir.');
    } finally {
      setLoading(false);
    }
  };

  const PRESETS = [
    'Análise de fadiga e conselho de Deload para este ciclo',
    'Como progredir a carga no Supino sem falhar?',
    'Sugestão de divisão de treinos para Powerlifting',
    'Dicas de nutrição e pré-treino para atleta de força',
  ];

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#3b1b18] bg-[#211312]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full border border-[#d9ac3c] bg-[#4f120e] flex items-center justify-center">
              <Bot className="w-6 h-6 text-[#d9ac3c]" />
            </div>
            <div>
              <h2 className="font-cinzel text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
                Mimir · O Oráculo Viking
              </h2>
              <p className="text-xs text-[#ab9a86]">
                Consultoria técnica com inteligência artificial para o clã
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#3b1b18]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {student && (
            <div className="p-3 rounded-lg bg-[#211312] border border-[#3b1b18] text-xs text-[#ab9a86] flex items-center justify-between">
              <span>
                Atleta selecionado: <strong className="text-[#f2e8d2]">{student.name}</strong> ({student.mod})
              </span>
              <span className="text-[#d9ac3c] font-mono">
                Agach: {student.rm.Agachamento || 0}kg | Sup: {student.rm.Supino || 0}kg | Terra: {student.rm.Terra || 0}kg
              </span>
            </div>
          )}

          {/* Preset Buttons */}
          <div>
            <p className="text-xs text-[#ab9a86] uppercase tracking-wider mb-2 font-medium">
              Perguntas rápidas ao Oráculo:
            </p>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p, i) => (
                <button
                  key={i}
                  onClick={() => {
                    setPrompt(p);
                    handleAsk(p);
                  }}
                  className="text-xs px-3 py-1.5 rounded-full bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] hover:text-[#d9ac3c] transition-colors flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#d9ac3c]" />
                  {p}
                </button>
              ))}
            </div>
          </div>

          {/* Loading */}
          {loading && (
            <div className="flex flex-col items-center justify-center py-10 space-y-3 text-[#d9ac3c]">
              <Loader2 className="w-8 h-8 animate-spin" />
              <p className="text-sm font-cinzel">Mimir está consultando as runas da força...</p>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="p-4 rounded-xl bg-[#c0261c]/20 border border-[#c0261c] text-[#f2e8d2] text-sm">
              <strong>Erro:</strong> {error}
            </div>
          )}

          {/* Response Box */}
          {response && (
            <div className="p-5 rounded-xl bg-[#211312] border border-[#d9ac3c]/40 text-[#f2e8d2] text-sm whitespace-pre-wrap leading-relaxed font-sans shadow-inner">
              <div className="flex items-center gap-2 mb-3 text-[#d9ac3c] font-cinzel text-xs uppercase tracking-widest pb-2 border-b border-[#3b1b18]">
                <span>⚔️ Conselho de Mimir</span>
              </div>
              {response}
            </div>
          )}
        </div>

        {/* Input Footer */}
        <div className="p-4 border-t border-[#3b1b18] bg-[#150c0c] flex gap-2">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAsk();
            }}
            placeholder="Pergunte ao Mimir sobre treino, cargas, RPE..."
            className="flex-1 bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
          />
          <button
            onClick={() => handleAsk()}
            disabled={loading || !prompt.trim()}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm disabled:opacity-50 hover:brightness-110 transition-all flex items-center gap-2"
          >
            <Send className="w-4 h-4" />
            <span>Perguntar</span>
          </button>
        </div>
      </div>
    </div>
  );
};
