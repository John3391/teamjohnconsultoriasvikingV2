import React, { useState, useEffect, useRef, useMemo } from 'react';
import { ChatMessage, ChatMediaType, Student, TeamStore } from '../types';
import { getDivisionMeta, iso, uid } from '../utils/calc';
import { IMAGE_ACCEPT_ATTR, prepareChatImageForUpload } from '../utils/imageUpload';
import {
  sendChatMessage,
  markChatMessagesRead,
  deleteChatMessage,
  uploadChatMedia,
  isFirestoreMediaUrl,
  resolveFirestoreChatMedia,
  normalizePlayableMediaUrl,
  getAppMediaCompatUrl,
} from '../utils/storage';
import {
  Send,
  Video,
  Image as ImageIcon,
  Mic,
  Square,
  Link2,
  Tag,
  Trash2,
  Check,
  CheckCheck,
  Search,
  ChevronLeft,
  X,
  ExternalLink,
  Loader2,
  MessageSquare,
  PlayCircle,
  Clock,
  ClipboardCheck,
  AlertTriangle,
  ShieldAlert,
  FileText,
  Copy,
} from 'lucide-react';
import { VideoTechniqueFeedbackPanel } from '../components/VideoTechniqueFeedbackPanel';
import { appToast } from '../components/AppDialogHost';
import { transcribeAudioBlob, transcribeAudioUrl } from '../utils/audioTranscribe';

interface ChatViewProps {
  store: TeamStore;
  student: Student;
  messages: ChatMessage[];
  viewerRole: 'c' | 'a';
  onSelectStudentId: (id: string) => void;
  initialExerciseRef?: string | null;
  onClearInitialExerciseRef?: () => void;
  hasTopQuickBar?: boolean;
}

