import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { Student, TeamStore, WeekPeriod } from '../types';
import {
  LIFTS,
  RPG_CHAIN_LABELS,
  formatBRL,
  formatDateBR,
  generateWarmupRoutine,
  getDivisionMeta,
  getEquipmentMeta,
  getExerciseLoad,
  getPaymentStatus,
  getResolvedExerciseRM,
  isCardioExercise,
  isMobilityExercise,
  isRpgExercise,
  iso,
  parseExercisePrescription,
} from './calc';

export interface PDFExportResult {
  filename: string;
  method: 'shared' | 'saved' | 'cancelled';
}

// Unified mobile/PWA/desktop PDF delivery (Web Share API on mobile/standalone, Blob download fallback)
export const deliverPDF = async (doc: jsPDF, filename: string): Promise<PDFExportResult> => {
  const blob = doc.output('blob');

  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.matchMedia?.('(display-mode: fullscreen)')?.matches ||
      (window.navigator as { standalone?: boolean }).standalone === true);

  const isMobileBrowser =
    typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1));

  // On mobile browsers and installed PWAs, prefer native Share Sheet so user can save to Files or share via WhatsApp
  if ((isMobileBrowser || isStandalone) && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, { type: 'application/pdf' });
      const shareData: ShareData = {
        files: [file],
        title: filename.replace(/\.pdf$/i, ''),
      };
      let canShareFiles = true;
      if (typeof navigator.canShare === 'function') {
        try {
          canShareFiles = navigator.canShare(shareData);
        } catch {
          canShareFiles = false;
        }
      }
      if (canShareFiles) {
        await navigator.share(shareData);
        return { filename, method: 'shared' };
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return { filename, method: 'cancelled' };
      }
      // Fall through cleanly to Blob anchor download (e.g. NotAllowedError if async render exceeded Safari gesture window)
    }
  }

  // Standard cross-browser Blob download (safe for Chrome Android & iOS Safari Files/Downloads)
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(blobUrl);
  }, 120_000);

  return { filename, method: 'saved' };
};

// Remove emojis / non-latin-1 characters that Helvetica font in jsPDF cannot encode properly
const cleanPdfText = (input?: string | number | null): string => {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/×/g, 'x')
    .replace(/—|–/g, '-')
    .replace(/•|·/g, '·')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/°/g, 'o')
    .replace(/[^\u0020-\u00FF\n\r]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
};

const slugifyFilename = (name: string): string =>
  (name || 'atleta')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

const formatRestShort = (seconds?: number): string => {
  const sec = Math.max(0, Number(seconds) || 0);
  if (sec <= 0) return '-';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m > 0 && s > 0) return `${m}m${String(s).padStart(2, '0')}s`;
  if (m > 0) return `${m} min`;
  return `${s}s`;
};

export interface ExportWorkoutPDFOptions {
  store: TeamStore;
  student: Student;
  scope: 'tab' | 'week' | 'cycle';
  weekIndex?: number;
  tabLabel?: string;
  onlyPublished?: boolean;
}

