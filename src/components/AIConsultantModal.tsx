import React, { useState, useEffect, useRef } from 'react';
import { Bot, Send, X, Loader2, Sparkles, Trash2, Mic, Square, Upload } from 'lucide-react';
import { Student } from '../types';
import { pickSupportedAudioMimeType, transcribeAudioBlob } from '../utils/audioTranscribe';
import { askMimirViaFirebaseAI } from '../utils/firebaseAI';

interface AIConsultantModalProps {
  isOpen: boolean;
  student: Student | null;
  onClose: () => void;
}

interface ChatMsg {
  role: 'user' | 'assistant';
  text: string;
  time: string;
}

export const AIConsultantModal: React.FC<AIConsultantModalProps> = ({
  isOpen,
  student,
  onClose,
}) => {
  const studentKey = student?.id || 'general';
  const storageKey = `tj_mimir_history_${studentKey}`;

  const [messages, setMessages] = useState<ChatMsg[]>(() => {
    try {
      const raw = localStorage.getItem(`tj_mimir_history_${studentKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [
      {
        role: 'assistant',
        text: 'Salve, guerreiro! Sou Mimir, o Oráculo Viking. Como posso orientar sua periodização, análise de cargas ou estratégia de força hoje?',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ];
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(`tj_mimir_history_${studentKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed);
          return;
        }
      }
    } catch {}
    setMessages([
      {
        role: 'assistant',
        text: `Salve, guerreiro! Sou Mimir, o Oráculo Viking${student ? ` do atleta ${student.name}` : ''}. Como posso orientar sua periodização, análise de cargas ou estratégia de força hoje?`,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  }, [studentKey]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(messages));
    } catch {}
  }, [messages, storageKey]);

  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingText, setStreamingText] = useState<string>('');
  const [aiEngine, setAiEngine] = useState<'server' | 'firebase'>(() => {
    try {
      const saved = localStorage.getItem('tj_mimir_engine');
      return saved === 'firebase' ? 'firebase' : 'server';
    } catch {
      return 'server';
    }
  });
  const [error, setError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [transcribing, setTranscribing] = useState(false);

  const handleChangeEngine = (next: 'server' | 'firebase') => {
    setAiEngine(next);
    setError(null);
    try {
      localStorage.setItem('tj_mimir_engine', next);
    } catch {}
  };

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const audioUploadRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.onstop = null;
          mediaRecorderRef.current.stream?.getTracks().forEach((t) => t.stop());
          mediaRecorderRef.current.stop();
        } catch {}
      }
    };
  }, []);

  if (!isOpen) return null;

  const runTranscribeBlob = async (blob: Blob) => {
    setTranscribing(true);
    setError(null);
    try {
      const transcript = await transcribeAudioBlob(blob, {
        context: 'Pergunta ou relato de treino de força, periodização, RPE ou powerlifting',
      });
      setPrompt((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
    } catch (err: any) {
      setError(err?.message || 'Não foi possível transcrever o áudio.');
    } finally {
      setTranscribing(false);
    }
  };

  const handleToggleVoiceDictation = async () => {
    if (transcribing || loading) return;
    if (isRecording && mediaRecorderRef.current) {
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      setIsRecording(false);
      try {
        mediaRecorderRef.current.stop();
      } catch {}
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Seu navegador não suporta gravação de microfone. Use o botão de enviar arquivo de áudio.');
      return;
    }

    try {
      setError(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || mimeType || 'audio/webm',
        });
        audioChunksRef.current = [];
        void runTranscribeBlob(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordSeconds(0);
      setIsRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setError('Permissão do microfone negada ou indisponível.');
    }
  };

  const handleUploadAudioFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void runTranscribeBlob(file);
  };

  const handleAsk = async (questionText?: string) => {
    const query = (questionText ?? prompt).trim();
    if (!query || loading) return;

    const userMsg: ChatMsg = {
      role: 'user',
      text: query,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setPrompt('');
    setLoading(true);
    setStreamingText('');
    setError(null);

    try {
      const currentWeek = student?.weeks.find((w) => !w.fin) || student?.weeks[student.weeks.length - 1];
      const studentPayload = student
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
        : null;

      let replyText = '';

      if (aiEngine === 'firebase') {
        replyText = await askMimirViaFirebaseAI(query, studentPayload, (partial) => {
          setStreamingText(partial);
        });
      } else {
        let serverErrorMsg: string | null = null;
        let shouldFallbackToFirebase = false;

        try {
          const res = await fetch('/api/ai-coach', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt: query,
              studentData: studentPayload,
            }),
          });

          const rawBody = await res.text();
          let data: { text?: string; error?: string } = {};
          try {
            data = JSON.parse(rawBody);
          } catch {}

          if (!res.ok || !data.text) {
            serverErrorMsg = data.error || `Erro na requisição (${res.status}).`;
            shouldFallbackToFirebase = res.status >= 500 || res.status === 404;
          } else {
            replyText = data.text;
          }
        } catch (fetchErr: any) {
          serverErrorMsg = fetchErr?.message || 'Falha de conexão com o servidor.';
          shouldFallbackToFirebase = true;
        }

        if (!replyText && shouldFallbackToFirebase) {
          try {
            replyText = await askMimirViaFirebaseAI(query, studentPayload, (partial) => {
              setStreamingText(partial);
            });
          } catch {
            throw new Error(serverErrorMsg || 'Falha ao consultar Mimir.');
          }
        } else if (!replyText) {
          throw new Error(serverErrorMsg || 'A IA não retornou nenhuma resposta.');
        }
      }

      const assistantMsg: ChatMsg = {
        role: 'assistant',
        text: replyText,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      setError(err.message || 'Falha ao consultar Mimir.');
    } finally {
      setStreamingText('');
      setLoading(false);
    }
  };

  const handleClearHistory = () => {
    const initialMsg: ChatMsg = {
      role: 'assistant',
      text: 'Histórico limpo. As runas estão prontas para novas consultas!',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setMessages([initialMsg]);
    try {
      localStorage.removeItem(storageKey);
    } catch {}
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
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
    >
      <div className="bg-[#150c0c] border-t sm:border border-[#d9ac3c] rounded-t-2xl sm:rounded-2xl w-full max-w-2xl h-[92dvh] sm:h-auto sm:max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#3b1b18] bg-[#211312]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full border border-[#d9ac3c] bg-[#4f120e] flex items-center justify-center">
              <Bot className="w-6 h-6 text-[#d9ac3c]" />
            </div>
            <div>
              <h2 className="font-cinzel text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
                Mimir · O Oráculo Viking
              </h2>
              <p className="text-xs text-[#ab9a86]">
                Consultoria técnica com inteligência artificial (respostas salvas automaticamente)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div
              role="group"
              aria-label="Motor de inteligência artificial"
              className="hidden sm:inline-flex items-center p-0.5 rounded-lg bg-[#150c0c] border border-[#3b1b18]"
            >
              <button
                type="button"
                onClick={() => handleChangeEngine('server')}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  aiEngine === 'server'
                    ? 'bg-[#d9ac3c] text-[#17130a]'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                Servidor
              </button>
              <button
                type="button"
                onClick={() => handleChangeEngine('firebase')}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  aiEngine === 'firebase'
                    ? 'bg-[#d9ac3c] text-[#17130a]'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                Firebase AI
              </button>
            </div>
            <button
              onClick={handleClearHistory}
              className="p-1.5 rounded-lg text-[#ab9a86] hover:text-[#c0261c] hover:bg-[#3b1b18] cursor-pointer"
              title="Limpar histórico"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#3b1b18] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Mobile Engine Selector */}
        <div className="sm:hidden flex items-center justify-between px-4 py-2 border-b border-[#3b1b18] bg-[#1a1010] text-[11px]">
          <span className="text-[#ab9a86] font-medium">Motor IA:</span>
          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#120909] border border-[#3b1b18]">
            <button
              type="button"
              onClick={() => handleChangeEngine('server')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                aiEngine === 'server'
                  ? 'bg-[#d9ac3c] text-[#17130a]'
                  : 'text-[#ab9a86]'
              }`}
            >
              Servidor
            </button>
            <button
              type="button"
              onClick={() => handleChangeEngine('firebase')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                aiEngine === 'firebase'
                  ? 'bg-[#d9ac3c] text-[#17130a]'
                  : 'text-[#ab9a86]'
              }`}
            >
              Firebase AI
            </button>
          </div>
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
                  className="text-xs px-3 py-1.5 rounded-full bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] hover:text-[#d9ac3c] transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#d9ac3c]" />
                  {p}
                </button>
              ))}
            </div>
          </div>

          {/* Messages Feed */}
          <div className="space-y-3 pt-2">
            {messages.map((m, idx) => {
              const isAssistant = m.role === 'assistant';
              return (
                <div
                  key={idx}
                  className={`flex ${isAssistant ? 'justify-start' : 'justify-end'}`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-4 py-3 space-y-1.5 shadow-md border ${
                      isAssistant
                        ? 'bg-[#211312] border-[#d9ac3c]/40 text-[#f2e8d2] rounded-bl-sm'
                        : 'bg-gradient-to-br from-[#3d1712] to-[#24100d] border-[#d9ac3c] text-[#f2e8d2] rounded-br-sm'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 text-[10px] text-[#ab9a86]">
                      <span className="font-bold text-[#d9ac3c]">
                        {isAssistant ? '⚔️ Mimir · Oráculo Viking' : 'Você'}
                      </span>
                      <span>{m.time}</span>
                    </div>
                    <p className="text-xs sm:text-sm whitespace-pre-wrap leading-relaxed font-sans">
                      {m.text}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Live Streaming Preview (Firebase AI Logic) */}
          {loading && streamingText && (
            <div className="flex justify-start">
              <div className="max-w-[90%] rounded-2xl px-4 py-3 space-y-1.5 shadow-md border bg-[#211312] border-[#d9ac3c]/40 text-[#f2e8d2] rounded-bl-sm">
                <div className="flex items-center justify-between gap-3 text-[10px] text-[#ab9a86]">
                  <span className="font-bold text-[#d9ac3c]">
                    Mimir · Firebase AI Logic
                  </span>
                  <span>escrevendo...</span>
                </div>
                <p className="text-xs sm:text-sm whitespace-pre-wrap leading-relaxed font-sans">
                  {streamingText}
                </p>
              </div>
            </div>
          )}

          {/* Loading */}
          {loading && !streamingText && (
            <div className="flex flex-col items-center justify-center py-6 space-y-2 text-[#d9ac3c]">
              <Loader2 className="w-6 h-6 animate-spin" />
              <p className="text-xs font-cinzel">
                {aiEngine === 'firebase'
                  ? 'Mimir está consultando o Firebase AI Logic...'
                  : 'Mimir está consultando as runas da força...'}
              </p>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="p-4 rounded-xl bg-[#c0261c]/20 border border-[#c0261c] text-[#f2e8d2] text-xs">
              <strong>Erro:</strong> {error}
            </div>
          )}
        </div>

        {/* Input Footer */}
        <div className="p-3.5 sm:p-4 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:pb-4 border-t border-[#3b1b18] bg-[#150c0c] flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleToggleVoiceDictation()}
            disabled={loading || transcribing}
            className={`min-h-[42px] px-3 rounded-xl border transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50 ${
              isRecording
                ? 'bg-[#c0261c] border-[#c0261c] text-white'
                : 'bg-[#211312] border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c]'
            }`}
            title={isRecording ? 'Parar gravação e transcrever' : 'Ditar pergunta por voz'}
          >
            {transcribing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isRecording ? (
              <>
                <Square className="w-3.5 h-3.5" />
                <span className="text-xs font-bold tabular-nums">{recordSeconds}s</span>
              </>
            ) : (
              <Mic className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => audioUploadRef.current?.click()}
            disabled={loading || transcribing || isRecording}
            className="min-h-[42px] px-3 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#ab9a86] hover:text-[#f2e8d2] transition-colors flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-50"
            title="Enviar arquivo de áudio para transcrever"
          >
            <Upload className="w-4 h-4" />
          </button>
          <input
            ref={audioUploadRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac,.flac"
            onChange={handleUploadAudioFile}
            className="hidden"
          />

          <input
            type="text"
            enterKeyHint="send"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAsk();
            }}
            placeholder={
              transcribing
                ? 'Transcrevendo áudio...'
                : isRecording
                ? 'Ouvindo... clique no botão vermelho para transcrever'
                : 'Pergunte ao Mimir ou dite por voz...'
            }
            className="flex-1 min-w-0 bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-base sm:text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
          />
          <button
            onClick={() => handleAsk()}
            disabled={loading || transcribing || isRecording || !prompt.trim()}
            className="px-4 sm:px-5 py-2.5 min-h-[42px] rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm disabled:opacity-50 hover:brightness-110 transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Perguntar</span>
          </button>
        </div>
      </div>
    </div>
  );
};