const VIDEO_URL_EXT_REGEX =
  /\.(mp4|mov|webm|m4v|mkv|avi|3gp|3g2|mts|m2ts|ts|flv|wmv|mpeg|mpg|ogv)(\?|#|$)/i;

const getAppMediaRelativePath = (url?: string | null): string | null => {
  if (!url) return null;
  if (url.startsWith('/api/chat/media/')) return url.split('#')[0];
  try {
    const parsed = new URL(url);
    if (parsed.pathname.startsWith('/api/chat/media/')) {
      return `${parsed.pathname}${parsed.search}`;
    }
  } catch {}
  return null;
};

const ALLOWED_VIDEO_EXTS = new Set([
  'mp4',
  'mov',
  'webm',
  'm4v',
  '3gp',
  'mkv',
  'avi',
  'mpeg',
  'mpg',
  'mts',
  'ts',
  'ogv',
]);

const getFileExtension = (name?: string | null): string => {
  if (!name) return '';
  const clean = name.split('?')[0].split('#')[0];
  const idx = clean.lastIndexOf('.');
  return idx >= 0 ? clean.slice(idx + 1).toLowerCase() : '';
};

const getPlayableVideoSrc = (url: string): string => {
  if (!url || url.startsWith('blob:') || url.includes('#') || url.includes('compat=1')) return url;
  return `${url}#t=0.001`;
};

const getEmbedVideoInfo = (url?: string | null) => {
  const normalized = normalizePlayableMediaUrl(url);
  if (!normalized) return null;
  const ytMatch = normalized.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/))([\w-]{11})/);
  if (ytMatch) {
    return { type: 'iframe' as const, src: `https://www.youtube.com/embed/${ytMatch[1]}?playsinline=1&rel=0` };
  }
  const vimeoMatch = normalized.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch) {
    return { type: 'iframe' as const, src: `https://player.vimeo.com/video/${vimeoMatch[1]}?playsinline=1` };
  }
  const driveMatch =
    normalized.match(/drive\.google\.com\/file\/d\/([\w-]+)/i) ||
    normalized.match(/drive\.google\.com\/open\?id=([\w-]+)/i) ||
    normalized.match(/drive\.google\.com\/uc\?(?:[^#]*&)?id=([\w-]+)/i);
  if (driveMatch) {
    return { type: 'iframe' as const, src: `https://drive.google.com/file/d/${driveMatch[1]}/preview` };
  }
  if (VIDEO_URL_EXT_REGEX.test(normalized) || normalized.includes('/api/chat/media/')) {
    return { type: 'video' as const, src: normalized };
  }
  return null;
};

const formatTimeShort = (isoStr: string) => {
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
};

const formatDateGroup = (isoStr: string) => {
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  const key = iso(d);
  if (key === iso(today)) return 'Hoje';
  if (key === iso(yesterday)) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const getMediaPreviewLabel = (msg: ChatMessage) => {
  if (msg.mediaType === 'video') return `🎥 ${msg.text || msg.mediaName || 'Vídeo enviado'}`;
  if (msg.mediaType === 'image') return `📷 ${msg.text || 'Foto enviada'}`;
  if (msg.mediaType === 'audio') return `🎤 ${msg.text || 'Mensagem de voz'}`;
  if (msg.mediaType === 'link') return `🔗 ${msg.text || 'Link de vídeo'}`;
  return msg.text;
};

export const ChatView: React.FC<ChatViewProps> = ({
  store,
  student,
  messages,
  viewerRole,
  onSelectStudentId,
  initialExerciseRef,
  onClearInitialExerciseRef,
  hasTopQuickBar = false,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [mobileShowThread, setMobileShowThread] = useState<boolean>(viewerRole === 'a');
  const [text, setText] = useState('');
  const [exerciseRef, setExerciseRef] = useState<string>('');
  const [showExercisePicker, setShowExercisePicker] = useState(false);

  // Staged file attachment (video / image / recorded audio)
  const [stagedFile, setStagedFile] = useState<{
    blob: Blob;
    name: string;
    mediaType: 'video' | 'image' | 'audio';
    previewUrl: string;
  } | null>(null);

  // External video link input
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');

  // Audio recording
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  // Upload & sending state
  const [sending, setSending] = useState(false);
  const [convertingMedia, setConvertingMedia] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  // Calibrated chat thread triage (Coach-only, Gemini Decision 1)
  const [chatTriageLoading, setChatTriageLoading] = useState(false);
  const [chatTriageError, setChatTriageError] = useState<string | null>(null);
  const [chatTriageResult, setChatTriageResult] = useState<{
    studentId: string;
    isPainOrInjury: { probability: number; confidence: number; flagged: boolean };
    needsSameDayReply: { probability: number; confidence: number; flagged: boolean };
    category: { choice: string; label: string; confidence: number };
    urgency: { score: number; normalizedPct: number; topLevelLabel: string; confidence: number };
  } | null>(null);

  useEffect(() => {
    setChatTriageError(null);
    setChatTriageResult((prev) => (prev && prev.studentId === student.id ? prev : null));
  }, [student.id]);
  const [uploadFailed, setUploadFailed] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [failedVideoIds, setFailedVideoIds] = useState<Record<string, boolean>>({});
  const [videoAltSrcMap, setVideoAltSrcMap] = useState<Record<string, string>>({});
  const [videoRetryKeys, setVideoRetryKeys] = useState<Record<string, number>>({});
  const [videoLoadedIds, setVideoLoadedIds] = useState<Record<string, boolean>>({});
  const [failedImageIds, setFailedImageIds] = useState<Record<string, boolean>>({});
  const [imageAltSrcMap, setImageAltSrcMap] = useState<Record<string, string>>({});
  const [resolvedCloudMedia, setResolvedCloudMedia] = useState<
    Record<string, { url: string; mimeType: string; name: string }>
  >({});
  const [failedCloudMediaIds, setFailedCloudMediaIds] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Lightbox for zoomed image
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);

  const videoInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const handledVideoErrKeyRef = useRef<Record<string, string>>({});
  const inFlightCloudIdsRef = useRef<Set<string>>(new Set());
  const isMountedRef = useRef(true);

  // Apply initial exercise tag if navigated from workout view
  useEffect(() => {
    if (initialExerciseRef) {
      setExerciseRef(initialExerciseRef);
      setMobileShowThread(true);
      onClearInitialExerciseRef?.();
    }
  }, [initialExerciseRef]);

  useEffect(() => {
    if (viewerRole === 'a') {
      setMobileShowThread(true);
    }
  }, [viewerRole]);

  // Clean up object URLs on unmount or replacement
  useEffect(() => {
    return () => {
      if (stagedFile?.previewUrl) {
        URL.revokeObjectURL(stagedFile.previewUrl);
      }
    };
  }, [stagedFile]);

  // Clean up any active audio recorder & interval on unmount
  const [audioTranscripts, setAudioTranscripts] = useState<Record<string, string>>({});
  const [transcribingMsgIds, setTranscribingMsgIds] = useState<Record<string, boolean>>({});
  const [transcribeErrByMsgId, setTranscribeErrByMsgId] = useState<Record<string, string>>({});
  const [transcribingStagedAudio, setTranscribingStagedAudio] = useState(false);

  const handleTranscribeMessageAudio = async (msgId: string, audioUrl: string) => {
    if (!audioUrl || transcribingMsgIds[msgId]) return;
    setTranscribingMsgIds((prev) => ({ ...prev, [msgId]: true }));
    setTranscribeErrByMsgId((prev) => {
      const next = { ...prev };
      delete next[msgId];
      return next;
    });
    try {
      const transcript = await transcribeAudioUrl(audioUrl, {
        context: 'Mensagem de voz entre treinador e aluno de musculação e powerlifting',
      });
      setAudioTranscripts((prev) => ({ ...prev, [msgId]: transcript }));
    } catch (err: any) {
      setTranscribeErrByMsgId((prev) => ({
        ...prev,
        [msgId]: err?.message || 'Erro ao transcrever este áudio.',
      }));
    } finally {
      setTranscribingMsgIds((prev) => ({ ...prev, [msgId]: false }));
    }
  };

  const handleTranscribeStagedAudio = async () => {
    if (!stagedFile || stagedFile.mediaType !== 'audio' || transcribingStagedAudio) return;
    setTranscribingStagedAudio(true);
    setErrorMsg(null);
    try {
      const transcript = await transcribeAudioBlob(stagedFile.blob, {
        context: 'Mensagem de voz no chat de consultoria de treino',
      });
      setText((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
      appToast('Áudio transcrito para o campo de mensagem.', 'success');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível transcrever o áudio gravado.');
    } finally {
      setTranscribingStagedAudio(false);
    }
  };

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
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

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Thread messages for the active student
  const threadMessages = useMemo(() => {
    return messages
      .filter((m) => m.studentId === student.id)
      .sort((a, b) => (a.createdAt > b.createdAt ? 1 : -1));
  }, [messages, student.id]);

  // Resolve firestore-media:// attachments into local blob URLs
  useEffect(() => {
    const pending = threadMessages.filter(
      (msg) =>
        isFirestoreMediaUrl(msg.mediaUrl) &&
        !resolvedCloudMedia[msg.id] &&
        !failedCloudMediaIds[msg.id] &&
        !inFlightCloudIdsRef.current.has(msg.id)
    );
    if (pending.length === 0) return;

    pending.forEach((msg) => {
      inFlightCloudIdsRef.current.add(msg.id);
      resolveFirestoreChatMedia(msg.mediaUrl!)
        .then((resolved) => {
          if (!isMountedRef.current) return;
          setResolvedCloudMedia((prev) => ({ ...prev, [msg.id]: resolved }));
        })
        .catch(() => {
          if (!isMountedRef.current) return;
          setFailedCloudMediaIds((prev) => ({ ...prev, [msg.id]: true }));
        })
        .finally(() => {
          inFlightCloudIdsRef.current.delete(msg.id);
        });
    });
  }, [threadMessages, resolvedCloudMedia, failedCloudMediaIds]);

  // Auto-mark messages as read when viewing thread
  useEffect(() => {
    if (!student?.id) return;
    if (viewerRole === 'c' && !mobileShowThread && typeof window !== 'undefined' && window.innerWidth < 768) {
      return;
    }
    markChatMessagesRead(messages, student.id, viewerRole).catch(() => {});
  }, [messages, student.id, viewerRole, mobileShowThread]);

  // Auto-scroll to newest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [threadMessages.length, student.id]);

  // Coach inbox conversations sorted by unread & most recent
  const coachConversations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return store.students
      .filter((s) => !q || s.name.toLowerCase().includes(q) || s.mod.toLowerCase().includes(q))
      .map((s) => {
        const sMsgs = messages
          .filter((m) => m.studentId === s.id)
          .sort((a, b) => (a.createdAt > b.createdAt ? 1 : -1));
        const lastMsg = sMsgs.length > 0 ? sMsgs[sMsgs.length - 1] : null;
        const unreadCount = sMsgs.filter((m) => m.senderRole === 'a' && !m.readByCoach).length;
        return { student: s, lastMsg, unreadCount, totalCount: sMsgs.length };
      })
      .sort((a, b) => {
        if (b.unreadCount !== a.unreadCount) return b.unreadCount - a.unreadCount;
        const aTime = a.lastMsg?.createdAt || '';
        const bTime = b.lastMsg?.createdAt || '';
        if (bTime !== aTime) return bTime > aTime ? 1 : -1;
        return a.student.name.localeCompare(b.student.name);
      });
  }, [store.students, messages, searchTerm]);

  // Available exercises in student's weeks for context tagging
  const quickExerciseTags = useMemo(() => {
    const tags: string[] = [];
    const seen = new Set<string>();
    const activeWkIdx = student.weeks.findIndex((w) => !w.fin);
    const orderedWeeks =
      activeWkIdx >= 0
        ? [{ w: student.weeks[activeWkIdx], idx: activeWkIdx }]
        : student.weeks.slice(-1).map((w, i) => ({ w, idx: Math.max(0, student.weeks.length - 1 + i) }));

    orderedWeeks.forEach(({ w, idx }) => {
      w.ex.forEach((x) => {
        const label = `${x.n} · Sem ${idx + 1} (${x.d})`;
        if (!seen.has(label)) {
          seen.add(label);
          tags.push(label);
        }
      });
    });
    return tags;
  }, [student.weeks]);

  const handlePickFile = async (file: File | undefined, type: 'video' | 'image') => {
    if (!file) return;
    setErrorMsg(null);
    setUploadFailed(false);

    if (file.size === 0) {
      setErrorMsg('O arquivo selecionado está vazio (0 bytes). Escolha outro arquivo.');
      return;
    }

    const ext = getFileExtension(file.name);
    const mime = (file.type || '').toLowerCase().trim();
    const hasReliableMime = Boolean(mime && mime !== 'application/octet-stream');

    if (type === 'image') {
      try {
        const prepared = await prepareChatImageForUpload(file, {
          onHeicStart: () => setConvertingMedia(true),
          onHeicEnd: () => setConvertingMedia(false),
        });

        if (stagedFile?.previewUrl) URL.revokeObjectURL(stagedFile.previewUrl);
        setShowLinkInput(false);
        setLinkUrl('');
        setStagedFile({
          blob: prepared.blob,
          name: prepared.name,
          mediaType: 'image',
          previewUrl: URL.createObjectURL(prepared.blob),
        });
      } catch (err: any) {
        setConvertingMedia(false);
        setErrorMsg(err?.message || 'Formato de imagem inválido. Envie JPG, PNG, WEBP, GIF, HEIC ou HEIF.');
      }
      return;
    }

    // Video validation (identifies by extension when Android omits file.type)
    const validVideoByMime = hasReliableMime && mime.startsWith('video/');
    const validVideoByExt = ALLOWED_VIDEO_EXTS.has(ext);
    if (!(validVideoByMime || validVideoByExt)) {
      setErrorMsg('Formato de vídeo inválido. Envie MP4, MOV, WEBM ou M4V.');
      return;
    }
    const maxVideoBytes = 500 * 1024 * 1024;
    if (file.size > maxVideoBytes) {
      setErrorMsg('O vídeo excede o limite de 500 MB. Escolha um arquivo menor ou cole o link do YouTube/Drive.');
      return;
    }

    if (stagedFile?.previewUrl) URL.revokeObjectURL(stagedFile.previewUrl);
    setShowLinkInput(false);
    setLinkUrl('');
    setStagedFile({
      blob: file,
      name: file.name || 'video.mp4',
      mediaType: 'video',
      previewUrl: URL.createObjectURL(file),
    });
  };

  const handleToggleRecording = async () => {
    setErrorMsg(null);
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg('Gravação de áudio não suportada neste navegador.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
      const isApple = /iPad|iPhone|iPod|Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1 || /iPad|iPhone|iPod/i.test(ua);
      const preferredMimeTypes = isApple
        ? ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/aac', 'audio/webm;codecs=opus', 'audio/webm']
        : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];

      let chosenMimeType = '';
      if (typeof MediaRecorder.isTypeSupported === 'function') {
        chosenMimeType = preferredMimeTypes.find((mime) => MediaRecorder.isTypeSupported(mime)) || '';
      }

      let recorder: MediaRecorder;
      try {
        recorder = chosenMimeType
          ? new MediaRecorder(stream, { mimeType: chosenMimeType })
          : new MediaRecorder(stream);
      } catch {
        recorder = new MediaRecorder(stream);
      }

      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const mimeType = recorder.mimeType || chosenMimeType || (isApple ? 'audio/mp4' : 'audio/webm');
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (blob.size > 0) {
          const ext =
            mimeType.includes('mp4') || mimeType.includes('aac')
              ? 'm4a'
              : mimeType.includes('ogg')
              ? 'ogg'
              : mimeType.includes('wav')
              ? 'wav'
              : 'webm';
          if (stagedFile?.previewUrl) URL.revokeObjectURL(stagedFile.previewUrl);
          setStagedFile({
            blob,
            name: `audio_${Date.now()}.${ext}`,
            mediaType: 'audio',
            previewUrl: URL.createObjectURL(blob),
          });
        }
        setRecordSeconds(0);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setErrorMsg('Permita o uso do microfone nas configurações do navegador para gravar mensagem de voz.');
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (sending || convertingMedia) return;

    const trimmedText = text.trim();
    const trimmedLink = linkUrl.trim();
    if (!trimmedText && !stagedFile && !trimmedLink) return;

    setSending(true);
    setUploadProgress(stagedFile ? 0 : null);
    setUploadFailed(false);
    setErrorMsg(null);

    try {
      let mediaType: ChatMediaType | null = null;
      let mediaUrl: string | null = null;
      let mediaName: string | null = null;

      if (stagedFile) {
        const uploaded = await uploadChatMedia(stagedFile.blob, stagedFile.name, {
          mediaHint: stagedFile.mediaType,
          onProgress: (pct) => setUploadProgress(pct),
        });
        mediaType = uploaded.mediaType;
        mediaUrl = uploaded.url;
        mediaName = uploaded.name;
      } else if (trimmedLink) {
        const normalizedUrl = /^https?:\/\//i.test(trimmedLink)
          ? trimmedLink
          : `https://${trimmedLink}`;
        mediaType = 'link';
        mediaUrl = normalizedUrl;
        mediaName = 'Link de Vídeo';
      }

      const newMsg: ChatMessage = {
        id: 'msg_' + uid(),
        studentId: student.id,
        senderRole: viewerRole,
        senderName: viewerRole === 'c' ? `Treinador · ${store.name}` : student.name,
        text: trimmedText,
        mediaType,
        mediaUrl,
        mediaName,
        exerciseRef: exerciseRef.trim() || null,
        createdAt: new Date().toISOString(),
        readByCoach: viewerRole === 'c',
        readByStudent: viewerRole === 'a',
      };

      const sendResult = await sendChatMessage(newMsg);
      if (sendResult?.queued) {
        appToast(
          'Sem conexão — mensagem salva na fila e será enviada automaticamente.',
          'info'
        );
      }

      setText('');
      setLinkUrl('');
      setShowLinkInput(false);
      setExerciseRef('');
      setShowExercisePicker(false);
      setUploadFailed(false);
      if (stagedFile?.previewUrl) {
        URL.revokeObjectURL(stagedFile.previewUrl);
      }
      setStagedFile(null);
    } catch (err: any) {
      let friendly = err?.message || 'Não foi possível enviar a mensagem.';
      try {
        const parsed = JSON.parse(friendly);
        if (parsed?.error) friendly = `Erro ao salvar no banco: ${parsed.error}`;
      } catch {}
      setUploadFailed(Boolean(stagedFile));
      setErrorMsg(friendly);
    } finally {
      setSending(false);
      setUploadProgress(null);
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    try {
      await deleteChatMessage(msgId);
      setConfirmDeleteId(null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao excluir mensagem.');
    }
  };

  const quickMessageChips =
    viewerRole === 'a'
      ? [
          'Segue vídeo para avaliação técnica',
          'Senti a carga mais pesada hoje',
          'Dúvida sobre ajuste de equipamento',
          'Treino concluído sem dor!',
        ]
      : [
          'Boa execução! Mantenha esse padrão',
          'Controle mais a descida na próxima série',
          'Pode subir +2.5 kg na próxima semana',
          'Excelente profundidade no agachamento!',
        ];

  return (
    <div
      className={`${
        hasTopQuickBar
          ? 'h-[calc(100dvh-19.5rem)] sm:h-[calc(100dvh-14.5rem)] md:h-[calc(100dvh-13.5rem)] min-h-[360px]'
          : 'h-[calc(100dvh-9.5rem)] md:h-[calc(100dvh-7.5rem)] min-h-[420px]'
      } flex rounded-2xl overflow-hidden border border-[#d9ac3c]/60 bg-[#120a09] shadow-2xl animate-fade-in`}
    >
      {/* Coach Conversation List (Left Pane) */}
      {viewerRole === 'c' && (
        <aside
          className={`${
            mobileShowThread ? 'hidden md:flex' : 'flex'
          } w-full md:w-80 lg:w-88 flex-col border-r border-[#3b1b18] bg-[#150c0c] flex-none`}
        >
          <div className="p-3.5 border-b border-[#3b1b18] space-y-2.5 bg-[#1a0f0e]">
            <div className="flex items-center justify-between">
              <h2 className="font-cinzel text-sm font-bold text-[#d9ac3c] flex items-center gap-2">
                <MessageSquare className="w-4 h-4" />
                <span>Conversas dos Alunos</span>
              </h2>
              <span className="text-[11px] text-[#ab9a86] font-semibold">
                {store.students.length} atletas
              </span>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#ab9a86] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar aluno..."
                className="w-full bg-[#100706] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl pl-8 pr-3 py-1.5 text-xs text-[#f2e8d2] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#3b1b18]/50">
            {coachConversations.map(({ student: s, lastMsg, unreadCount }) => {
              const isSelected = s.id === student.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    onSelectStudentId(s.id);
                    setMobileShowThread(true);
                  }}
                  className={`w-full p-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#2a1714] border-l-2 border-l-[#d9ac3c]'
                      : 'hover:bg-[#1e100f]'
                  }`}
                >
                  <div className="relative flex-none">
                    <div className="w-11 h-11 rounded-full border border-[#d9ac3c]/70 bg-[#211312] overflow-hidden flex items-center justify-center font-cinzel text-sm font-bold text-[#d9ac3c]">
                      {s.photo ? (
                        <img src={s.photo} alt={s.name} className="w-full h-full object-cover" />
                      ) : (
                        s.name[0] || '?'
                      )}
                    </div>
                    {unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#c0261c] text-white text-[10px] font-bold flex items-center justify-center border border-[#150c0c]">
                        {unreadCount}
                      </span>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-xs font-bold text-[#f2e8d2] truncate">
                        {s.name}
                      </strong>
                      {lastMsg && (
                        <span className="text-[10px] text-[#ab9a86] flex-none tabular-nums">
                          {formatTimeShort(lastMsg.createdAt)}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-[#d9ac3c]/80 block truncate">
                      {s.mod}
                      {s.mod === 'Powerlifting'
                        ? ` · ${getDivisionMeta(s.division).shortLabel}`
                        : ''}
                    </span>
                    <p
                      className={`text-[11px] truncate mt-0.5 ${
                        unreadCount > 0 ? 'text-[#f2e8d2] font-semibold' : 'text-[#ab9a86]'
                      }`}
                    >
                      {lastMsg ? getMediaPreviewLabel(lastMsg) : 'Nenhuma mensagem ainda'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      )}

      {/* Active Chat Thread (Right Pane / Full on Student) */}
      <section
        className={`${
          viewerRole === 'c' && !mobileShowThread ? 'hidden md:flex' : 'flex'
        } flex-1 flex-col min-w-0 bg-gradient-to-b from-[#140b0a] to-[#0b0606]`}
      >
        {/* Thread Header */}
        <div className="px-4 py-3 border-b border-[#3b1b18] bg-[#1e100f] flex items-center justify-between gap-3 flex-none">
          <div className="flex items-center gap-3 min-w-0">
            {viewerRole === 'c' && (
              <button
                type="button"
                onClick={() => setMobileShowThread(false)}
                className="md:hidden p-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[#d9ac3c]"
                title="Voltar para lista de alunos"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}

            <div className="w-10 h-10 rounded-full border border-[#d9ac3c] bg-[#211312] overflow-hidden flex items-center justify-center font-cinzel text-sm font-bold text-[#d9ac3c] flex-none">
              {viewerRole === 'a' ? (
                store.logo ? (
                  <img src={store.logo} alt={store.name} className="w-full h-full object-cover" />
                ) : (
                  '⚔️'
                )
              ) : student.photo ? (
                <img src={student.photo} alt={student.name} className="w-full h-full object-cover" />
              ) : (
                student.name[0] || '?'
              )}
            </div>

            <div className="min-w-0">
              <strong className="font-cinzel text-sm md:text-base text-[#f2e8d2] block truncate">
                {viewerRole === 'a' ? `Treinador · ${store.name}` : student.name}
              </strong>
              <span className="text-[11px] text-[#ab9a86] block truncate">
                {viewerRole === 'a'
                  ? 'Envie vídeos de execução, dúvidas de treino e feedbacks diretos'
                  : `${student.mod}${
                      student.mod === 'Powerlifting'
                        ? ` · ${getDivisionMeta(student.division).shortLabel}`
                        : ''
                    } · Agach ${student.rm.Agachamento || 0} / Sup ${student.rm.Supino || 0} / Terra ${
                      student.rm.Terra || 0
                    } kg`}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-none">
            {viewerRole === 'c' && threadMessages.length > 0 && (
              <button
                type="button"
                disabled={chatTriageLoading}
                onClick={async () => {
                  if (chatTriageLoading) return;
                  setChatTriageLoading(true);
                  setChatTriageError(null);
                  try {
                    const recent = threadMessages.slice(-10).map((m) => ({
                      senderRole: m.senderRole,
                      text: m.text || getMediaPreviewLabel(m),
                      createdAt: m.createdAt,
                      hasMedia: Boolean(m.mediaUrl),
                    }));
                    const res = await fetch('/api/ai-decision-triage', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        mode: 'chat_triage',
                        chat: {
                          studentId: student.id,
                          studentName: student.name,
                          modality: student.mod,
                          messages: recent,
                        },
                      }),
                    });
                    const data = await res.json();
                    if (!res.ok || !data?.ok || !data?.chatResult) {
                      throw new Error(data?.error || 'Não foi possível classificar esta conversa.');
                    }
                    setChatTriageResult({
                      studentId: student.id,
                      ...data.chatResult,
                    });
                  } catch (err: any) {
                    setChatTriageError(err?.message || 'Erro ao classificar conversa.');
                  } finally {
                    setChatTriageLoading(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#251513] border border-[#d9ac3c]/55 hover:border-[#d9ac3c] text-[11px] font-bold text-[#d9ac3c] disabled:opacity-60 cursor-pointer transition-colors"
                title="Classificar urgência, dor/lesão e categoria desta conversa"
              >
                {chatTriageLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ClipboardCheck className="w-3.5 h-3.5" />
                )}
                <span>{chatTriageLoading ? 'Classificando...' : 'Triagem IA'}</span>
              </button>
            )}

            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#150c0c] border border-[#d9ac3c]/40 text-[10px] font-bold text-[#d9ac3c] flex-none">
              <PlayCircle className="w-3.5 h-3.5" />
              <span>Vídeos & Mensagens</span>
            </span>
          </div>
        </div>

        {/* Coach Chat Triage Strip */}
        {viewerRole === 'c' && (chatTriageError || (chatTriageResult && chatTriageResult.studentId === student.id)) && (
          <div className="px-4 py-2.5 border-b border-[#3b1b18] bg-[#170c0b] flex-none">
            {chatTriageError ? (
              <div className="flex items-center justify-between gap-2 text-xs text-red-200">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  <span>{chatTriageError}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setChatTriageError(null)}
                  className="text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : chatTriageResult ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-[#241413] border border-[#d9ac3c]/45 text-[#d9ac3c] font-bold">
                    {chatTriageResult.category.label} ({Math.round(chatTriageResult.category.confidence * 100)}%)
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border font-bold tabular-nums ${
                      chatTriageResult.urgency.normalizedPct >= 65
                        ? 'bg-[#c0261c]/20 border-[#c0261c]/60 text-red-200'
                        : chatTriageResult.urgency.normalizedPct >= 35
                        ? 'bg-amber-500/15 border-amber-500/45 text-amber-200'
                        : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                    }`}
                  >
                    Urgência {chatTriageResult.urgency.normalizedPct}%
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-semibold tabular-nums ${
                      chatTriageResult.isPainOrInjury.flagged
                        ? 'bg-[#c0261c]/20 border-[#c0261c]/60 text-red-200'
                        : 'bg-[#120909] border-[#3b1b18] text-[#ab9a86]'
                    }`}
                  >
                    <ShieldAlert className="w-3 h-3" />
                    Dor/Lesão: {Math.round(chatTriageResult.isPainOrInjury.probability * 100)}%
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border font-semibold tabular-nums ${
                      chatTriageResult.needsSameDayReply.flagged
                        ? 'bg-amber-500/15 border-amber-500/45 text-amber-200'
                        : 'bg-[#120909] border-[#3b1b18] text-[#ab9a86]'
                    }`}
                  >
                    Responder hoje: {Math.round(chatTriageResult.needsSameDayReply.probability * 100)}%
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setChatTriageResult(null)}
                  className="text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                  aria-label="Fechar triagem da conversa"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : null}
          </div>
        )}

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-3">
          {threadMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3 py-8">
              <div className="w-14 h-14 rounded-full bg-[#211312] border border-[#d9ac3c]/50 flex items-center justify-center text-2xl">
                💬
              </div>
              <h3 className="font-cinzel text-base font-bold text-[#d9ac3c]">
                {viewerRole === 'a'
                  ? 'Fale direto com o seu Treinador'
                  : `Iniciar conversa com ${student.name}`}
              </h3>
              <p className="text-xs text-[#ab9a86] leading-relaxed">
                {viewerRole === 'a'
                  ? 'Envie vídeos das suas séries (Agachamento, Supino, Terra ou acessórios), fotos, mensagens de voz ou tire dúvidas sobre cargas e equipamentos.'
                  : 'Envie orientações técnicas, vídeos de correção, áudios ou feedbacks rápidos diretamente para este atleta.'}
              </p>
            </div>
          ) : (
            threadMessages.map((msg, idx) => {
              const isMine = msg.senderRole === viewerRole;
              const prevDate = idx > 0 ? formatDateGroup(threadMessages[idx - 1].createdAt) : '';
              const curDate = formatDateGroup(msg.createdAt);
              const showDateDivider = curDate && curDate !== prevDate;
              const isRead =
                msg.senderRole === 'a' ? Boolean(msg.readByCoach) : Boolean(msg.readByStudent);
              const embedInfo = msg.mediaType === 'link' ? getEmbedVideoInfo(msg.mediaUrl) : null;

              return (
                <React.Fragment key={msg.id}>
                  {showDateDivider && (
                    <div className="flex justify-center my-2">
                      <span className="px-3 py-0.5 rounded-full bg-[#211312] border border-[#3b1b18] text-[10px] font-semibold text-[#ab9a86]">
                        {curDate}
                      </span>
                    </div>
                  )}

                  <div className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`group relative max-w-[88%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 space-y-2 shadow-md border ${
                        isMine
                          ? 'bg-gradient-to-br from-[#3d1712] to-[#24100d] border-[#d9ac3c]/55 text-[#f2e8d2] rounded-br-sm'
                          : 'bg-[#1c100f] border-[#3b1b18] text-[#f2e8d2] rounded-bl-sm'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[10px] font-bold text-[#d9ac3c]">
                          {isMine
                            ? 'Você'
                            : msg.senderRole === 'c'
                            ? 'Treinador'
                            : msg.senderName}
                        </span>
                        {(isMine || viewerRole === 'c') &&
                          (confirmDeleteId === msg.id ? (
                            <div className="flex items-center gap-1.5 text-[11px]">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold cursor-pointer"
                              >
                                Não
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteMessage(msg.id)}
                                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#c0261c] text-white font-bold cursor-pointer"
                              >
                                Excluir
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(msg.id)}
                              className="opacity-70 sm:opacity-0 group-hover:opacity-100 focus:opacity-100 text-[#ab9a86] hover:text-[#c0261c] transition-opacity cursor-pointer"
                              title="Excluir mensagem"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          ))}
                      </div>

                      {msg.exerciseRef && (
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#120a09] border border-[#d9ac3c]/40 text-[10px] font-semibold text-[#d9ac3c]">
                          <Tag className="w-2.5 h-2.5" />
                          <span>{msg.exerciseRef}</span>
                        </div>
                      )}

                      {/* Video Attachment */}
                      {(msg.mediaType === 'video' ||
                        (msg.mediaUrl && VIDEO_URL_EXT_REGEX.test(msg.mediaUrl))) &&
                        msg.mediaUrl && (() => {
                          const isCloudMedia = isFirestoreMediaUrl(msg.mediaUrl);
                          const resolvedCloud = isCloudMedia ? resolvedCloudMedia[msg.id] : undefined;
                          const cloudFailed = isCloudMedia && Boolean(failedCloudMediaIds[msg.id]);
                          const normalizedMediaUrl = normalizePlayableMediaUrl(msg.mediaUrl);
                          const rawVideoSrc = isCloudMedia
                            ? resolvedCloud?.url || ''
                            : videoAltSrcMap[msg.id] || normalizedMediaUrl;
                          const playableVideoSrc = rawVideoSrc ? getPlayableVideoSrc(rawVideoSrc) : '';
                          const appMediaPath = getAppMediaRelativePath(rawVideoSrc);
                          const isLoaded = Boolean(videoLoadedIds[msg.id]);

                          const handleVideoPlaybackError = () => {
                            if (!rawVideoSrc) return;
                            const errKey = `${videoRetryKeys[msg.id] || 0}:${rawVideoSrc}`;
                            if (handledVideoErrKeyRef.current[msg.id] === errKey) return;
                            handledVideoErrKeyRef.current[msg.id] = errKey;

                            const compatUrl = getAppMediaCompatUrl(rawVideoSrc);
                            if (compatUrl && rawVideoSrc !== compatUrl) {
                              setVideoAltSrcMap((prev) => ({ ...prev, [msg.id]: compatUrl }));
                              return;
                            }

                            if (appMediaPath && typeof window !== 'undefined' && window.location?.origin) {
                              const cleanPath = appMediaPath.split('?')[0];
                              const localCompatUrl = `${window.location.origin}${cleanPath}?compat=1`;
                              if (rawVideoSrc !== localCompatUrl) {
                                setVideoAltSrcMap((prev) => ({ ...prev, [msg.id]: localCompatUrl }));
                                return;
                              }
                            }

                            setFailedVideoIds((prev) => ({ ...prev, [msg.id]: true }));
                          };

                          return (
                            <div className="rounded-2xl overflow-hidden bg-[#120a09] border border-[#d9ac3c]/40 shadow-lg space-y-1">
                              {isCloudMedia && cloudFailed ? (
                                <div className="p-4 text-center space-y-2.5 bg-[#150c0c]">
                                  <p className="text-xs text-[#ab9a86]">
                                    Não foi possível carregar este vídeo da nuvem.
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFailedCloudMediaIds((prev) => ({ ...prev, [msg.id]: false }));
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#211312] border border-[#d9ac3c]/60 text-[#d9ac3c] text-xs font-bold cursor-pointer hover:bg-[#2c1917]"
                                  >
                                    Tentar novamente
                                  </button>
                                </div>
                              ) : isCloudMedia && !rawVideoSrc ? (
                                <div className="relative bg-black min-h-[180px] flex items-center justify-center text-[11px] text-[#ab9a86]/80">
                                  <Loader2 className="w-4 h-4 animate-spin mr-1.5 text-[#d9ac3c]" />
                                  <span>Carregando vídeo da nuvem...</span>
                                </div>
                              ) : failedVideoIds[msg.id] ? (
                                <div className="p-4 text-center space-y-2.5 bg-[#150c0c]">
                                  <p className="text-xs text-[#ab9a86]">
                                    Não foi possível carregar ou reproduzir este vídeo diretamente neste navegador.
                                  </p>
                                  <div className="flex flex-wrap items-center justify-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        delete handledVideoErrKeyRef.current[msg.id];
                                        setFailedVideoIds((prev) => ({ ...prev, [msg.id]: false }));
                                        setVideoLoadedIds((prev) => ({ ...prev, [msg.id]: false }));
                                        setVideoAltSrcMap((prev) => {
                                          const next = { ...prev };
                                          delete next[msg.id];
                                          return next;
                                        });
                                        setVideoRetryKeys((prev) => ({
                                          ...prev,
                                          [msg.id]: (prev[msg.id] || 0) + 1,
                                        }));
                                      }}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#211312] border border-[#d9ac3c]/60 text-[#d9ac3c] text-xs font-bold cursor-pointer hover:bg-[#2c1917]"
                                    >
                                      Tentar novamente
                                    </button>
                                    <a
                                      href={rawVideoSrc}
                                      download={msg.mediaName || 'video.mp4'}
                                      target={rawVideoSrc.startsWith('blob:') ? undefined : '_blank'}
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#d9ac3c] text-black text-xs font-bold"
                                    >
                                      Abrir / Baixar Vídeo
                                    </a>
                                  </div>
                                </div>
                              ) : (
                                <div className="relative bg-black">
                                  {!isLoaded && (
                                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] text-[#ab9a86]/80">
                                      <Loader2 className="w-4 h-4 animate-spin mr-1.5 text-[#d9ac3c]" />
                                      <span>Carregando vídeo...</span>
                                    </div>
                                  )}
                                  <video
                                    key={`${msg.id}:${videoRetryKeys[msg.id] || 0}:${playableVideoSrc}`}
                                    ref={(el) => {
                                      videoRefs.current[msg.id] = el;
                                    }}
                                    src={playableVideoSrc}
                                    controls
                                    playsInline
                                    preload="metadata"
                                    onLoadedMetadata={() => {
                                      setVideoLoadedIds((prev) => ({ ...prev, [msg.id]: true }));
                                      setFailedVideoIds((prev) => ({ ...prev, [msg.id]: false }));
                                    }}
                                    onLoadedData={() => {
                                      setVideoLoadedIds((prev) => ({ ...prev, [msg.id]: true }));
                                      setFailedVideoIds((prev) => ({ ...prev, [msg.id]: false }));
                                    }}
                                    onCanPlay={() => {
                                      setVideoLoadedIds((prev) => ({ ...prev, [msg.id]: true }));
                                      setFailedVideoIds((prev) => ({ ...prev, [msg.id]: false }));
                                    }}
                                    onPlaying={() => {
                                      setVideoLoadedIds((prev) => ({ ...prev, [msg.id]: true }));
                                      setFailedVideoIds((prev) => ({ ...prev, [msg.id]: false }));
                                    }}
                                    onError={handleVideoPlaybackError}
                                    className="block w-full min-h-[180px] max-h-80 object-contain mx-auto"
                                  />
                                </div>
                              )}
                              <div className="px-3 py-2 bg-[#180e0d] flex items-center justify-between gap-2 text-[11px] text-[#ab9a86] border-t border-[#3b1b18]">
                                <span className="truncate flex items-center gap-1.5 font-medium text-[#f2e8d2]">
                                  <span>🎥</span>
                                  <span className="truncate">{msg.mediaName || 'Vídeo de Execução'}</span>
                                </span>
                                {rawVideoSrc && (
                                  <a
                                    href={rawVideoSrc}
                                    download={msg.mediaName || 'video.mp4'}
                                    target={rawVideoSrc.startsWith('blob:') ? undefined : '_blank'}
                                    rel="noopener noreferrer"
                                    className="px-2.5 py-1 rounded-lg bg-[#211312] border border-[#d9ac3c]/50 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black transition-colors flex-none font-bold text-[10px]"
                                  >
                                    Baixar Vídeo
                                  </a>
                                )}
                              </div>
                            <div className="px-2 pb-2 bg-[#180e0d]">
                              <VideoTechniqueFeedbackPanel
                                lib={store.lib}
                                student={student}
                                initialHint={msg.exerciseRef}
                                athleteMessage={msg.text}
                                getVideoElement={() => videoRefs.current[msg.id] || null}
                                onUseInChat={(summaryText, exerciseName) => {
                                  setText(summaryText);
                                  if (!exerciseRef.trim()) {
                                    setExerciseRef(msg.exerciseRef || exerciseName);
                                  }
                                }}
                              />
                            </div>
                          </div>
                          );
                        })()}

                      {/* Image Attachment */}
                      {msg.mediaType === 'image' && msg.mediaUrl && (() => {
                        const isCloudMedia = isFirestoreMediaUrl(msg.mediaUrl);
                        const resolvedCloud = isCloudMedia ? resolvedCloudMedia[msg.id] : undefined;
                        const cloudFailed = isCloudMedia && Boolean(failedCloudMediaIds[msg.id]);
                        const normalizedImgUrl = normalizePlayableMediaUrl(msg.mediaUrl);
                        const rawImgSrc = isCloudMedia
                          ? resolvedCloud?.url || ''
                          : imageAltSrcMap[msg.id] || normalizedImgUrl;
                        const appImgPath = getAppMediaRelativePath(rawImgSrc);

                        if (isCloudMedia && cloudFailed) {
                          return (
                            <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-center space-y-2">
                              <p className="text-xs text-[#ab9a86]">
                                Não foi possível carregar esta imagem da nuvem.
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setFailedCloudMediaIds((prev) => ({ ...prev, [msg.id]: false }));
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[#211312] border border-[#d9ac3c]/50 text-[#d9ac3c] text-[11px] font-bold cursor-pointer"
                              >
                                Tentar novamente
                              </button>
                            </div>
                          );
                        }

                        if (isCloudMedia && !rawImgSrc) {
                          return (
                            <div className="w-48 h-36 rounded-xl bg-[#150c0c] border border-[#3b1b18] flex items-center justify-center gap-2 text-xs text-[#ab9a86]">
                              <Loader2 className="w-4 h-4 animate-spin text-[#d9ac3c]" />
                              <span>Carregando imagem...</span>
                            </div>
                          );
                        }

                        if (failedImageIds[msg.id]) {
                          return (
                            <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-center space-y-2">
                              <p className="text-xs text-[#ab9a86]">
                                Não foi possível exibir esta imagem neste navegador.
                              </p>
                              <div className="flex items-center justify-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFailedImageIds((prev) => ({ ...prev, [msg.id]: false }));
                                    setImageAltSrcMap((prev) => {
                                      const next = { ...prev };
                                      delete next[msg.id];
                                      return next;
                                    });
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-[#211312] border border-[#d9ac3c]/50 text-[#d9ac3c] text-[11px] font-bold cursor-pointer"
                                >
                                  Tentar novamente
                                </button>
                                <a
                                  href={rawImgSrc}
                                  download={msg.mediaName || 'imagem.jpg'}
                                  target={rawImgSrc.startsWith('blob:') ? undefined : '_blank'}
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1 rounded-lg bg-[#d9ac3c] text-black text-[11px] font-bold"
                                >
                                  Abrir imagem
                                </a>
                              </div>
                            </div>
                          );
                        }

                        return (
                          <button
                            type="button"
                            onClick={() => setZoomImageUrl(rawImgSrc)}
                            className="block rounded-xl overflow-hidden border border-[#3b1b18] hover:border-[#d9ac3c] cursor-pointer"
                          >
                            <img
                              src={rawImgSrc}
                              alt={msg.mediaName || 'Imagem enviada'}
                              onError={() => {
                                if (appImgPath && typeof window !== 'undefined' && window.location?.origin) {
                                  const localImg = `${window.location.origin}${appImgPath.split('?')[0]}`;
                                  if (rawImgSrc !== localImg) {
                                    setImageAltSrcMap((prev) => ({ ...prev, [msg.id]: localImg }));
                                    return;
                                  }
                                }
                                setFailedImageIds((prev) => ({ ...prev, [msg.id]: true }));
                              }}
                              className="max-h-72 w-auto object-contain bg-black"
                            />
                          </button>
                        );
                      })()}

                      {/* Audio Attachment */}
                      {msg.mediaType === 'audio' && msg.mediaUrl && (() => {
                        const isCloudMedia = isFirestoreMediaUrl(msg.mediaUrl);
                        const resolvedCloud = isCloudMedia ? resolvedCloudMedia[msg.id] : undefined;
                        const cloudFailed = isCloudMedia && Boolean(failedCloudMediaIds[msg.id]);
                        const rawAudioSrc = isCloudMedia
                          ? resolvedCloud?.url || ''
                          : normalizePlayableMediaUrl(msg.mediaUrl);

                        if (isCloudMedia && cloudFailed) {
                          return (
                            <div className="p-2.5 rounded-xl bg-[#120a09] border border-[#3b1b18] flex items-center justify-between gap-2 text-xs text-[#ab9a86]">
                              <span>Erro ao carregar áudio.</span>
                              <button
                                type="button"
                                onClick={() => setFailedCloudMediaIds((prev) => ({ ...prev, [msg.id]: false }))}
                                className="px-2 py-1 rounded-lg bg-[#211312] border border-[#d9ac3c]/50 text-[#d9ac3c] text-[11px] font-bold cursor-pointer"
                              >
                                Tentar novamente
                              </button>
                            </div>
                          );
                        }

                        if (isCloudMedia && !rawAudioSrc) {
                          return (
                            <div className="p-2.5 rounded-xl bg-[#120a09] border border-[#3b1b18] flex items-center gap-2 text-xs text-[#ab9a86]">
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#d9ac3c]" />
                              <span>Carregando áudio da nuvem...</span>
                            </div>
                          );
                        }

                        const msgTranscript = audioTranscripts[msg.id];
                        const isTranscribing = Boolean(transcribingMsgIds[msg.id]);
                        const msgTranscribeErr = transcribeErrByMsgId[msg.id];

                        return (
                          <div className="p-2.5 rounded-xl bg-[#120a09] border border-[#3b1b18] space-y-2">
                            <audio
                              src={rawAudioSrc}
                              controls
                              preload="metadata"
                              className="w-full max-w-[260px] h-9"
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={isTranscribing}
                                onClick={() => void handleTranscribeMessageAudio(msg.id, rawAudioSrc)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#211312] border border-[#d9ac3c]/45 hover:border-[#d9ac3c] text-[11px] font-semibold text-[#d9ac3c] disabled:opacity-60 cursor-pointer whitespace-nowrap transition-colors"
                              >
                                {isTranscribing ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <FileText className="w-3 h-3" />
                                )}
                                <span>
                                  {isTranscribing
                                    ? 'Transcrevendo...'
                                    : msgTranscript
                                    ? 'Transcrever novamente'
                                    : 'Transcrever áudio'}
                                </span>
                              </button>
                              <a
                                href={rawAudioSrc}
                                download={msg.mediaName || 'audio.m4a'}
                                target={rawAudioSrc.startsWith('blob:') ? undefined : '_blank'}
                                rel="noopener noreferrer"
                                className="inline-block text-[10px] text-[#ab9a86] hover:text-[#d9ac3c] underline"
                              >
                                Abrir / baixar áudio
                              </a>
                            </div>
                            {msgTranscribeErr && (
                              <p className="text-[11px] text-red-300 leading-snug">
                                {msgTranscribeErr}
                              </p>
                            )}
                            {msgTranscript && (
                              <div className="pt-2 border-t border-[#3b1b18]/80 space-y-1.5">
                                <div className="flex items-center justify-between gap-2 text-[10px] text-[#ab9a86]">
                                  <span>Transcrição</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(msgTranscript).catch(() => {});
                                      appToast('Transcrição copiada.', 'info');
                                    }}
                                    className="inline-flex items-center gap-1 text-[#d9ac3c] hover:underline cursor-pointer"
                                  >
                                    <Copy className="w-3 h-3" />
                                    <span>Copiar</span>
                                  </button>
                                </div>
                                <p className="text-xs text-[#f2e8d2] whitespace-pre-wrap leading-relaxed">
                                  {msgTranscript}
                                </p>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Link Attachment (Anamnesis Form or External Video Link) */}
                      {msg.mediaType === 'link' && msg.mediaUrl && (
                        msg.mediaUrl.includes('anamnese=') ? (
                          <a
                            href={msg.mediaUrl}
                            className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[#120a09] border border-[#d9ac3c]/60 hover:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] transition-colors"
                          >
                            <span className="truncate">
                              {msg.mediaName || 'Formulário de Anamnese Inicial'}
                            </span>
                            <ExternalLink className="w-3.5 h-3.5 flex-none" />
                          </a>
                        ) : (
                          <div className="space-y-1.5">
                            {embedInfo?.type === 'iframe' ? (
                              <iframe
                                src={embedInfo.src}
                                allow="autoplay; encrypted-media; picture-in-picture"
                                allowFullScreen
                                className="w-full aspect-video rounded-xl border border-[#3b1b18]"
                              />
                            ) : embedInfo?.type === 'video' ? (
                              <video
                                ref={(el) => {
                                  videoRefs.current[msg.id] = el;
                                }}
                                src={embedInfo.src}
                                controls
                                playsInline
                                className="w-full max-h-72 rounded-xl bg-black border border-[#3b1b18]"
                              />
                            ) : null}
                            <a
                              href={msg.mediaUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#120a09] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs text-[#d9ac3c] break-all"
                            >
                              <ExternalLink className="w-3.5 h-3.5 flex-none" />
                              <span className="truncate">{msg.mediaUrl}</span>
                            </a>
                            <VideoTechniqueFeedbackPanel
                              lib={store.lib}
                              student={student}
                              initialHint={msg.exerciseRef}
                              athleteMessage={msg.text}
                              getVideoElement={
                                embedInfo?.type === 'video'
                                  ? () => videoRefs.current[msg.id] || null
                                  : undefined
                              }
                              onUseInChat={(summaryText, exerciseName) => {
                                setText(summaryText);
                                if (!exerciseRef.trim()) {
                                  setExerciseRef(msg.exerciseRef || exerciseName);
                                }
                              }}
                            />
                          </div>
                        )
                      )}

                      {msg.text && (
                        <p className="text-xs sm:text-sm whitespace-pre-wrap leading-relaxed break-words">
                          {msg.text}
                        </p>
                      )}

                      <div className="flex items-center justify-end gap-1 text-[10px] text-[#ab9a86]">
                        <span>{formatTimeShort(msg.createdAt)}</span>
                        {isMine &&
                          (msg.pendingSync ? (
                            <span
                              title="Aguardando conexão para envio automático"
                              className="inline-flex items-center gap-0.5 text-amber-400"
                            >
                              <Clock className="w-3 h-3" />
                            </span>
                          ) : isRead ? (
                            <CheckCheck className="w-3.5 h-3.5 text-[#d9ac3c]" />
                          ) : (
                            <Check className="w-3.5 h-3.5 text-[#ab9a86]" />
                          ))}
                      </div>
                    </div>
                  </div>
                </React.Fragment>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Composer Area */}
        <div className="border-t border-[#3b1b18] bg-[#150c0c] p-3 space-y-2.5 flex-none">
          {errorMsg && (
            <div className="px-3 py-2 rounded-xl bg-[#c0261c]/20 border border-[#c0261c] text-xs text-[#f2e8d2] flex items-center justify-between gap-2">
              <span className="flex-1">{errorMsg}</span>
              <div className="flex items-center gap-2 flex-none">
                {uploadFailed && stagedFile && !sending && (
                  <button
                    type="button"
                    onClick={() => void handleSendMessage()}
                    className="px-2.5 py-1 rounded-lg bg-[#d9ac3c] text-black font-bold text-[11px] hover:brightness-110 cursor-pointer"
                  >
                    Tentar novamente
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setUploadFailed(false);
                  }}
                  className="text-[#f2e8d2] hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {convertingMedia && (
            <div className="px-3 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 text-xs text-[#d9ac3c] flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin flex-none" />
              <span>Convertendo foto HEIC do iPhone para JPEG...</span>
            </div>
          )}

          {/* Quick Starters */}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {quickMessageChips.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setText((prev) => (prev ? `${prev} ${chip}` : chip))}
                className="px-2.5 py-1 rounded-full bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[10px] font-semibold text-[#ab9a86] hover:text-[#d9ac3c] whitespace-nowrap cursor-pointer transition-colors"
              >
                + {chip}
              </button>
            ))}
          </div>

          {/* Exercise Tag Selector */}
          {showExercisePicker && (
            <div className="p-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#d9ac3c]">
                  Vincular exercício / treino à mensagem:
                </span>
                <button
                  type="button"
                  onClick={() => setShowExercisePicker(false)}
                  className="text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {quickExerciseTags.length > 0 && (
                <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                  {quickExerciseTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        setExerciseRef(tag);
                        setShowExercisePicker(false);
                      }}
                      className={`px-2 py-0.5 rounded-md text-[10px] border cursor-pointer ${
                        exerciseRef === tag
                          ? 'bg-[#d9ac3c] text-black border-[#d9ac3c] font-bold'
                          : 'bg-[#150c0c] text-[#f2e8d2] border-[#3b1b18] hover:border-[#d9ac3c]'
                      }`}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              )}
              <input
                type="text"
                value={exerciseRef}
                onChange={(e) => setExerciseRef(e.target.value)}
                placeholder="Ou digite: Ex: Agachamento c/ Faixa · 85%"
                className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-xs text-[#f2e8d2] focus:outline-none"
              />
            </div>
          )}

          {/* External Link Input */}
          {showLinkInput && (
            <div className="flex items-center gap-2 p-2 rounded-xl bg-[#211312] border border-[#3b1b18]">
              <Link2 className="w-4 h-4 text-[#d9ac3c] flex-none ml-1" />
              <input
                type="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="Cole o link do vídeo (YouTube, Drive, Instagram, Vimeo...)"
                className="flex-1 bg-transparent text-xs text-[#f2e8d2] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setLinkUrl('');
                  setShowLinkInput(false);
                }}
                className="p-1 text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Active Exercise Context Pill */}
          {exerciseRef && !showExercisePicker && (
            <div className="flex items-center justify-between gap-2 px-3 py-1 rounded-lg bg-[#211312] border border-[#d9ac3c]/40 text-[11px] text-[#d9ac3c]">
              <span className="flex items-center gap-1.5 truncate">
                <Tag className="w-3 h-3 flex-none" />
                <span className="truncate">Contexto: {exerciseRef}</span>
              </span>
              <button
                type="button"
                onClick={() => setExerciseRef('')}
                className="text-[#ab9a86] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Staged Media Preview */}
          {stagedFile && (
            <div className="p-2.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 flex flex-wrap items-center gap-2.5 sm:gap-3">
              {stagedFile.mediaType === 'video' && (
                <video
                  src={stagedFile.previewUrl}
                  playsInline
                  muted
                  preload="metadata"
                  className="w-20 h-14 rounded-lg object-cover bg-black flex-none"
                />
              )}
              {stagedFile.mediaType === 'image' && (
                <img
                  src={stagedFile.previewUrl}
                  alt="Prévia"
                  className="w-16 h-14 rounded-lg object-cover flex-none"
                />
              )}
              {stagedFile.mediaType === 'audio' && (
                <audio src={stagedFile.previewUrl} controls preload="metadata" className="h-8 w-full sm:w-auto sm:max-w-[200px]" />
              )}
              <div className="flex-1 min-w-0">
                <strong className="text-xs text-[#f2e8d2] block truncate">
                  {stagedFile.name}
                </strong>
                <span className="text-[10px] text-[#d9ac3c]">
                  {uploadProgress !== null
                    ? `Enviando ${
                        stagedFile.mediaType === 'video'
                          ? 'vídeo'
                          : stagedFile.mediaType === 'image'
                          ? 'foto'
                          : 'áudio'
                      }... ${uploadProgress}%`
                    : `${(stagedFile.blob.size / (1024 * 1024)).toFixed(1)} MB · Clique em Enviar`}
                </span>
                {uploadProgress !== null && (
                  <div className="w-full h-1.5 bg-[#120a09] rounded-full overflow-hidden mt-1">
                    <div
                      className="h-full bg-gradient-to-r from-[#e8c056] to-[#b88a22] transition-all duration-200"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                )}
              </div>
              {stagedFile.mediaType === 'audio' && (
                <button
                  type="button"
                  disabled={sending || transcribingStagedAudio}
                  onClick={() => void handleTranscribeStagedAudio()}
                  className="px-2.5 py-1.5 min-h-[34px] rounded-lg bg-[#150c0c] border border-[#d9ac3c]/60 hover:border-[#d9ac3c] text-[#d9ac3c] text-[11px] font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                  title="Converter este áudio em texto no campo de mensagem"
                >
                  {transcribingStagedAudio ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileText className="w-3.5 h-3.5" />
                  )}
                  <span>{transcribingStagedAudio ? 'Transcrevendo...' : 'Transcrever'}</span>
                </button>
              )}
              <button
                type="button"
                disabled={sending}
                onClick={() => {
                  URL.revokeObjectURL(stagedFile.previewUrl);
                  setStagedFile(null);
                  setUploadFailed(false);
                }}
                className="p-1.5 rounded-lg text-[#c0261c] hover:bg-[#c0261c]/20 cursor-pointer disabled:opacity-40"
                title="Remover anexo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Input Row */}
          <form onSubmit={handleSendMessage} className="flex items-end gap-2">
            <div className="flex items-center gap-1 flex-none">
              <label
                className={`p-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] cursor-pointer transition-colors flex items-center justify-center ${
                  sending || convertingMedia ? 'opacity-50 pointer-events-none' : ''
                }`}
                title="Enviar vídeo da galeria ou câmera (MP4, MOV, WEBM, M4V, até 500 MB)"
              >
                <Video className="w-4 h-4" />
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*,.mp4,.mov,.m4v,.webm,.3gp,.mkv,.avi"
                  className="sr-only"
                  disabled={sending || convertingMedia}
                  onChange={(e) => {
                    void handlePickFile(e.target.files?.[0], 'video');
                    e.target.value = '';
                  }}
                />
              </label>

              <label
                className={`p-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] cursor-pointer transition-colors flex items-center justify-center ${
                  sending || convertingMedia ? 'opacity-50 pointer-events-none' : ''
                }`}
                title="Enviar foto (JPG, PNG, WEBP, HEIC, HEIF)"
              >
                <ImageIcon className="w-4 h-4" />
                <input
                  ref={imageInputRef}
                  type="file"
                  accept={IMAGE_ACCEPT_ATTR}
                  className="sr-only"
                  disabled={sending || convertingMedia}
                  onChange={(e) => {
                    void handlePickFile(e.target.files?.[0], 'image');
                    e.target.value = '';
                  }}
                />
              </label>

              <button
                type="button"
                onClick={handleToggleRecording}
                className={`p-2.5 rounded-xl border cursor-pointer transition-colors flex items-center gap-1 ${
                  isRecording
                    ? 'bg-[#c0261c] border-[#c0261c] text-white animate-pulse'
                    : 'bg-[#211312] border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2]'
                }`}
                title={isRecording ? 'Parar gravação de voz' : 'Gravar mensagem de voz'}
              >
                {isRecording ? (
                  <>
                    <Square className="w-3.5 h-3.5" />
                    <span className="text-[10px] font-bold tabular-nums">{recordSeconds}s</span>
                  </>
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowLinkInput((v) => !v)}
                className={`hidden sm:flex p-2.5 rounded-xl border cursor-pointer transition-colors ${
                  showLinkInput
                    ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                    : 'bg-[#211312] border-[#3b1b18] hover:border-[#d9ac3c] text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
                title="Enviar link de vídeo (YouTube, Drive, etc.)"
              >
                <Link2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setShowExercisePicker((v) => !v)}
                className={`hidden sm:flex p-2.5 rounded-xl border cursor-pointer transition-colors ${
                  showExercisePicker || exerciseRef
                    ? 'bg-[#d9ac3c]/20 text-[#d9ac3c] border-[#d9ac3c]'
                    : 'bg-[#211312] border-[#3b1b18] hover:border-[#d9ac3c] text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
                title="Marcar exercício ou semana"
              >
                <Tag className="w-4 h-4" />
              </button>
            </div>

            <textarea
              rows={1}
              value={text}
              enterKeyHint="send"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendMessage();
                }
              }}
              placeholder={
                stagedFile
                  ? 'Adicione uma observação sobre o arquivo...'
                  : 'Digite sua mensagem ou anexe um vídeo...'
              }
              className="flex-1 min-w-0 bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-[#f2e8d2] focus:outline-none resize-none max-h-28"
            />

            <button
              type="submit"
              disabled={sending || convertingMedia || (!text.trim() && !stagedFile && !linkUrl.trim())}
              className="px-4 py-2.5 min-h-[42px] rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm disabled:opacity-45 hover:brightness-110 transition-all flex items-center gap-1.5 flex-none cursor-pointer"
            >
              {sending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">{sending ? 'Enviando...' : 'Enviar'}</span>
            </button>
          </form>

          {/* Mobile secondary attachment buttons */}
          <div className="flex sm:hidden items-center justify-between gap-2 pt-0.5 text-[11px] text-[#ab9a86]">
            <button
              type="button"
              onClick={() => setShowLinkInput((v) => !v)}
              className="flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-lg bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c]"
            >
              <Link2 className="w-3 h-3" /> Link de vídeo
            </button>
            <button
              type="button"
              onClick={() => setShowExercisePicker((v) => !v)}
              className="flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-lg bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c]"
            >
              <Tag className="w-3 h-3" /> Marcar exercício
            </button>
          </div>
        </div>
      </section>

      {/* Image Zoom Lightbox */}
      {zoomImageUrl && (
        <div
          onClick={() => setZoomImageUrl(null)}
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setZoomImageUrl(null)}
            className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 p-2.5 rounded-full bg-[#211312] border border-[#d9ac3c] text-[#f2e8d2]"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={zoomImageUrl}
            alt="Zoom"
            className="max-w-full max-h-[85dvh] rounded-xl border border-[#d9ac3c]/50 object-contain"
          />
        </div>
      )}
    </div>
  );
};