export const exportWorkoutPDF = async ({
  store,
  student,
  scope,
  weekIndex = 0,
  tabLabel,
  onlyPublished = false,
}: ExportWorkoutPDFOptions): Promise<PDFExportResult> => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 16;

  // Palette (Viking Gold + Deep Obsidian on crisp white/ivory printable sheets)
  const C_DARK = [21, 12, 12] as const;
  const C_PANEL = [33, 19, 18] as const;
  const C_GOLD = [184, 138, 34] as const;
  const C_GOLD_LIGHT = [217, 172, 60] as const;
  const C_TEXT = [28, 22, 20] as const;
  const C_MUTED = [105, 92, 82] as const;
  const C_LINE = [224, 214, 198] as const;
  const C_ROW_ALT = [250, 247, 242] as const;
  const C_NOTE_BG = [254, 247, 228] as const;

  const weeksToPrint: { week: WeekPeriod; index: number }[] = [];
  if (scope === 'cycle') {
    (student.weeks || []).forEach((w, idx) => {
      if (!onlyPublished || w.pub) {
        weeksToPrint.push({ week: w, index: idx });
      }
    });
  } else {
    const safeIdx = Math.min(Math.max(0, weekIndex), Math.max(0, (student.weeks || []).length - 1));
    if (student.weeks?.[safeIdx]) {
      weeksToPrint.push({ week: student.weeks[safeIdx], index: safeIdx });
    }
  }

  if (weeksToPrint.length === 0) {
    throw new Error('Nenhuma semana de treino disponível para exportar em PDF.');
  }

  const scopeTitle =
    scope === 'tab' && tabLabel
      ? `Ficha de Treino ${tabLabel} - Semana ${weeksToPrint[0].index + 1}`
      : scope === 'week'
      ? `Ficha de Treinos - Semana ${weeksToPrint[0].index + 1}`
      : `Periodizacao Completa (${weeksToPrint.length} semanas)`;

  let y = 12;

  const drawMainHeader = () => {
    doc.setFillColor(...C_DARK);
    doc.roundedRect(marginX, y, contentWidth, 24, 2.5, 2.5, 'F');
    doc.setDrawColor(...C_GOLD_LIGHT);
    doc.setLineWidth(0.5);
    doc.roundedRect(marginX, y, contentWidth, 24, 2.5, 2.5, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(...C_GOLD_LIGHT);
    doc.text(cleanPdfText(store.name || 'Team John Consultorias').toUpperCase(), marginX + 4, y + 7.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(242, 232, 210);
    doc.text(cleanPdfText(scopeTitle), marginX + 4, y + 13.5);

    doc.setFontSize(8);
    doc.setTextColor(185, 168, 150);
    const modLine =
      student.mod === 'Powerlifting'
        ? `${student.mod} (${getDivisionMeta(student.division).shortLabel})`
        : student.mod;
    doc.text(
      cleanPdfText(
        `Atleta: ${student.name} | ${modLine} | Peso: ${student.bw || '-'} kg | Emitido em ${formatDateBR(iso(new Date()))}`
      ),
      marginX + 4,
      y + 19.5
    );

    y += 27;

    // 1RM Reference Bar
    const rmParts = LIFTS.map((l) => `${l}: ${student.rm?.[l] || 0}kg`);
    const extraRmKeys = Object.keys(student.rm || {}).filter(
      (k) => !(LIFTS as readonly string[]).includes(k) && Number(student.rm?.[k]) > 0
    );
    extraRmKeys.slice(0, 3).forEach((k) => rmParts.push(`${k}: ${student.rm[k]}kg`));
    doc.setFillColor(...C_ROW_ALT);
    doc.setDrawColor(...C_LINE);
    doc.roundedRect(marginX, y, contentWidth, 8, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...C_TEXT);
    doc.text(cleanPdfText(`1RMs de Referencia: ${rmParts.join('  |  ')}`), marginX + 3.5, y + 5.2);
    y += 11;
  };

  const drawContinuationHeader = () => {
    doc.setFillColor(...C_DARK);
    doc.rect(marginX, 10, contentWidth, 8.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...C_GOLD_LIGHT);
    doc.text(
      cleanPdfText(`${store.name || 'Team John'} - ${student.name} (${scopeTitle})`),
      marginX + 3,
      15.5
    );
    y = 22;
  };

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      drawContinuationHeader();
    }
  };

  drawMainHeader();

  weeksToPrint.forEach(({ week, index: wIdx }) => {
    ensureSpace(22);

    // Week Banner
    doc.setFillColor(...C_PANEL);
    doc.roundedRect(marginX, y, contentWidth, 10.5, 1.8, 1.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...C_GOLD_LIGHT);
    const weekStatus = week.fin ? 'Concluida' : week.pub ? 'Liberada' : 'Rascunho';
    const cyclePart = week.cy ? ` · ${week.cy}` : '';
    doc.text(
      cleanPdfText(`SEMANA ${wIdx + 1} - ${week.ph}${cyclePart}`),
      marginX + 3.5,
      y + 6.7
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(235, 224, 204);
    const metaRight = cleanPdfText(`Base ${week.p || 0}% 1RM · RPE ${week.r || 8} · ${weekStatus}`);
    doc.text(metaRight, pageWidth - marginX - 3.5, y + 6.7, { align: 'right' });
    y += 13;

    const allTabs = week.tr && week.tr.length > 0 ? week.tr : ['A', 'B', 'C'];
    const tabsToPrint =
      scope === 'tab' && tabLabel
        ? allTabs.includes(tabLabel)
          ? [tabLabel]
          : [tabLabel]
        : allTabs;

    tabsToPrint.forEach((tab) => {
      const tabExercises = (week.ex || []).filter((ex) => ex.d === tab);
      ensureSpace(24);

      // Workout Tab Header
      doc.setFillColor(237, 228, 210);
      doc.setDrawColor(...C_GOLD);
      doc.setLineWidth(0.3);
      doc.roundedRect(marginX, y, contentWidth, 7.5, 1.2, 1.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...C_TEXT);
      doc.text(cleanPdfText(`TREINO ${tab}`), marginX + 3, y + 5.1);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...C_MUTED);
      doc.text(
        cleanPdfText(
          `${tabExercises.length} exercicio(s)${
            week.completedTabs?.includes(tab) ? ' · Concluido' : ''
          }`
        ),
        pageWidth - marginX - 3,
        y + 5.1,
        { align: 'right' }
      );
      y += 9.5;

      // Coach quick note for this workout tab
      const tabNote = week.notes?.[tab]?.trim();
      if (tabNote) {
        const noteLines = doc.splitTextToSize(
          cleanPdfText(`Observacao do Treinador: ${tabNote}`),
          contentWidth - 6
        );
        const noteBoxH = noteLines.length * 4 + 4;
        ensureSpace(noteBoxH + 2);
        doc.setFillColor(...C_NOTE_BG);
        doc.setDrawColor(...C_GOLD_LIGHT);
        doc.roundedRect(marginX, y, contentWidth, noteBoxH, 1.2, 1.2, 'FD');
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(8);
        doc.setTextColor(...C_TEXT);
        doc.text(noteLines, marginX + 3, y + 4.3);
        y += noteBoxH + 2.5;
      }

      if (tabExercises.length === 0) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(8.5);
        doc.setTextColor(...C_MUTED);
        doc.text('Nenhum exercicio prescrito neste dia.', marginX + 3, y + 4);
        y += 8;
        return;
      }

      // Column Table Header
      const drawTableHeader = () => {
        doc.setFillColor(48, 32, 28);
        doc.rect(marginX, y, contentWidth, 6.5, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(242, 232, 210);
        doc.text('#', marginX + 2.5, y + 4.4);
        doc.text('EXERCICIO / METODOLOGIA', marginX + 9, y + 4.4);
        doc.text('SERIES x REPS', marginX + 106, y + 4.4);
        doc.text('CARGA ALVO', marginX + 134, y + 4.4);
        doc.text('RPE', marginX + 162, y + 4.4);
        doc.text('DESCANSO', pageWidth - marginX - 2, y + 4.4, { align: 'right' });
        y += 6.5;
      };

      ensureSpace(16);
      drawTableHeader();

      tabExercises.forEach((ex, exIdx) => {
        const libItem = store.lib?.find((l) => l.n === ex.n);
        const isCardio = isCardioExercise(ex.n, store.lib);
        const isMob = isMobilityExercise(ex.n, store.lib);
        const isRpg = isRpgExercise(ex.n, store.lib);
        const parsedPresc = parseExercisePrescription(ex.sr, isCardio, ex.mobilityMode === 'isometria');
        const resolved = getResolvedExerciseRM(student, ex);
        const targetLoad = getExerciseLoad(student, ex);

        // Detail sublines
        const subLines: string[] = [];

        if (ex.equip) {
          const eqMeta = getEquipmentMeta(ex.equip);
          if (eqMeta) subLines.push(`Equipamento: ${eqMeta.label}`);
        }
        if (isRpg) {
          const chainLabel = ex.rpgChain
            ? RPG_CHAIN_LABELS[ex.rpgChain]?.label || ex.rpgChain
            : libItem?.rpgChain
            ? RPG_CHAIN_LABELS[libItem.rpgChain]?.label || libItem.rpgChain
            : '';
          if (chainLabel) subLines.push(`RPG: ${chainLabel}`);
          if (libItem?.rpgInjuryTarget) subLines.push(`Foco Terapeutico: ${libItem.rpgInjuryTarget}`);
          if (libItem?.rpgProtocolNote) subLines.push(`Alerta RPG: ${libItem.rpgProtocolNote}`);
        }
        if (isMob && (ex.stretchType || libItem?.stretchType)) {
          const st = ex.stretchType || libItem?.stretchType;
          subLines.push(
            `Alongamento: ${st === 'estatico' ? 'Estatico (sustentacao)' : 'Dinamico (mobilidade ativa)'}`
          );
        }
        if (ex.method && ex.method !== 'Tradicional') {
          const pairText = ex.methodPair ? ` (+ ${ex.methodPair})` : '';
          const detText = ex.methodDetail ? ` - ${ex.methodDetail}` : '';
          subLines.push(`Metodo: ${ex.method}${pairText}${detText}`);
        } else if (ex.methodDetail) {
          subLines.push(`Protocolo: ${ex.methodDetail}`);
        }

        if (ex.wu === 1 && targetLoad > 0 && !isCardio && !isMob && !isRpg) {
          const wuRoutine = generateWarmupRoutine(targetLoad, ex.n, parsedPresc.repsOrMinutes || 5);
          if (wuRoutine.sets.length > 0) {
            const wuSummary = wuRoutine.sets.map((s) => `${s.kg}kg x${s.reps}`).join(' -> ');
            subLines.push(`Aquecimento: ${wuSummary}`);
          }
        }

        if (ex.bo && ex.bo.k > 0) {
          subLines.push(`Back-off sugerido: ${ex.bo.k} kg x ${ex.bo.n} reps`);
        }
        if (ex.progression) {
          subLines.push(`Progressao: ${ex.progression}`);
        }
        const techNote = student.techniqueNotes?.[ex.n]?.trim();
        if (techNote) {
          subLines.push(`Nota tecnica fixa: ${techNote}`);
        }

        const nameWrapped = doc.splitTextToSize(cleanPdfText(ex.n), 93);
        const detailWrapped: string[] = [];
        subLines.forEach((line) => {
          const wrapped = doc.splitTextToSize(cleanPdfText(line), 93);
          detailWrapped.push(...wrapped);
        });

        // Compute load string
        let loadText = 'Livre / Corporal';
        let loadSub = '';
        if (isCardio || isMob || isRpg) {
          loadText = targetLoad > 0 ? `${targetLoad} kg` : isRpg ? 'Postural' : isMob ? 'Mobilidade' : 'Cardio';
        } else if (ex.p > 0 && resolved.rm > 0) {
          loadText = `${targetLoad} kg`;
          loadSub = `${ex.p}% ${resolved.sourceLift || '1RM'}`;
        } else if (targetLoad > 0) {
          loadText = `${targetLoad} kg`;
          loadSub = 'Carga fixa';
        }

        const loadSubLines = loadSub ? doc.splitTextToSize(cleanPdfText(loadSub), 26) : [];
        const restText = formatRestShort(ex.restSec ?? student.defaultRestSec);
        const rpeText = isCardio || isMob || isRpg ? (ex.r ? `${ex.r}` : '-') : `${ex.r || week.r || 8}`;
        const srText = cleanPdfText(ex.sr || parsedPresc.displaySummary || '-');
        const srLines = doc.splitTextToSize(srText, 25);

        const lineH = 3.9;
        const leftColHeight =
          3.5 + nameWrapped.length * 4.2 + (detailWrapped.length > 0 ? detailWrapped.length * lineH + 1 : 0) + 2.2;
        const loadColHeight = 5.5 + (loadSubLines.length > 0 ? 3.8 + loadSubLines.length * 3.4 : 0);
        const srColHeight = 5.5 + srLines.length * 3.8;
        const rowHeight = Math.max(9.5, leftColHeight, loadColHeight, srColHeight);

        if (y + rowHeight > bottomLimit) {
          doc.addPage();
          drawContinuationHeader();
          drawTableHeader();
        }

        if (exIdx % 2 === 1) {
          doc.setFillColor(...C_ROW_ALT);
          doc.rect(marginX, y, contentWidth, rowHeight, 'F');
        }
        doc.setDrawColor(...C_LINE);
        doc.setLineWidth(0.2);
        doc.line(marginX, y + rowHeight, marginX + contentWidth, y + rowHeight);

        // Index #
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...C_GOLD);
        doc.text(String(exIdx + 1), marginX + 2.5, y + 5.2);

        // Exercise Name
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(...C_TEXT);
        doc.text(nameWrapped, marginX + 9, y + 5.2);

        // Details
        if (detailWrapped.length > 0) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.4);
          doc.setTextColor(...C_MUTED);
          doc.text(detailWrapped, marginX + 9, y + 5.2 + nameWrapped.length * 4.2);
        }

        // Sets x Reps
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...C_TEXT);
        doc.text(srLines, marginX + 106, y + 5.2);

        // Load + %1RM
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...C_GOLD);
        doc.text(cleanPdfText(loadText), marginX + 134, y + 5.2);
        if (loadSubLines.length > 0) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7);
          doc.setTextColor(...C_MUTED);
          doc.text(loadSubLines, marginX + 134, y + 9);
        }

        // RPE
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...C_TEXT);
        doc.text(cleanPdfText(rpeText), marginX + 162, y + 5.2);

        // Rest
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(...C_MUTED);
        doc.text(cleanPdfText(restText), pageWidth - marginX - 2, y + 5.2, { align: 'right' });

        y += rowHeight;
      });

      y += 4.5;
    });

    y += 2;
  });

  // Page numbers footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...C_LINE);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 11, pageWidth - marginX, pageHeight - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...C_MUTED);
    doc.text(
      cleanPdfText(`${store.name || 'Team John'} · Ficha individual de ${student.name}`),
      marginX,
      pageHeight - 6.5
    );
    doc.text(`Pagina ${p} de ${totalPages}`, pageWidth - marginX, pageHeight - 6.5, {
      align: 'right',
    });
  }

  const dateStr = iso(new Date());
  const scopeSlug =
    scope === 'tab' && tabLabel
      ? `sem${weeksToPrint[0].index + 1}_treino_${slugifyFilename(tabLabel)}`
      : scope === 'week'
      ? `semana_${weeksToPrint[0].index + 1}`
      : 'periodizacao_completa';
  const filename = `treino_${slugifyFilename(student.name)}_${scopeSlug}_${dateStr}.pdf`;
  return deliverPDF(doc, filename);
};

