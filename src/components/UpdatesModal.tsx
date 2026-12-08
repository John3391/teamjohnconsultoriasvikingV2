import React, { useEffect, useState } from 'react';
import { ExternalLink, History, X } from 'lucide-react';

interface UpdateEntry {
  date: string;
  title: string;
  details: string[];
}

interface UpdatesModalProps {
  onClose: () => void;
}

const parseChangelog = (markdown: string): UpdateEntry[] =>
  markdown
    .split(/^##\s+/m)
    .slice(1)
    .map((section) => {
      const [heading = '', ...lines] = section.split(/\r?\n/);
      const [, date = '', title = heading] =
        heading.match(/^(\d{4}-\d{2}-\d{2})\s+—\s+(.+)$/) || [];
      return {
        date,
        title,
        details: lines
          .filter((line) => line.startsWith('- '))
          .map((line) => line.slice(2)),
      };
    });

export const UpdatesModal: React.FC<UpdatesModalProps> = ({ onClose }) => {
  const [entries, setEntries] = useState<UpdateEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const loadChangelog = async () => {
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}CHANGELOG.md`, {
          cache: 'no-cache',
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`Não foi possível carregar as novidades (HTTP ${response.status}).`);
        }
        setEntries(parseChangelog(await response.text()));
        setIsLoading(false);
      } catch (error) {
        if (controller.signal.aborted) return;
        setLoadError(
          error instanceof Error ? error.message : 'Não foi possível carregar as novidades.'
        );
        setIsLoading(false);
      }
    };

    void loadChangelog();
    return () => controller.abort();
  }, []);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="updates-modal-title"
        className="w-full max-w-2xl max-h-[85dvh] overflow-hidden rounded-2xl border border-[#d9ac3c]/70 bg-[#100908] shadow-2xl flex flex-col"
      >
        <header className="flex items-start justify-between gap-3 p-4 sm:p-5 border-b border-[#3b1b18]">
          <div className="flex items-start gap-3">
            <History className="w-5 h-5 mt-0.5 text-[#d9ac3c] shrink-0" />
            <div>
              <h2
                id="updates-modal-title"
                className="font-cinzel text-lg sm:text-xl font-bold text-[#f2e8d2]"
              >
                Novidades do aplicativo
              </h2>
              <p className="mt-1 text-xs text-[#ab9a86]">
                Histórico das melhorias e recursos publicados.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#211312] cursor-pointer"
            aria-label="Fechar novidades"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="overflow-y-auto p-4 sm:p-5 space-y-4">
          {loadError ? (
            <p role="alert" className="rounded-xl border border-red-500/30 bg-red-950/30 p-3 text-sm text-red-200">
              {loadError}
            </p>
          ) : isLoading ? (
            <p className="text-sm text-[#ab9a86]">Carregando histórico de atualizações...</p>
          ) : entries.length === 0 ? (
            <p className="text-sm text-[#ab9a86]">Nenhuma atualização registrada.</p>
          ) : (
            entries.map((entry) => (
              <article
                key={`${entry.date}-${entry.title}`}
                className="rounded-xl border border-[#3b1b18] bg-[#180e0d] p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <time className="text-[11px] font-bold text-[#d9ac3c]">{entry.date}</time>
                  <h3 className="font-semibold text-sm text-[#f2e8d2]">{entry.title}</h3>
                </div>
                <ul className="space-y-1.5 text-xs leading-relaxed text-[#c2b29d]">
                  {entry.details.map((detail) => (
                    <li key={detail} className="flex gap-2">
                      <span className="text-[#d9ac3c] shrink-0">•</span>
                      <span>{detail}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))
          )}
        </div>

        <footer className="p-3 sm:p-4 border-t border-[#3b1b18] flex justify-end">
          <a
            href="https://github.com/John3391/teamjohnconsultoriasvikingV2/blob/main/public/CHANGELOG.md"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#d9ac3c] hover:text-[#f0cb68]"
          >
            Ver histórico no GitHub
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </footer>
      </section>
    </div>
  );
};
