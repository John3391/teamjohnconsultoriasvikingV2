import React, { useState } from 'react';
import { X, Play, Upload, ExternalLink, Trash2 } from 'lucide-react';
import { ExerciseLibraryItem } from '../types';
import { saveVideoBlob, removeVideoBlob, getVideoBlob } from '../utils/storage';
import { uid } from '../utils/calc';

interface MediaModalProps {
  type: 'zoom' | 'video_player' | 'video_edit' | null;
  exercise: ExerciseLibraryItem | null;
  onClose: () => void;
  onUpdateExercise: (item: ExerciseLibraryItem) => void;
}

export const MediaModal: React.FC<MediaModalProps> = ({
  type,
  exercise,
  onClose,
  onUpdateExercise,
}) => {
  const [videoUrlInput, setVideoUrlInput] = useState(exercise?.v || '');
  const [localVideoSrc, setLocalVideoSrc] = useState<string | null>(null);
  const [loadingVideo, setLoadingVideo] = useState(false);

  React.useEffect(() => {
    setVideoUrlInput(exercise?.v || '');
    if (type === 'video_player' && exercise?.vf) {
      setLoadingVideo(true);
      getVideoBlob(exercise.vf)
        .then((blob) => {
          if (blob) {
            setLocalVideoSrc(URL.createObjectURL(blob));
          }
        })
        .finally(() => setLoadingVideo(false));
    } else {
      setLocalVideoSrc(null);
    }
  }, [type, exercise]);

  if (!type || !exercise) return null;

  const handleSaveVideoEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = { ...exercise, v: videoUrlInput.trim() };
    onUpdateExercise(updated);
    onClose();
  };

  const handleFileUpload = async (file: File) => {
    if (!file) return;
    if (file.size > 500 * 1024 * 1024) {
      alert('Vídeo acima de 500 MB. Escolha um arquivo menor.');
      return;
    }
    try {
      const blobKey = 'v_' + uid();
      await saveVideoBlob(blobKey, file);
      const updated = { ...exercise, vf: blobKey };
      onUpdateExercise(updated);
      alert('Vídeo salvo com sucesso neste dispositivo!');
      onClose();
    } catch (err) {
      alert('Não foi possível salvar o vídeo no navegador.');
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

  // Helper to extract embed src for YouTube / Vimeo
  const getEmbedInfo = (url?: string | null) => {
    if (!url) return null;
    const ytMatch = url.match(/(?:youtu\.be\/|v=|shorts\/)([\w-]{11})/);
    if (ytMatch) return { type: 'youtube', src: `https://www.youtube.com/embed/${ytMatch[1]}` };

    const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
    if (vimeoMatch) return { type: 'vimeo', src: `https://player.vimeo.com/video/${vimeoMatch[1]}` };

    if (/\.(mp4|webm|mov)(\?|$)/i.test(url)) return { type: 'direct', src: url };

    return null;
  };

  const embedInfo = getEmbedInfo(exercise.v);

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#3b1b18] bg-[#211312]">
          <h2 className="font-cinzel text-lg font-bold text-[#d9ac3c] truncate">
            {exercise.n}
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#3b1b18]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6">
          {/* Zoom Image View */}
          {type === 'zoom' && (
            <div className="flex flex-col items-center justify-center">
              {exercise.im ? (
                <img
                  src={exercise.im}
                  alt={exercise.n}
                  className="w-full max-h-[70vh] object-contain rounded-xl border border-[#3b1b18]"
                />
              ) : (
                <div className="w-full h-48 rounded-xl bg-[#211312] border border-[#3b1b18] flex items-center justify-center text-[#ab9a86]">
                  Sem foto para este exercício.
                </div>
              )}
            </div>
          )}

          {/* Video Player */}
          {type === 'video_player' && (
            <div className="space-y-4">
              {localVideoSrc ? (
                <video
                  src={localVideoSrc}
                  controls
                  autoPlay
                  playsInline
                  className="w-full rounded-xl bg-black border border-[#3b1b18] aspect-video"
                />
              ) : embedInfo ? (
                embedInfo.type === 'direct' ? (
                  <video
                    src={embedInfo.src}
                    controls
                    autoPlay
                    playsInline
                    className="w-full rounded-xl bg-black border border-[#3b1b18] aspect-video"
                  />
                ) : (
                  <iframe
                    src={embedInfo.src}
                    allow="autoplay; encrypted-media; picture-in-picture"
                    allowFullScreen
                    className="w-full aspect-video rounded-xl border border-[#3b1b18]"
                  />
                )
              ) : (
                <div className="p-8 text-center text-[#ab9a86] bg-[#211312] rounded-xl border border-[#3b1b18]">
                  Vídeo não configurado ou indisponível neste aparelho.
                </div>
              )}

              {exercise.v && (
                <div className="text-center pt-2">
                  <a
                    href={exercise.v}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#d9ac3c] hover:border-[#d9ac3c] text-sm font-semibold transition-colors"
                  >
                    <span>Abrir link original do vídeo</span>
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
                <label className="block text-xs text-[#ab9a86] uppercase tracking-wider mb-1 font-medium">
                  Link do Vídeo (YouTube, Vimeo ou .mp4)
                </label>
                <input
                  type="text"
                  value={videoUrlInput}
                  onChange={(e) => setVideoUrlInput(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                />
              </div>

              <div className="pt-2 border-t border-[#3b1b18]">
                <label className="block text-xs text-[#ab9a86] uppercase tracking-wider mb-2 font-medium">
                  ou Enviar arquivo de vídeo local (todos os formatos, até 500 MB)
                </label>
                <label className="flex items-center justify-center gap-2 w-full p-4 border-2 border-dashed border-[#3b1b18] hover:border-[#d9ac3c] rounded-xl cursor-pointer bg-[#211312] text-[#f2e8d2] text-sm font-semibold transition-colors">
                  <Upload className="w-5 h-5 text-[#d9ac3c]" />
                  <span>Escolher arquivo de vídeo</span>
                  <input
                    type="file"
                    accept="video/*,.mp4,.mov,.m4v,.webm,.mkv,.avi,.3gp,.3g2,.mts,.m2ts,.ts,.flv,.wmv,.mpeg,.mpg,.ogv"
                    hidden
                    onChange={(e) => {
                      if (e.target.files?.[0]) {
                        handleFileUpload(e.target.files[0]);
                      }
                    }}
                  />
                </label>
                {exercise.vf && (
                  <p className="text-xs text-[#d9ac3c] mt-2">
                    ✓ Existe um arquivo de vídeo armazenado localmente neste navegador.
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-[#3b1b18]">
                <button
                  type="button"
                  onClick={handleRemoveVideo}
                  className="px-4 py-2 rounded-xl bg-[#c0261c]/20 border border-[#c0261c] text-[#c0261c] hover:bg-[#c0261c] hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Remover vídeo</span>
                </button>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-xs font-semibold hover:border-[#d9ac3c]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold hover:brightness-110"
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