// Vector Financial Summary Report PDF (PainelView)
export const exportFinancialReportPDF = async (store: TeamStore): Promise<PDFExportResult> => {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;
  const students = store.students || [];

  const overdueStudents = students.filter((s) => getPaymentStatus(s).k === 'atr');
  const totalExpected = students.reduce((acc, s) => acc + (s.pay?.val || 0), 0);
  const totalOk = students
    .filter((s) => getPaymentStatus(s).k === 'ok')
    .reduce((acc, s) => acc + (s.pay?.val || 0), 0);
  const totalOverdue = overdueStudents.reduce((acc, s) => acc + (s.pay?.val || 0), 0);

  let y = 12;
  doc.setFillColor(21, 12, 12);
  doc.roundedRect(marginX, y, contentWidth, 20, 2.5, 2.5, 'F');
  doc.setDrawColor(217, 172, 60);
  doc.roundedRect(marginX, y, contentWidth, 20, 2.5, 2.5, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(217, 172, 60);
  doc.text(cleanPdfText(store.name || 'Team John Consultorias').toUpperCase(), marginX + 4, y + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(242, 232, 210);
  doc.text(
    cleanPdfText(`Relatorio Financeiro Consolidado · Emitido em ${formatDateBR(iso(new Date()))}`),
    marginX + 4,
    y + 14.5
  );
  y += 24;

  // KPI strip
  const boxW = (contentWidth - 9) / 4;
  const kpis = [
    { label: 'Receita Prevista', val: formatBRL(totalExpected), color: [184, 138, 34] as const },
    { label: 'Em Dia', val: formatBRL(totalOk), color: [34, 139, 94] as const },
    { label: 'Em Atraso', val: formatBRL(totalOverdue), color: [192, 38, 28] as const },
    { label: 'Atrasados', val: `${overdueStudents.length} alunos`, color: [192, 38, 28] as const },
  ];
  kpis.forEach((k, idx) => {
    const bx = marginX + idx * (boxW + 3);
    doc.setFillColor(250, 247, 242);
    doc.setDrawColor(220, 210, 195);
    doc.roundedRect(bx, y, boxW, 14, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(105, 92, 82);
    doc.text(cleanPdfText(k.label), bx + boxW / 2, y + 5, { align: 'center' });
    doc.setFontSize(10);
    doc.setTextColor(k.color[0], k.color[1], k.color[2]);
    doc.text(cleanPdfText(k.val), bx + boxW / 2, y + 11, { align: 'center' });
  });
  y += 19;

  const drawFinHeader = () => {
    doc.setFillColor(48, 32, 28);
    doc.rect(marginX, y, contentWidth, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(242, 232, 210);
    doc.text('ALUNO', marginX + 3, y + 4.8);
    doc.text('MODALIDADE', marginX + 58, y + 4.8);
    doc.text('PLANO', marginX + 94, y + 4.8);
    doc.text('VALOR', marginX + 122, y + 4.8);
    doc.text('VENCIMENTO', marginX + 148, y + 4.8);
    doc.text('STATUS', pageWidth - marginX - 3, y + 4.8, { align: 'right' });
    y += 7;
  };
  drawFinHeader();

  students.forEach((s, idx) => {
    if (y + 8 > pageHeight - 16) {
      doc.addPage();
      y = 14;
      drawFinHeader();
    }
    const st = getPaymentStatus(s);
    if (idx % 2 === 1) {
      doc.setFillColor(250, 247, 242);
      doc.rect(marginX, y, contentWidth, 7.5, 'F');
    }
    doc.setDrawColor(230, 222, 210);
    doc.line(marginX, y + 7.5, marginX + contentWidth, y + 7.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(28, 22, 20);
    doc.text(cleanPdfText(s.name).slice(0, 28), marginX + 3, y + 5);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(90, 80, 72);
    doc.text(cleanPdfText(s.mod), marginX + 58, y + 5);
    doc.text(cleanPdfText(s.pay?.plan || 'Mensal'), marginX + 94, y + 5);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(184, 138, 34);
    doc.text(cleanPdfText(formatBRL(s.pay?.val || 0)), marginX + 122, y + 5);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(90, 80, 72);
    doc.text(cleanPdfText(s.pay?.due ? formatDateBR(s.pay.due) : 'Sem data'), marginX + 148, y + 5);

    doc.setFont('helvetica', 'bold');
    if (st.k === 'atr') doc.setTextColor(192, 38, 28);
    else if (st.k === 'ven') doc.setTextColor(184, 138, 34);
    else doc.setTextColor(34, 139, 94);
    doc.text(cleanPdfText(st.t), pageWidth - marginX - 3, y + 5, { align: 'right' });

    y += 7.5;
  });

  // Page numbers footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(224, 214, 198);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 11, pageWidth - marginX, pageHeight - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(105, 92, 82);
    doc.text(cleanPdfText(`${store.name || 'Team John'} · Relatorio Financeiro`), marginX, pageHeight - 6.5);
    doc.text(`Pagina ${p} de ${totalPages}`, pageWidth - marginX, pageHeight - 6.5, { align: 'right' });
  }

  const filename = `relatorio_financeiro_consolidado_${iso(new Date())}.pdf`;
  return deliverPDF(doc, filename);
};

// Sanitized html2canvas -> multi-page sliced A4 PDF (fixes Tailwind v4 oklch/oklab, CORS taint, scrollY & smart page breaks)
const resolveCssColorToRgba = (() => {
  let ctx: CanvasRenderingContext2D | null = null;
  const cache = new Map<string, string>();
  return (colorExpr: string): string => {
    const trimmed = colorExpr.trim();
    if (!trimmed) return trimmed;
    const hit = cache.get(trimmed);
    if (hit !== undefined) return hit;
    try {
      if (!ctx && typeof document !== 'undefined') {
        const c = document.createElement('canvas');
        c.width = 1;
        c.height = 1;
        ctx = c.getContext('2d', { willReadFrequently: true });
      }
      if (!ctx) return trimmed;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000000';
      ctx.fillStyle = trimmed;
      const normalized = ctx.fillStyle;
      if (normalized && !/oklch|oklab|color-mix|\blab\(|\blch\(/i.test(normalized)) {
        cache.set(trimmed, normalized);
        return normalized;
      }
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = trimmed;
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      const rgba = `rgba(${data[0]}, ${data[1]}, ${data[2]}, ${(data[3] / 255).toFixed(3)})`;
      cache.set(trimmed, rgba);
      return rgba;
    } catch {
      return '#150c0c';
    }
  };
})();

const UNSUPPORTED_COLOR_FN_RE = /(?:oklch|oklab|color-mix|lab|lch)\([^()]*(?:\([^()]*\)[^()]*)*\)/gi;

const sanitizeCssTextForHtml2Canvas = (cssText: string): string =>
  cssText.replace(UNSUPPORTED_COLOR_FN_RE, (match) => resolveCssColorToRgba(match));

const parseHexColorRgb = (hex: string): [number, number, number] => {
  const clean = hex.replace('#', '');
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 8,
      parseInt(clean.slice(2, 4), 16) || 5,
      parseInt(clean.slice(4, 6), 16) || 5,
    ];
  }
  return [8, 5, 5];
};

// Scan upwards from ideal slice cut inside last 14% of page height to find a clean background gap row
const findCleanPageBreakY = (
  ctx: CanvasRenderingContext2D,
  width: number,
  idealEndY: number,
  minEndY: number,
  bgRgb: [number, number, number]
): number => {
  const searchHeight = Math.max(1, idealEndY - minEndY);
  if (searchHeight < 12) return idealEndY;

  try {
    const imgData = ctx.getImageData(0, minEndY, width, searchHeight).data;
    const stepX = Math.max(4, Math.floor(width / 120));
    const [bgR, bgG, bgB] = bgRgb;

    for (let row = searchHeight - 1; row >= 0; row--) {
      let isCleanRow = true;
      const rowOffset = row * width * 4;
      for (let x = 0; x < width; x += stepX) {
        const idx = rowOffset + x * 4;
        const dr = Math.abs(imgData[idx] - bgR);
        const dg = Math.abs(imgData[idx + 1] - bgG);
        const db = Math.abs(imgData[idx + 2] - bgB);
        if (dr > 14 || dg > 14 || db > 14) {
          isCleanRow = false;
          break;
        }
      }
      if (isCleanRow) {
        return minEndY + row;
      }
    }
  } catch {
    // Ignore if canvas cannot read pixels
  }
  return idealEndY;
};

export interface ExportElementToPDFOptions {
  element: HTMLElement;
  filename: string;
  backgroundColor?: string;
  marginMm?: number;
  windowWidth?: number;
  imageType?: 'PNG' | 'JPEG';
}

export const exportHtmlElementToPDF = async ({
  element,
  filename,
  backgroundColor = '#080505',
  marginMm = 8,
  windowWidth = 1100,
  imageType = 'JPEG',
}: ExportElementToPDFOptions): Promise<PDFExportResult> => {
  try {
    await (document as unknown as { fonts?: { ready: Promise<unknown> } }).fonts?.ready;
  } catch {}

  const canvas = await html2canvas(element, {
    scale: 2,
    backgroundColor,
    useCORS: true,
    allowTaint: false,
    logging: false,
    scrollX: 0,
    scrollY: 0,
    windowWidth,
    imageTimeout: 8000,
    onclone: (clonedDoc, clonedEl) => {
      // 1. Rewrite any <style> tags that contain Tailwind v4 oklch/oklab/color-mix expressions
      clonedDoc.querySelectorAll('style').forEach((styleTag) => {
        if (styleTag.textContent && /oklch|oklab|color-mix|\blab\(|\blch\(/i.test(styleTag.textContent)) {
          styleTag.textContent = sanitizeCssTextForHtml2Canvas(styleTag.textContent);
        }
      });

      // 2. Ensure cloned element has stable target layout width & unhides hidden offscreen containers
      clonedEl.style.width = `${windowWidth}px`;
      clonedEl.style.maxWidth = 'none';
      clonedEl.style.boxSizing = 'border-box';

      let cur: HTMLElement | null = clonedEl as HTMLElement;
      while (cur && cur.tagName !== 'BODY') {
        const s = cur.style;
        if (cur.classList.contains('opacity-0') || s.opacity === '0') s.opacity = '1';
        if (cur.classList.contains('h-0') || s.height === '0px') s.height = 'auto';
        if (cur.classList.contains('w-0') || s.width === '0px') s.width = `${windowWidth}px`;
        if (cur.classList.contains('overflow-hidden')) s.overflow = 'visible';
        if (cur.classList.contains('pointer-events-none')) s.position = 'static';
        cur = cur.parentElement;
      }

      // 3. Guard images against non-CORS tainting or broken loads
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      clonedEl.querySelectorAll('img').forEach((img) => {
        const src = img.getAttribute('src') || '';
        const isSafeInline = src.startsWith('data:') || src.startsWith('blob:') || src.startsWith('/');
        const isSameOrigin = origin && src.startsWith(origin);
        if (!isSafeInline && !isSameOrigin) {
          img.style.display = 'none';
        } else if (!img.complete || img.naturalWidth === 0) {
          img.style.display = 'none';
        }
      });

      // 4. Stabilize Recharts/D3 SVG sizing & visibility inside cloned tree
      clonedEl.querySelectorAll('.recharts-wrapper, .recharts-responsive-container').forEach((wrapper) => {
        if (wrapper instanceof HTMLElement) {
          wrapper.style.overflow = 'visible';
        }
      });
      clonedEl.querySelectorAll('svg').forEach((svg) => {
        const rect = svg.getBoundingClientRect();
        if (!svg.getAttribute('width') && rect.width > 0) {
          svg.setAttribute('width', String(Math.round(rect.width)));
        }
        if (!svg.getAttribute('height') && rect.height > 0) {
          svg.setAttribute('height', String(Math.round(rect.height)));
        }
      });

      // 5. Inline-sanitize computed colors so html2canvas never receives oklch/oklab strings
      const allNodes = [clonedEl, ...Array.from(clonedEl.querySelectorAll('*'))];
      const win = clonedDoc.defaultView || window;
      const colorProps = [
        'color',
        'backgroundColor',
        'borderTopColor',
        'borderRightColor',
        'borderBottomColor',
        'borderLeftColor',
        'outlineColor',
        'fill',
        'stroke',
      ] as const;

      allNodes.forEach((node) => {
        if (!(node instanceof HTMLElement || node instanceof SVGElement)) return;
        const computed = win.getComputedStyle(node);
        const styleTarget = node.style;
        colorProps.forEach((prop) => {
          const val = (computed as unknown as Record<string, string | undefined>)[prop];
          if (val && /oklch|oklab|color-mix|\blab\(|\blch\(/i.test(val)) {
            (styleTarget as unknown as Record<string, string>)[prop] = resolveCssColorToRgba(val);
          }
        });
        if (computed.backgroundImage && /oklch|oklab|color-mix/i.test(computed.backgroundImage)) {
          styleTarget.backgroundImage = sanitizeCssTextForHtml2Canvas(computed.backgroundImage);
        }
        if (computed.boxShadow && /oklch|oklab|color-mix/i.test(computed.boxShadow)) {
          styleTarget.boxShadow = 'none';
        }
        const backdropVal = (computed as unknown as { backdropFilter?: string }).backdropFilter;
        if (backdropVal && backdropVal !== 'none') {
          (styleTarget as unknown as { backdropFilter: string }).backdropFilter = 'none';
        }
      });
    },
  });

  if (canvas.width <= 0 || canvas.height <= 0) {
    throw new Error('Conteúdo com dimensão zero ao capturar PDF.');
  }

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const usableWidthMm = pageWidth - marginMm * 2;
  const usableHeightMm = pageHeight - marginMm * 2;

  const pxPerMm = canvas.width / usableWidthMm;
  const maxSliceHeightPx = Math.max(100, Math.floor(usableHeightMm * pxPerMm));
  const fullCtx = canvas.getContext('2d', { willReadFrequently: true });
  const bgRgb = parseHexColorRgb(backgroundColor);

  let srcY = 0;
  let pageIndex = 0;

  while (srcY < canvas.height) {
    if (pageIndex > 0) pdf.addPage();

    const remaining = canvas.height - srcY;
    let sliceEndY = srcY + Math.min(maxSliceHeightPx, remaining);

    if (remaining > maxSliceHeightPx && fullCtx) {
      const searchStartY = srcY + Math.floor(maxSliceHeightPx * 0.84);
      sliceEndY = findCleanPageBreakY(fullCtx, canvas.width, sliceEndY, searchStartY, bgRgb);
      if (sliceEndY <= srcY + 60) {
        sliceEndY = srcY + maxSliceHeightPx;
      }
    }

    const srcH = Math.max(1, sliceEndY - srcY);
    const sliceCanvas = document.createElement('canvas');
    sliceCanvas.width = canvas.width;
    sliceCanvas.height = srcH;
    const sCtx = sliceCanvas.getContext('2d');
    if (sCtx) {
      sCtx.fillStyle = backgroundColor;
      sCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
      sCtx.drawImage(canvas, 0, srcY, canvas.width, srcH, 0, 0, canvas.width, srcH);
    }

    const sliceHeightMm = srcH / pxPerMm;
    const mime = imageType === 'PNG' ? 'image/png' : 'image/jpeg';
    const dataUrl = sliceCanvas.toDataURL(mime, 0.94);
    pdf.addImage(dataUrl, imageType, marginMm, marginMm, usableWidthMm, sliceHeightMm);

    srcY = sliceEndY;
    pageIndex++;
  }

  return deliverPDF(pdf, filename);
};
