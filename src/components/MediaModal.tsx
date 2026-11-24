import React, { useState, useRef } from 'react';
import { X, Upload, ExternalLink, Trash2, Loader2 } from 'lucide-react';
import { ExerciseLibraryItem, Student } from '../types';
import {
  removeVideoBlob,
  uploadChatMedia,
  isFirestoreMediaUrl,
  normalizePlayableMediaUrl,
} from '../utils/storage';
import { VideoTechniqueFeedbackPanel } from './VideoTechniqueFeedbackPanel';
import { ExerciseVideoPlayer } from './ExerciseVideoPlayer';

interface MediaModalProps {
  type: 'zoom' | 'video_player' | 'video_edit' | null;
  exercise: ExerciseLibraryItem | null;
  student?: Student;
  onClose: () => void;
  onUpdateExercise: (item: ExerciseLibraryItem) => void;
}

export const MediaModal: React.FC<MediaModalProps> = ({
  type,
  exercise,
  student,
  onClose,
  onUpdateExercise,
}) => {
  const [videoUrlInput, setVideoUrlInput] = useState(exercise?.v || '');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  React.useEffect(() => {
    setVideoUrlInput(exercise?.v || '');
    setUploadError(null);
    setUploadProgress(null);
  }, [type, exercise]);

  if (!type || !exercise) return null;

  const handleSaveVideoEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedUrl = videoUrlInput.trim();
    const updated = {
      ...exercise,
      v: cleanedUrl || null,
      vf: null,
    };
    onUpdateExercise(updated);
    onClose();
  };

  const handleFileUpload = async (file: File) => {
    if (!file) return;
    setUploadError(null);
    if (file.size === 0) {
      setUploadError('O arquivo selecionado está vazio.');
      return;
    }
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const allowedVideoExts = ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', '3gp', 'ogv'];
    if (file.type && !file.type.startsWith('video/') && !allowedVideoExts.includes(ext)) {
      setUploadError('Formato inválido. Envie um arquivo de vídeo MP4, MOV ou WebM.');
      return;
    }
    if (file.size > 500 * 1024 * 1024) {
      setUploadError('Vídeo acima de 500 MB. Escolha um arquivo menor.');
      return;
    }
    setUploading(true);
    setUploadProgress(0);
    try {
      const uploaded = await uploadChatMedia(file, file.name, {
        mediaHint: 'video',
        preferFirestore: file.size <= 95 * 1024 * 1024,
        onProgress: (pct) => setUploadProgress(pct),
      });
      const updated = { ...exercise, v: uploaded.url, vf: null };
      onUpdateExercise(updated);
      onClose();
    } catch (err: any) {
      setUploadError(err?.message || 'Não foi possível enviar o vídeo.');
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  };

  const handleRemoveVideo = async () => {
    if (exercise.vf) {
      await removeVideoBlob(exercise.vf);
    }
    const updated = { ...exercise, v: null, vf: null };
    onUpdateExercise(updated);
    onClose();
  };

  const normalizedExternalVideoUrl = normalizePlayableMediaUrl(exercise.v);

  const hasLinkedDirectFile =
    Boolean(exercise.vf) ||
    normalizedExternalVideoUrl.includes('/api/chat/media/') ||
    isFirestoreMediaUrl(exercise.v);

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !uploading) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="bg-[#150c0c] border-t sm:border border-[#d9ac3c] rounded-t-2xl sm:rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#3b1b18] bg-[#211312]">
          <h2 className="font-cinzel text-lg sm:text-xl font-bold text-[#d9ac3c] truncate">
            {exercise.n}
          </h2>
          <button
            onClick={onClose}
            disabled={uploading}
            className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-xl text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#3b1b18] disabled:opacity-40 cursor-pointer"
            aria-label="Fechar janela"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 max-h-[85dvh] overflow-y-auto pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {/* Zoom Image View */}
          {type === 'zoom' && (
            <div className="flex flex-col items-center justify-center">
              {exercise.im ? (
                <img
                  src={exercise.im}
                  alt={exercise.n}
                  className="w-full max-h-[68dvh] object-contain rounded-xl border border-[#3b1b18]"
                />
              ) : (
                <div className="w-full h-48 rounded-xl bg-[#211312] border border-[#3b1b18] flex items-center justify-center text-base text-[#ab9a86]">
                  Sem foto para este exercício.
                </div>
              )}
            </div>
          )}

          {/* Video Player */}
          {type === 'video_player' && (
            <div className="space-y-4">
              <ExerciseVideoPlayer
                exercise={exercise}
                autoPlay={false}
                onVideoRefChange={(el) => {
                  videoRef.current = el;
                }}
              />

              <VideoTechniqueFeedbackPanel
                key={exercise.n}
                lib={[exercise]}
                student={student}
                fixedExercise={exercise}
                getVideoElement={() => videoRef.current}
              />

              {normalizedExternalVideoUrl && !isFirestoreMediaUrl(exercise.v) && (
                <div className="text-center pt-1">
                  <a
                    href={normalizedExternalVideoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#d9ac3c] hover:border-[#d9ac3c] text-sm font-semibold transition-colors"
                  >
                    <span>Abrir / Baixar vídeo original</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              )}
            </div>
          )}

          {/* Video Edit Configuration */}
          {type === 'video_edit' && (
            <form onSubmit={handleSaveVideoEdit} className="space-y-4">
              <div>
                <label className="block text-sm text-[#ab9a86] uppercase tracking-wider mb-1.5 font-semibold">
                  Link do Vídeo (YouTube, Vimeo ou .mp4)
                </label>
                <input
                  type="text"
                  value={videoUrlInput}
                  onChange={(e) => setVideoUrlInput(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full min-h-[48px] bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-base text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                />
              </div>

              <div className="pt-2 border-t border-[#3b1b18] space-y-2.5">
                <label className="block text-sm text-[#ab9a86] uppercase tracking-wider font-semibold">
                  ou Enviar arquivo MP4 de execução (até 95 MB na nuvem)
                </label>
                <label
                  className={`flex items-center justify-center gap-2 w-full min-h-[52px] p-4 border-2 border-dashed border-[#3b1b18] hover:border-[#d9ac3c] rounded-xl cursor-pointer bg-[#211312] text-[#f2e8d2] text-base font-semibold transition-colors ${
                    uploading ? 'opacity-60 pointer-events-none' : ''
                  }`}
                >
                  {uploading ? (
                    <>
                      <Loader2 className="w-5 h-5 text-[#d9ac3c] animate-spin" />
                      <span>Enviando vídeo... {uploadProgress ?? 0}%</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-5 h-5 text-[#d9ac3c]" />
                      <span>Escolher vídeo MP4</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="video/mp4,video/*,.mp4,.mov,.m4v,.webm"
                    className="sr-only"
                    disabled={uploading}
                    onChange={(e) => {
                      if (e.target.files?.[0]) {
                        handleFileUpload(e.target.files[0]);
                        e.target.value = '';
                      }
                    }}
                  />
                </label>

                {uploadProgress !== null && (
                  <div className="w-full h-2 bg-[#211312] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#e8c056] to-[#b88a22] transition-all duration-200"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                )}

                {uploadError && (
                  <p className="text-sm text-[#f87171] font-semibold">{uploadError}</p>
                )}

                {hasLinkedDirectFile && (
                  <p className="text-sm text-[#d9ac3c] font-medium">
                    ✓ Existe um arquivo de vídeo vinculado a este exercício.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-[#3b1b18]">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={handleRemoveVideo}
                  className="min-h-[48px] px-4 py-2 rounded-xl bg-[#c0261c]/20 border border-[#c0261c] text-[#f87171] hover:bg-[#c0261c] hover:text-white text-sm font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Remover vídeo</span>
                </button>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={onClose}
                    className="min-h-[48px] px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-sm font-semibold hover:border-[#d9ac3c] disabled:opacity-40 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={uploading}
                    className="min-h-[48px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-sm font-bold hover:brightness-110 disabled:opacity-40 cursor-pointer"
                  >
                    Salvar
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
