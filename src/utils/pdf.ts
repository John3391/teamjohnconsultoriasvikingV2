import type jsPDF from 'jspdf';
import { DietDayKey, Student, StudentDietPlan, TeamStore, WeekPeriod } from '../types';
import {
  LIFTS,
  RPG_CHAIN_LABELS,
  e1,
  formatBRL,
  formatDateBR,
  generateWarmupRoutine,
  getDivisionMeta,
  getEquipmentMeta,
  getExerciseLoad,
  getExerciseRecordedRpeStats,
  getExerciseSetsCount,
  getMethodologyMeta,
  getPaymentStatus,
  getResolvedExerciseRM,
  getResolvedMethodPairs,
  getSafeExternalVideoUrl,
  getStudentLoadRoundingStep,
  isCardioExercise,
  isMobilityExercise,
  isRpgExercise,
  iso,
  parseExercisePrescription,
  resolveTopSetBackOffConfig,
} from './calc';
import type { StudentVolumeSummary, UnifiedPerformanceSession } from './performance';
import {
  DIET_DAY_META,
  DIET_DAY_ORDER,
  MEAL_PERIOD_META,
  getDietDayNote,
  getDietMealsForDay,
  getDietScopeBadgeLabel,
  getEffectiveCycleWeeksCount,
  suggestDefaultFiberGoal,
  sumMealItems,
  summarizeDayMeals,
  summarizeNutritionRange,
} from './nutrition';
import { CARB_CYCLE_DAY_META, computeCarbCycleWeeklySummary } from './dietEngine';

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
  includeResults?: boolean;
}

export const exportWorkoutPDF = async ({
  store,
  student,
  scope,
  weekIndex = 0,
  tabLabel,
  onlyPublished = false,
  includeResults = true,
}: ExportWorkoutPDFOptions): Promise<PDFExportResult> => {
  const { default: JsPDF } = await import('jspdf');
  const doc = new JsPDF({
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

        const baseSets = parsedPresc.setsCount;
        const effectiveSets =
          !parsedPresc.isDuration && ex.actualSets && ex.actualSets > 0 ? ex.actualSets : baseSets;
        const dnMap = ex.dn || {};
        const doneSetsCount = Array.from({ length: effectiveSets }).filter(
          (_, sIdx) => dnMap[`s${sIdx}`]
        ).length;
        const rpeStats = getExerciseRecordedRpeStats(ex);

        // Detail sublines
        const subLines: string[] = [];

        if (includeResults) {
          const resParts: string[] = [];
          if (doneSetsCount > 0 || ex.actualSets || ex.actualReps) {
            const actualSummary =
              !parsedPresc.isDuration && (ex.actualSets || ex.actualReps)
                ? ` (${ex.actualSets || baseSets}x${ex.actualReps || parsedPresc.repsOrMinutes})`
                : '';
            resParts.push(`Series: ${doneSetsCount}/${effectiveSets}${actualSummary}`);
          }
          if (rpeStats.avgRpe !== null) {
            resParts.push(
              rpeStats.maxRpe && rpeStats.maxRpe !== rpeStats.avgRpe
                ? `RPE real: ${rpeStats.avgRpe} (pico ${rpeStats.maxRpe})`
                : `RPE real: ${rpeStats.avgRpe}`
            );
          }
          if (resParts.length > 0) {
            subLines.push(`Resultado: ${resParts.join(' · ')}`);
          }
          if (ex.studentNotes?.trim()) {
            subLines.push(`Obs. do Aluno: ${ex.studentNotes.trim()}`);
          }
          if (ex.fb?.t?.trim()) {
            subLines.push(`Feedback do Aluno: ${ex.fb.t.trim()}`);
          }
          if (ex.fl) {
            subLines.push(
              `Falha registrada: ${ex.fl.n}/${ex.fl.t} reps com ${ex.fl.k} kg (1RM est. ${ex.fl.e} kg)`
            );
          }
        }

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
          const pairs = getResolvedMethodPairs(ex, ex.sr || '3x12');
          const pairText =
            pairs.length > 0
              ? ` (+ ${pairs.map((p) => p.n).join(' + ')})`
              : ex.methodPair
              ? ` (+ ${ex.methodPair})`
              : '';
          const detText = ex.methodDetail ? ` - ${ex.methodDetail}` : '';
          subLines.push(`Metodo: ${ex.method}${pairText}${detText}`);
          pairs.forEach((p, pIdx) => {
            const safeLink = getSafeExternalVideoUrl(p.videoUrl);
            const linkText = safeLink ? ` | Link: ${safeLink}` : '';
            const loadText = p.k && p.k > 0 ? ` · ${p.k} kg` : '';
            subLines.push(
              `  ${pIdx + 2}o Exercicio: ${p.n} · ${p.sr || ex.sr}${loadText}${linkText}`
            );
          });
        } else if (ex.methodDetail) {
          subLines.push(`Protocolo: ${ex.methodDetail}`);
        }

        const hasWarmupPrescription =
          Boolean(ex.wu) || (Array.isArray(ex.wl) && ex.wl.length > 0);
        if (hasWarmupPrescription && !isCardio && !isMob && !isRpg) {
          const warmupSets =
            ex.wl && ex.wl.length > 0
              ? ex.wl
              : generateWarmupRoutine(
                  targetLoad,
                  ex.n,
                  parsedPresc.repsOrMinutes || 5,
                  getStudentLoadRoundingStep(student)
                ).sets.map((set) => [set.kg, set.reps] as [number, number]);
          const warmupSummary = warmupSets
            .map(([kg, reps]) => `${kg > 0 ? `${kg} kg` : 'Leve'} x${reps}`)
            .join(' -> ');
          if (warmupSummary) {
            subLines.push(`Aquecimento prescrito: ${warmupSummary}`);
          }
        }

        const boCfg = resolveTopSetBackOffConfig(
          student,
          ex,
          targetLoad,
          parsedPresc.repsOrMinutes || 5,
          getStudentLoadRoundingStep(student)
        );
        if (boCfg.enabled && boCfg.kg > 0) {
          subLines.push(
            `Back-off (${boCfg.sets}x${boCfg.reps} · -${boCfg.dropPct}%): ${boCfg.kg} kg`
          );
        }
        if (ex.progression) {
          subLines.push(`Progressao: ${ex.progression}`);
        }
        const techNote = student.techniqueNotes?.[ex.n]?.trim();
        if (techNote) {
          subLines.push(`Nota tecnica fixa: ${techNote}`);
        }

        const isDoneEx = includeResults && effectiveSets > 0 && doneSetsCount >= effectiveSets;
        const nameLabel = isDoneEx ? `[OK] ${ex.n}` : ex.n;
        const nameWrapped = doc.splitTextToSize(cleanPdfText(nameLabel), 93);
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
        const rpeText =
          includeResults && rpeStats.avgRpe !== null
            ? `${rpeStats.avgRpe}`
            : isCardio || isMob || isRpg
            ? ex.r
              ? `${ex.r}`
              : '-'
            : `${ex.r || week.r || 8}`;
        const srText = cleanPdfText(
          includeResults && !parsedPresc.isDuration && (ex.actualSets || ex.actualReps)
            ? `${ex.actualSets || baseSets}x${ex.actualReps || parsedPresc.repsOrMinutes}`
            : ex.sr || parsedPresc.displaySummary || '-'
        );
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
        if (isDoneEx) doc.setTextColor(22, 130, 82);
        else doc.setTextColor(...C_TEXT);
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
  const { default: JsPDF } = await import('jspdf');
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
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
const UNSUPPORTED_COLOR_CHECK_RE = /(?:oklch|oklab|color-mix|\blab\(|\blch\(|\bcolor\()/i;
const SAFE_COLOR_OUTPUT_RE = /^(?:#[0-9a-f]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\)|transparent)$/i;

const resolveCssColorToRgba = (() => {
  let ctx: CanvasRenderingContext2D | null = null;
  const cache = new Map<string, string>();
  return (colorExpr: string): string => {
    const trimmed = colorExpr.trim();
    if (!trimmed) return trimmed;
    if (SAFE_COLOR_OUTPUT_RE.test(trimmed) && !UNSUPPORTED_COLOR_CHECK_RE.test(trimmed)) {
      return trimmed;
    }
    const hit = cache.get(trimmed);
    if (hit !== undefined) return hit;
    if (/\bvar\(/i.test(trimmed)) {
      return 'rgba(217, 172, 60, 0.2)';
    }
    try {
      if (!ctx && typeof document !== 'undefined') {
        const c = document.createElement('canvas');
        c.width = 1;
        c.height = 1;
        ctx = c.getContext('2d', { willReadFrequently: true });
      }
      if (!ctx) return 'rgba(217, 172, 60, 0.2)';

      const sentinel = '#010203';
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = sentinel;
      ctx.fillStyle = trimmed;
      const normalized = ctx.fillStyle;

      if (normalized === sentinel && trimmed.toLowerCase() !== sentinel && trimmed.toLowerCase() !== 'rgb(1, 2, 3)') {
        const fallback = 'rgba(217, 172, 60, 0.2)';
        cache.set(trimmed, fallback);
        return fallback;
      }

      if (normalized && SAFE_COLOR_OUTPUT_RE.test(normalized) && !UNSUPPORTED_COLOR_CHECK_RE.test(normalized)) {
        cache.set(trimmed, normalized);
        return normalized;
      }

      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = trimmed;
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      const alpha = Number((data[3] / 255).toFixed(3));
      const rgba = `rgba(${data[0]}, ${data[1]}, ${data[2]}, ${alpha})`;
      cache.set(trimmed, rgba);
      return rgba;
    } catch {
      return 'rgba(217, 172, 60, 0.2)';
    }
  };
})();

const INNERMOST_COLOR_FN_RE = /(?:oklch|oklab|color-mix|lab|lch|color)\([^()]*\)/gi;
const NESTED_COLOR_FN_RE = /(?:oklch|oklab|color-mix|lab|lch|color)\([^()]*(?:\([^()]*\)[^()]*)*\)/gi;

const sanitizeCssTextForHtml2Canvas = (cssText: string): string => {
  let out = cssText
    .replace(
      /(\(\s*)in\s+(?:oklab|oklch|lab|lch|srgb|srgb-linear|display-p3|a98-rgb|prophoto-rgb|rec2020|hsl|hwb)(?:\s+(?:shorter|longer|increasing|decreasing)\s+hue)?\s*,\s*/gi,
      '$1'
    )
    .replace(
      /\s+in\s+(?:oklab|oklch|lab|lch|srgb|srgb-linear|display-p3|a98-rgb|prophoto-rgb|rec2020|hsl|hwb)(?:\s+(?:shorter|longer|increasing|decreasing)\s+hue)?(?=\s*,|\s*\)|\s*;|\s*\})/gi,
      ''
    );

  // Resolve innermost color functions first (e.g., oklch(...) inside color-mix(...))
  for (let pass = 0; pass < 4; pass++) {
    if (!UNSUPPORTED_COLOR_CHECK_RE.test(out)) break;
    const next = out.replace(INNERMOST_COLOR_FN_RE, (match) => resolveCssColorToRgba(match));
    if (next === out) break;
    out = next;
  }

  // Fallback for any remaining multi-nested color expressions (e.g. color-mix with var(...))
  if (UNSUPPORTED_COLOR_CHECK_RE.test(out)) {
    out = out.replace(NESTED_COLOR_FN_RE, (match) => resolveCssColorToRgba(match));
  }

  return out;
};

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

export interface CaptureSanitizedCanvasOptions {
  element: HTMLElement;
  backgroundColor?: string;
  windowWidth?: number;
  scale?: number;
}

const captureSanitizedElementCanvas = async ({
  element,
  backgroundColor = '#080505',
  windowWidth = 1100,
  scale = 2,
}: CaptureSanitizedCanvasOptions): Promise<HTMLCanvasElement> => {
  const { default: html2canvas } = await import('html2canvas');
  try {
    await (document as unknown as { fonts?: { ready: Promise<unknown> } }).fonts?.ready;
  } catch {}

  const canvas = await html2canvas(element, {
    scale,
    backgroundColor,
    useCORS: true,
    allowTaint: false,
    logging: false,
    scrollX: 0,
    scrollY: 0,
    windowWidth,
    imageTimeout: 8000,
    onclone: (clonedDoc, clonedEl) => {
      const win = clonedDoc.defaultView || window;
      const isStylableNode = (n: unknown): n is HTMLElement | SVGElement =>
        !!n && typeof n === 'object' && (n as Node).nodeType === 1 && 'style' in n;

      // 1. Ensure cloned element has stable target layout width & unhides hidden offscreen containers
      if (clonedEl.classList.contains('hidden')) {
        clonedEl.classList.remove('hidden');
        clonedEl.style.display = 'block';
      }
      clonedEl.style.position = 'static';
      clonedEl.style.left = 'auto';
      clonedEl.style.top = 'auto';
      clonedEl.style.width = `${windowWidth}px`;
      clonedEl.style.maxWidth = 'none';
      clonedEl.style.boxSizing = 'border-box';

      let cur: HTMLElement | null = clonedEl as HTMLElement;
      while (cur && cur.tagName !== 'BODY') {
        const s = cur.style;
        if (cur.classList.contains('hidden') || s.display === 'none') {
          cur.classList.remove('hidden');
          s.display = 'block';
        }
        if (cur.classList.contains('opacity-0') || s.opacity === '0') s.opacity = '1';
        if (cur.classList.contains('h-0') || s.height === '0px') s.height = 'auto';
        if (cur.classList.contains('w-0') || s.width === '0px') s.width = `${windowWidth}px`;
        if (cur.classList.contains('overflow-hidden')) s.overflow = 'visible';
        if (cur.classList.contains('pointer-events-none')) s.position = 'static';
        cur = cur.parentElement;
      }

      // 2. Guard images against non-CORS tainting or broken loads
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

      // 3. Stabilize Recharts/D3 SVG sizing & visibility inside cloned tree
      clonedEl.querySelectorAll('.recharts-wrapper, .recharts-responsive-container').forEach((wrapper) => {
        if (isStylableNode(wrapper)) {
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

      // 4. Inline-sanitize computed colors BEFORE rewriting stylesheets so CSS vars resolve accurately
      // Note: Do NOT check `instanceof HTMLElement` across html2canvas's clone iframe realm.
      const nodesToSanitize: Element[] = [];
      if (clonedDoc.documentElement) nodesToSanitize.push(clonedDoc.documentElement);
      if (clonedDoc.body) nodesToSanitize.push(clonedDoc.body);
      nodesToSanitize.push(clonedEl, ...Array.from(clonedEl.querySelectorAll('*')));

      const cssColorProps = [
        'color',
        'background-color',
        'border-top-color',
        'border-right-color',
        'border-bottom-color',
        'border-left-color',
        'border-block-start-color',
        'border-block-end-color',
        'border-inline-start-color',
        'border-inline-end-color',
        'outline-color',
        'text-decoration-color',
        'caret-color',
        'column-rule-color',
        'accent-color',
        'fill',
        'stroke',
        'stop-color',
        'flood-color',
        'lighting-color',
        '-webkit-text-fill-color',
        '-webkit-text-stroke-color',
      ] as const;

      const svgColorAttrs = ['fill', 'stroke', 'stop-color', 'flood-color', 'lighting-color', 'color'] as const;

      nodesToSanitize.forEach((node) => {
        if (!isStylableNode(node)) return;
        const computed = win.getComputedStyle(node);
        const styleTarget = node.style;

        cssColorProps.forEach((prop) => {
          const val = computed.getPropertyValue(prop);
          if (val && UNSUPPORTED_COLOR_CHECK_RE.test(val)) {
            styleTarget.setProperty(prop, resolveCssColorToRgba(val), 'important');
          }
        });

        const bgImg = computed.getPropertyValue('background-image');
        if (
          bgImg &&
          bgImg !== 'none' &&
          (UNSUPPORTED_COLOR_CHECK_RE.test(bgImg) || /\bin\s+(?:oklab|oklch|lab|lch|srgb|display-p3)/i.test(bgImg))
        ) {
          const sanitizedBg = sanitizeCssTextForHtml2Canvas(bgImg);
          styleTarget.setProperty(
            'background-image',
            UNSUPPORTED_COLOR_CHECK_RE.test(sanitizedBg) ? 'none' : sanitizedBg,
            'important'
          );
        }

        ['box-shadow', 'text-shadow'].forEach((shadowProp) => {
          const shadowVal = computed.getPropertyValue(shadowProp);
          if (shadowVal && shadowVal !== 'none' && UNSUPPORTED_COLOR_CHECK_RE.test(shadowVal)) {
            const sanitizedShadow = sanitizeCssTextForHtml2Canvas(shadowVal);
            styleTarget.setProperty(
              shadowProp,
              UNSUPPORTED_COLOR_CHECK_RE.test(sanitizedShadow) ? 'none' : sanitizedShadow,
              'important'
            );
          }
        });

        ['backdrop-filter', '-webkit-backdrop-filter'].forEach((bfProp) => {
          const bfVal = computed.getPropertyValue(bfProp);
          if (bfVal && bfVal !== 'none') {
            styleTarget.setProperty(bfProp, 'none', 'important');
          }
        });

        svgColorAttrs.forEach((attr) => {
          const attrVal = node.getAttribute(attr);
          if (attrVal && UNSUPPORTED_COLOR_CHECK_RE.test(attrVal)) {
            node.setAttribute(attr, resolveCssColorToRgba(attrVal));
          }
        });
      });

      // 5. Rewrite <style> tags and inline-sanitize same-origin <link rel="stylesheet"> sheets
      // so CSS variables and pseudo-elements (::before/::after) cannot introduce oklch/oklab
      clonedDoc.querySelectorAll('style').forEach((styleTag) => {
        if (
          styleTag.textContent &&
          (UNSUPPORTED_COLOR_CHECK_RE.test(styleTag.textContent) ||
            /\bin\s+(?:oklab|oklch|lab|lch|srgb|display-p3)/i.test(styleTag.textContent))
        ) {
          styleTag.textContent = sanitizeCssTextForHtml2Canvas(styleTag.textContent);
        }
      });

      try {
        Array.from(clonedDoc.styleSheets).forEach((sheet) => {
          const owner = sheet.ownerNode;
          if (!owner || owner.nodeName !== 'LINK') return;
          try {
            const rules = sheet.cssRules;
            if (!rules) return;
            const rawCss = Array.from(rules)
              .map((r) => r.cssText)
              .join('\n');
            if (
              UNSUPPORTED_COLOR_CHECK_RE.test(rawCss) ||
              /\bin\s+(?:oklab|oklch|lab|lch|srgb|display-p3)/i.test(rawCss)
            ) {
              const replacementStyle = clonedDoc.createElement('style');
              replacementStyle.textContent = sanitizeCssTextForHtml2Canvas(rawCss);
              owner.parentNode?.insertBefore(replacementStyle, owner);
              (owner as HTMLLinkElement).disabled = true;
              owner.parentNode?.removeChild(owner);
            }
          } catch {
            // Cross-origin stylesheet; computed inline styles already cover rendered nodes
          }
        });
      } catch {
        // Ignore styleSheets iteration errors
      }
    },
  });

  return canvas;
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
  const canvas = await captureSanitizedElementCanvas({
    element,
    backgroundColor,
    windowWidth,
    scale: 2,
  });

  if (canvas.width <= 0 || canvas.height <= 0) {
    throw new Error('Conteúdo com dimensão zero ao capturar PDF.');
  }

  const { default: JsPDF } = await import('jspdf');
  const pdf = new JsPDF({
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

// High-Contrast Shareable Workout Summary Image (PNG / JPEG) Renderer & Exporter
export interface ExportWorkoutImageOptions {
  store: TeamStore;
  student: Student;
  scope: 'tab' | 'week';
  weekIndex?: number;
  tabLabel?: string;
  includeResults?: boolean;
  format?: 'png' | 'jpeg';
  action?: 'share' | 'download';
}

const wrapCanvasText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] => {
  const words = (text || '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
};

const drawRoundedRectPath = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
};

const loadSafeLogoImage = (src?: string | null): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    if (!src || (!src.startsWith('data:') && !src.startsWith('blob:') && !src.startsWith('/'))) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 1500);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img.naturalWidth > 0 ? img : null);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });

export const generateWorkoutSummaryCanvas = async ({
  store,
  student,
  scope,
  weekIndex = 0,
  tabLabel,
  includeResults = true,
}: ExportWorkoutImageOptions): Promise<{ canvas: HTMLCanvasElement; filename: string }> => {
  const safeWeekIdx = Math.min(
    Math.max(0, weekIndex),
    Math.max(0, (student.weeks || []).length - 1)
  );
  const week = student.weeks?.[safeWeekIdx];
  if (!week) {
    throw new Error('Nenhuma semana de treino disponível para gerar a imagem.');
  }

  const allTabs = week.tr && week.tr.length > 0 ? week.tr : ['A', 'B', 'C'];
  const tabsToRender =
    scope === 'tab' && tabLabel
      ? [tabLabel]
      : allTabs;

  // Aggregate session & results metrics
  let totalSets = 0;
  let doneSets = 0;
  let totalExercises = 0;
  let doneExercises = 0;
  let totalTonnageKg = 0;
  const rpeAccumulator: number[] = [];

  interface PreparedExerciseRow {
    index: number;
    name: string;
    prescriptionLine: string;
    resultLine: string | null;
    noteLine: string | null;
    methodBadge: string | null;
    isDone: boolean;
  }

  interface PreparedTabGroup {
    tab: string;
    isTabCompleted: boolean;
    coachNote: string | null;
    rows: PreparedExerciseRow[];
  }

  const preparedGroups: PreparedTabGroup[] = tabsToRender.map((tab) => {
    const tabExercises = (week.ex || []).filter((ex) => ex.d === tab);
    const rows: PreparedExerciseRow[] = tabExercises.map((ex, idx) => {
      const isCardio = isCardioExercise(ex.n, store.lib);
      const isMob = isMobilityExercise(ex.n, store.lib);
      const isRpg = isRpgExercise(ex.n, store.lib);
      const parsed = parseExercisePrescription(ex.sr, isCardio, ex.mobilityMode === 'isometria');
      const baseSets = getExerciseSetsCount(ex, store.lib);
      const effectiveSets =
        !parsed.isDuration && ex.actualSets && ex.actualSets > 0 ? ex.actualSets : baseSets;
      const effectiveReps =
        !parsed.isDuration && ex.actualReps && ex.actualReps > 0
          ? ex.actualReps
          : parsed.repsOrMinutes;
      const dnMap = ex.dn || {};
      const doneCount = Array.from({ length: effectiveSets }).filter(
        (_, sIdx) => dnMap[`s${sIdx}`]
      ).length;
      const isDone = effectiveSets > 0 && doneCount >= effectiveSets;

      totalExercises += 1;
      if (isDone) doneExercises += 1;
      totalSets += effectiveSets;
      doneSets += Math.min(effectiveSets, doneCount);

      const loadKg = getExerciseLoad(student, ex);
      const setsForVolume = includeResults && doneCount > 0 ? doneCount : effectiveSets;
      if (!parsed.isDuration && loadKg > 0 && setsForVolume > 0 && effectiveReps > 0) {
        totalTonnageKg += Math.round(setsForVolume * effectiveReps * loadKg);
      }

      const rpeStats = getExerciseRecordedRpeStats(ex);
      if (includeResults && rpeStats.avgRpe !== null) {
        rpeAccumulator.push(rpeStats.avgRpe);
      } else if (ex.r > 0) {
        rpeAccumulator.push(ex.r);
      }

      const resolved = getResolvedExerciseRM(student, ex);
      const methodMeta = getMethodologyMeta(ex.method);
      const rxSummary = parsed.isDuration
        ? parsed.displaySummary
        : `${effectiveSets}×${effectiveReps}`;
      const loadStr =
        loadKg > 0
          ? `${loadKg} kg${ex.p > 0 && resolved.rm > 0 ? ` (${ex.p}%)` : ''}`
          : isCardio
          ? 'Cardio'
          : isMob
          ? 'Mobilidade'
          : isRpg
          ? 'Postural'
          : 'Carga livre';
      const targetRpe = ex.r || week.r || 8;
      const prescriptionLine = `${rxSummary}  ·  ${loadStr}  ·  RPE Alvo ${targetRpe}`;

      let resultLine: string | null = null;
      if (includeResults) {
        const parts: string[] = [];
        if (effectiveSets > 0 && (doneCount > 0 || ex.actualSets || ex.actualReps)) {
          parts.push(`${doneCount}/${effectiveSets} séries`);
        }
        if (rpeStats.avgRpe !== null) {
          parts.push(
            rpeStats.maxRpe && rpeStats.maxRpe !== rpeStats.avgRpe
              ? `RPE ${rpeStats.avgRpe} (pico ${rpeStats.maxRpe})`
              : `RPE ${rpeStats.avgRpe}`
          );
        }
        if (ex.fl) {
          parts.push(`Falha ${ex.fl.n}/${ex.fl.t} reps · 1RM est. ${ex.fl.e} kg`);
        }
        if (parts.length > 0) {
          resultLine = `Realizado: ${parts.join('  ·  ')}`;
        }
      }

      const noteLine =
        includeResults && ex.studentNotes?.trim()
          ? `Obs.: ${ex.studentNotes.trim()}`
          : includeResults && ex.fb?.t?.trim()
          ? `Feedback: ${ex.fb.t.trim()}`
          : !includeResults && ex.progression?.trim()
          ? `Progressão: ${ex.progression.trim()}`
          : null;

      return {
        index: idx + 1,
        name: ex.n,
        prescriptionLine,
        resultLine,
        noteLine,
        methodBadge: methodMeta ? methodMeta.shortLabel : null,
        isDone,
      };
    });

    return {
      tab,
      isTabCompleted: Boolean(week.completedTabs?.includes(tab)),
      coachNote: week.notes?.[tab]?.trim() || null,
      rows,
    };
  });

  const completionPct =
    totalSets > 0 ? Math.min(100, Math.round((doneSets / totalSets) * 100)) : 0;
  const avgRpeDisplay =
    rpeAccumulator.length > 0
      ? (rpeAccumulator.reduce((a, b) => a + b, 0) / rpeAccumulator.length).toFixed(1)
      : String(week.r || 8);

  // Measure layout height first using a scratch 2D context
  const W = 1080;
  const PAD_X = 56;
  const INNER_W = W - PAD_X * 2;
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d')!;

  const groupLayouts = preparedGroups.map((grp) => {
    let coachNoteLines: string[] = [];
    if (grp.coachNote) {
      mCtx.font = 'italic 23px Inter, system-ui, sans-serif';
      coachNoteLines = wrapCanvasText(mCtx, `Nota: "${grp.coachNote}"`, INNER_W - 56).slice(0, 3);
    }

    const rowLayouts = grp.rows.map((row) => {
      mCtx.font = '700 28px Inter, system-ui, sans-serif';
      const nameMaxW = INNER_W - (row.isDone ? 250 : 140);
      const nameLines = wrapCanvasText(mCtx, row.name, nameMaxW).slice(0, 2);
      mCtx.font = '500 23px Inter, system-ui, sans-serif';
      const noteLines = row.noteLine
        ? wrapCanvasText(mCtx, row.noteLine, INNER_W - 110).slice(0, 2)
        : [];
      const rowH =
        44 +
        nameLines.length * 34 +
        32 +
        (row.resultLine ? 32 : 0) +
        (noteLines.length > 0 ? noteLines.length * 28 + 6 : 0);
      return { row, nameLines, noteLines, rowH };
    });

    const headerH = 68;
    const noteH = coachNoteLines.length > 0 ? coachNoteLines.length * 30 + 34 : 0;
    const bodyH =
      rowLayouts.length > 0
        ? rowLayouts.reduce((acc, item) => acc + item.rowH + 14, 0)
        : 92;
    return { grp, coachNoteLines, rowLayouts, headerH, noteH, bodyH };
  });

  const TOP_H = 385;
  const FOOTER_H = 128;
  const groupsTotalH = groupLayouts.reduce(
    (acc, g) => acc + g.headerH + g.noteH + g.bodyH + 22,
    0
  );
  const H = Math.min(8000, Math.max(760, TOP_H + groupsTotalH + FOOTER_H));

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#120909');
  bgGrad.addColorStop(0.45, '#090505');
  bgGrad.addColorStop(1, '#150c08');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle top gold glow
  const glow = ctx.createRadialGradient(W * 0.5, 0, 20, W * 0.5, 0, 620);
  glow.addColorStop(0, 'rgba(217, 172, 60, 0.18)');
  glow.addColorStop(1, 'rgba(217, 172, 60, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 520);

  // Outer card frame
  drawRoundedRectPath(ctx, 24, 24, W - 48, H - 48, 30);
  ctx.strokeStyle = 'rgba(217, 172, 60, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  let y = 58;

  // Brand + Mode Badge Row
  const logoImg = await loadSafeLogoImage(store.logo);
  let brandOffsetX = PAD_X;
  if (logoImg) {
    ctx.save();
    drawRoundedRectPath(ctx, PAD_X, y, 64, 64, 14);
    ctx.clip();
    ctx.drawImage(logoImg, PAD_X, y, 64, 64);
    ctx.restore();
    drawRoundedRectPath(ctx, PAD_X, y, 64, 64, 14);
    ctx.strokeStyle = '#d9ac3c';
    ctx.lineWidth = 2;
    ctx.stroke();
    brandOffsetX += 82;
  }

  ctx.font = '700 26px Cinzel, Georgia, serif';
  ctx.fillStyle = '#d9ac3c';
  ctx.fillText((store.name || 'TEAM JOHN CONSULTORIAS').toUpperCase(), brandOffsetX, y + 28);

  ctx.font = '500 21px Inter, system-ui, sans-serif';
  ctx.fillStyle = '#c2b29d';
  const scopeSubtitle =
    scope === 'tab' && tabLabel
      ? `Semana ${safeWeekIdx + 1} · ${week.ph} · Treino ${tabLabel}`
      : `Semana ${safeWeekIdx + 1} · ${week.ph} · Resumo Semanal`;
  ctx.fillText(scopeSubtitle, brandOffsetX, y + 56);

  // Right status pill
  const hasRealized = includeResults && doneSets > 0;
  const pillText = hasRealized ? 'RESULTADOS DO TREINO' : 'FICHA DE TREINO';
  ctx.font = '700 18px Inter, system-ui, sans-serif';
  const pillW = ctx.measureText(pillText).width + 36;
  drawRoundedRectPath(ctx, W - PAD_X - pillW, y + 8, pillW, 42, 21);
  ctx.fillStyle = hasRealized ? 'rgba(52, 211, 153, 0.16)' : 'rgba(217, 172, 60, 0.18)';
  ctx.fill();
  ctx.strokeStyle = hasRealized ? '#34d399' : '#d9ac3c';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = hasRealized ? '#34d399' : '#e8c056';
  ctx.fillText(pillText, W - PAD_X - pillW + 18, y + 35);

  y += 90;

  // Athlete Title
  ctx.font = '700 40px Inter, system-ui, sans-serif';
  ctx.fillStyle = '#f2e8d2';
  ctx.fillText(student.name, PAD_X, y + 32);

  ctx.font = '500 22px Inter, system-ui, sans-serif';
  ctx.fillStyle = '#ab9a86';
  const modDetail =
    student.mod === 'Powerlifting'
      ? `${student.mod} (${getDivisionMeta(student.division).shortLabel})`
      : student.mod;
  ctx.fillText(
    `${modDetail}  ·  Base ${week.p || 0}% 1RM  ·  ${formatDateBR(iso(new Date()))}`,
    PAD_X,
    y + 66
  );

  y += 96;

  // 4 KPI Metric Tiles
  const kpiGap = 16;
  const kpiW = (INNER_W - kpiGap * 3) / 4;
  const kpiH = 114;
  const kpis = [
    {
      label: 'CONCLUSÃO',
      value: `${completionPct}%`,
      sub: `${doneSets}/${totalSets} séries`,
      accent: completionPct === 100 ? '#34d399' : '#d9ac3c',
    },
    {
      label: 'EXERCÍCIOS',
      value: `${doneExercises}/${totalExercises}`,
      sub: doneExercises === totalExercises && totalExercises > 0 ? 'Treino completo' : 'prescritos',
      accent: '#f2e8d2',
    },
    {
      label: 'VOLUME CARGA',
      value: totalTonnageKg > 0 ? `${totalTonnageKg.toLocaleString('pt-BR')} kg` : '-',
      sub: hasRealized ? 'tonelagem feita' : 'tonelagem alvo',
      accent: '#e8c056',
    },
    {
      label: hasRealized ? 'RPE MÉDIO' : 'RPE ALVO',
      value: avgRpeDisplay,
      sub: 'intensidade',
      accent: '#6fa8bf',
    },
  ];

  kpis.forEach((k, idx) => {
    const kx = PAD_X + idx * (kpiW + kpiGap);
    drawRoundedRectPath(ctx, kx, y, kpiW, kpiH, 16);
    ctx.fillStyle = '#1b100f';
    ctx.fill();
    ctx.strokeStyle = '#3b1b18';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = '700 16px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#ab9a86';
    ctx.fillText(k.label, kx + 18, y + 30);

    ctx.font = '700 32px Inter, system-ui, sans-serif';
    ctx.fillStyle = k.accent;
    ctx.fillText(k.value, kx + 18, y + 70);

    ctx.font = '500 17px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#c2b29d';
    ctx.fillText(k.sub, kx + 18, y + 96);
  });

  y += kpiH + 28;

  // Render Each Workout Day Group
  groupLayouts.forEach(({ grp, coachNoteLines, rowLayouts }) => {
    if (y + 120 > H - FOOTER_H) return;

    // Group Header Bar
    drawRoundedRectPath(ctx, PAD_X, y, INNER_W, 52, 12);
    ctx.fillStyle = '#241413';
    ctx.fill();
    ctx.strokeStyle = 'rgba(217, 172, 60, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = '700 24px Cinzel, Georgia, serif';
    ctx.fillStyle = '#d9ac3c';
    ctx.fillText(`TREINO ${grp.tab}`, PAD_X + 20, y + 34);

    const statusRight = grp.isTabCompleted
      ? `✔ Concluído · ${grp.rows.length} exerc.`
      : `${grp.rows.length} exercício(s)`;
    ctx.font = '600 20px Inter, system-ui, sans-serif';
    ctx.fillStyle = grp.isTabCompleted ? '#34d399' : '#c2b29d';
    const srW = ctx.measureText(statusRight).width;
    ctx.fillText(statusRight, W - PAD_X - 20 - srW, y + 33);

    y += 66;

    if (coachNoteLines.length > 0) {
      const noteBoxH = coachNoteLines.length * 30 + 24;
      drawRoundedRectPath(ctx, PAD_X, y, INNER_W, noteBoxH, 12);
      ctx.fillStyle = '#23180c';
      ctx.fill();
      ctx.strokeStyle = 'rgba(217, 172, 60, 0.4)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.font = 'italic 21px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#efe6d2';
      coachNoteLines.forEach((line, lIdx) => {
        ctx.fillText(line, PAD_X + 20, y + 30 + lIdx * 30);
      });
      y += noteBoxH + 14;
    }

    if (rowLayouts.length === 0) {
      drawRoundedRectPath(ctx, PAD_X, y, INNER_W, 74, 14);
      ctx.fillStyle = '#150c0c';
      ctx.fill();
      ctx.strokeStyle = '#3b1b18';
      ctx.stroke();
      ctx.font = '500 22px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#ab9a86';
      ctx.fillText('Nenhum exercício cadastrado neste dia.', PAD_X + 22, y + 45);
      y += 92;
      return;
    }

    rowLayouts.forEach(({ row, nameLines, noteLines, rowH }) => {
      if (y + rowH > H - FOOTER_H + 10) return;

      drawRoundedRectPath(ctx, PAD_X, y, INNER_W, rowH, 16);
      ctx.fillStyle = row.isDone ? '#141c16' : '#150c0c';
      ctx.fill();
      ctx.strokeStyle = row.isDone ? 'rgba(52, 211, 153, 0.45)' : '#3b1b18';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Left index badge
      drawRoundedRectPath(ctx, PAD_X + 18, y + 20, 44, 44, 10);
      ctx.fillStyle = row.isDone ? 'rgba(52, 211, 153, 0.18)' : 'rgba(217, 172, 60, 0.16)';
      ctx.fill();
      ctx.font = '700 22px Inter, system-ui, sans-serif';
      ctx.fillStyle = row.isDone ? '#34d399' : '#d9ac3c';
      const idxText = String(row.index).padStart(2, '0');
      ctx.fillText(idxText, PAD_X + 26, y + 49);

      // Right done or method pill
      if (row.isDone) {
        const okLabel = '✔ FEITO';
        ctx.font = '700 18px Inter, system-ui, sans-serif';
        const okW = ctx.measureText(okLabel).width + 24;
        drawRoundedRectPath(ctx, W - PAD_X - 18 - okW, y + 20, okW, 34, 17);
        ctx.fillStyle = 'rgba(52, 211, 153, 0.18)';
        ctx.fill();
        ctx.fillStyle = '#34d399';
        ctx.fillText(okLabel, W - PAD_X - 18 - okW + 12, y + 43);
      } else if (row.methodBadge) {
        ctx.font = '700 17px Inter, system-ui, sans-serif';
        const mW = ctx.measureText(row.methodBadge).width + 22;
        drawRoundedRectPath(ctx, W - PAD_X - 18 - mW, y + 20, mW, 32, 10);
        ctx.fillStyle = 'rgba(217, 172, 60, 0.15)';
        ctx.fill();
        ctx.fillStyle = '#d9ac3c';
        ctx.fillText(row.methodBadge, W - PAD_X - 18 - mW + 11, y + 42);
      }

      const textX = PAD_X + 80;
      let rowY = y + 46;

      // Exercise Name
      ctx.font = '700 28px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#f2e8d2';
      nameLines.forEach((line) => {
        ctx.fillText(line, textX, rowY);
        rowY += 34;
      });

      // Prescription line
      ctx.font = '600 23px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#d9ac3c';
      ctx.fillText(row.prescriptionLine, textX, rowY + 2);
      rowY += 32;

      // Realized result line
      if (row.resultLine) {
        ctx.font = '600 21px Inter, system-ui, sans-serif';
        ctx.fillStyle = '#34d399';
        ctx.fillText(row.resultLine, textX, rowY + 2);
        rowY += 32;
      }

      // Notes
      if (noteLines.length > 0) {
        ctx.font = '500 21px Inter, system-ui, sans-serif';
        ctx.fillStyle = '#c2b29d';
        noteLines.forEach((line) => {
          ctx.fillText(line, textX, rowY + 2);
          rowY += 28;
        });
      }

      y += rowH + 14;
    });

    y += 14;
  });

  // Footer
  const footerY = H - FOOTER_H + 18;
  ctx.strokeStyle = '#3b1b18';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(PAD_X, footerY);
  ctx.lineTo(W - PAD_X, footerY);
  ctx.stroke();

  const rmSummary = LIFTS.map((l) => `${l}: ${student.rm?.[l] || 0} kg`).join('  ·  ');
  ctx.font = '600 20px Inter, system-ui, sans-serif';
  ctx.fillStyle = '#c2b29d';
  ctx.fillText(`1RM Referência: ${rmSummary}`, PAD_X, footerY + 38);

  ctx.font = '600 18px Inter, system-ui, sans-serif';
  ctx.fillStyle = '#d9ac3c';
  ctx.fillText(
    `${store.name || 'Team John Consultorias'}  ·  Compartilhado em ${formatDateBR(iso(new Date()))}`,
    PAD_X,
    footerY + 72
  );

  const dateStr = iso(new Date());
  const scopeSlug =
    scope === 'tab' && tabLabel
      ? `sem${safeWeekIdx + 1}_treino_${slugifyFilename(tabLabel)}`
      : `semana_${safeWeekIdx + 1}`;
  const filename = `resumo_${slugifyFilename(student.name)}_${scopeSlug}_${dateStr}.png`;

  return { canvas, filename };
};

export const renderWorkoutSummaryDataUrl = async (
  options: ExportWorkoutImageOptions
): Promise<{ dataUrl: string; filename: string; width: number; height: number }> => {
  const { canvas, filename } = await generateWorkoutSummaryCanvas(options);
  return {
    dataUrl: canvas.toDataURL('image/png'),
    filename,
    width: canvas.width,
    height: canvas.height,
  };
};

export const exportWorkoutImage = async (
  options: ExportWorkoutImageOptions
): Promise<PDFExportResult> => {
  const format = options.format || 'png';
  const action = options.action || 'share';
  const { canvas, filename: basePngName } = await generateWorkoutSummaryCanvas(options);
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const filename =
    format === 'jpeg' ? basePngName.replace(/\.png$/i, '.jpg') : basePngName;

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Não foi possível gerar a imagem.'))),
      mime,
      0.95
    );
  });

  if (
    action === 'share' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    try {
      const file = new File([blob], filename, { type: mime });
      const shareData: ShareData = {
        files: [file],
        title: filename.replace(/\.(png|jpe?g)$/i, ''),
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
    }
  }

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

export const exportNutritionReportPDF = async (
  store: TeamStore,
  student: Student,
  days: number = 7
): Promise<PDFExportResult> => {
  const { default: JsPDF } = await import('jspdf');
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 16;

  const summary = summarizeNutritionRange(student, days);
  const goal = student.macroGoal;
  const fiberGoal = goal ? goal.fiberG ?? suggestDefaultFiberGoal(goal.calories) : null;

  let y = 12;
  doc.setFillColor(21, 12, 12);
  doc.roundedRect(marginX, y, contentWidth, 22, 2.5, 2.5, 'F');
  doc.setDrawColor(217, 172, 60);
  doc.roundedRect(marginX, y, contentWidth, 22, 2.5, 2.5, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(217, 172, 60);
  doc.text(cleanPdfText(store.name || 'Team John Consultorias').toUpperCase(), marginX + 4, y + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(242, 232, 210);
  doc.text(
    cleanPdfText(`Relatorio Nutricional (${days} dias) - Atleta: ${student.name}`),
    marginX + 4,
    y + 14.5
  );
  doc.setFontSize(7.5);
  doc.setTextColor(185, 168, 150);
  doc.text(cleanPdfText(`Emitido em ${formatDateBR(iso(new Date()))}`), marginX + 4, y + 19.5);
  y += 26;

  // Goal & Averages strip
  doc.setFillColor(250, 247, 242);
  doc.setDrawColor(220, 210, 195);
  doc.roundedRect(marginX, y, contentWidth, 16, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(28, 22, 20);
  const goalStr = goal
    ? `Meta Diaria: ${goal.calories} kcal (P ${goal.proteinG}g · C ${goal.carbsG}g · G ${goal.fatG}g · Fib ${fiberGoal}g)`
    : 'Meta Diaria: Nao definida';
  doc.text(cleanPdfText(goalStr), marginX + 3.5, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(90, 80, 72);
  const avgStr = `Media (${summary.loggedDaysCount} dias com registro): ${summary.averages.kcal} kcal · P ${summary.averages.protein}g · C ${summary.averages.carbs}g · G ${summary.averages.fat}g · Fib ${summary.averages.fiber}g | Adesao: ${summary.metDaysCount}/${days} dias`;
  doc.text(cleanPdfText(avgStr), marginX + 3.5, y + 11.8);
  y += 20;

  if (goal?.coachNote) {
    const noteLines = doc.splitTextToSize(
      cleanPdfText(`Comentario do Treinador: ${goal.coachNote}`),
      contentWidth - 6
    );
    const boxH = noteLines.length * 4 + 4;
    doc.setFillColor(254, 247, 228);
    doc.setDrawColor(217, 172, 60);
    doc.roundedRect(marginX, y, contentWidth, boxH, 1.2, 1.2, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(28, 22, 20);
    doc.text(noteLines, marginX + 3, y + 4.3);
    y += boxH + 4;
  }

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      doc.addPage();
      y = 14;
    }
  };

  // Daily summary table header
  const drawHeader = () => {
    doc.setFillColor(48, 32, 28);
    doc.rect(marginX, y, contentWidth, 6.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(242, 232, 210);
    doc.text('DATA', marginX + 3, y + 4.6);
    doc.text('KCAL', marginX + 34, y + 4.6);
    doc.text('PROT', marginX + 60, y + 4.6);
    doc.text('CARB', marginX + 82, y + 4.6);
    doc.text('GORD', marginX + 104, y + 4.6);
    doc.text('FIBRA', marginX + 126, y + 4.6);
    doc.text('STATUS', pageWidth - marginX - 3, y + 4.6, { align: 'right' });
    y += 6.8;
  };
  drawHeader();

  summary.dailyList.forEach((day, idx) => {
    ensureSpace(10);
    if (idx % 2 === 1) {
      doc.setFillColor(250, 247, 242);
      doc.rect(marginX, y, contentWidth, 7, 'F');
    }
    doc.setDrawColor(230, 222, 210);
    doc.line(marginX, y + 7, marginX + contentWidth, y + 7);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(28, 22, 20);
    doc.text(cleanPdfText(formatDateBR(day.date)), marginX + 3, y + 4.8);
    doc.text(cleanPdfText(`${day.totals.kcal}`), marginX + 34, y + 4.8);

    doc.setFont('helvetica', 'normal');
    doc.text(cleanPdfText(`${day.totals.protein}g`), marginX + 60, y + 4.8);
    doc.text(cleanPdfText(`${day.totals.carbs}g`), marginX + 82, y + 4.8);
    doc.text(cleanPdfText(`${day.totals.fat}g`), marginX + 104, y + 4.8);
    doc.text(cleanPdfText(`${day.totals.fiber}g`), marginX + 126, y + 4.8);

    const statusLabel =
      day.adherenceStatus === 'met'
        ? 'Na meta'
        : day.adherenceStatus === 'over'
        ? 'Acima'
        : day.adherenceStatus === 'under'
        ? 'Abaixo'
        : day.adherenceStatus === 'no_goal'
        ? 'Registrado'
        : 'Sem registro';
    doc.setFont('helvetica', 'bold');
    if (day.adherenceStatus === 'met') doc.setTextColor(34, 139, 94);
    else if (day.adherenceStatus === 'over') doc.setTextColor(192, 38, 28);
    else if (day.adherenceStatus === 'under') doc.setTextColor(184, 138, 34);
    else doc.setTextColor(105, 92, 82);
    doc.text(cleanPdfText(statusLabel), pageWidth - marginX - 3, y + 4.8, { align: 'right' });

    y += 7;
  });

  // Detailed meal breakdown for logged days
  const loggedDays = summary.dailyList.filter((d) => d.totals.itemsCount > 0);
  if (loggedDays.length > 0) {
    y += 6;
    ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(28, 22, 20);
    doc.text('Detalhamento das Refeicoes Registradas', marginX, y);
    y += 5;

    loggedDays.forEach((day) => {
      const dayDetail = summarizeDayMeals(student.mealLogs, day.date);
      ensureSpace(12);
      doc.setFillColor(237, 228, 210);
      doc.rect(marginX, y, contentWidth, 6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(28, 22, 20);
      doc.text(
        cleanPdfText(`${formatDateBR(day.date)} - Total: ${day.totals.kcal} kcal`),
        marginX + 3,
        y + 4.2
      );
      y += 7.5;

      dayDetail.meals
        .filter((m) => (m.items || []).length > 0)
        .forEach((meal) => {
          const mLabel = meal.title || MEAL_PERIOD_META[meal.period]?.label || meal.period;
          ensureSpace(7);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.8);
          doc.setTextColor(184, 138, 34);
          doc.text(cleanPdfText(`· ${mLabel}`), marginX + 4, y + 3.5);
          y += 4.5;

          meal.items.forEach((item) => {
            ensureSpace(5);
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7.4);
            doc.setTextColor(60, 52, 46);
            doc.text(
              cleanPdfText(
                `${item.foodName} (${item.quantity} ${item.unitLabel}) - ${item.kcal} kcal | P:${item.protein}g C:${item.carbs}g G:${item.fat}g Fib:${item.fiber}g`
              ),
              marginX + 8,
              y + 3.2
            );
            y += 4.2;
          });
        });
      y += 2;
    });
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(224, 214, 198);
    doc.line(marginX, pageHeight - 11, pageWidth - marginX, pageHeight - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(105, 92, 82);
    doc.text(
      cleanPdfText(`${store.name || 'Team John'} · Relatorio Nutricional de ${student.name}`),
      marginX,
      pageHeight - 6.5
    );
    doc.text(`Pagina ${p} de ${totalPages}`, pageWidth - marginX, pageHeight - 6.5, {
      align: 'right',
    });
  }

  const filename = `nutricao_${slugifyFilename(student.name)}_${days}d_${iso(new Date())}.pdf`;
  return deliverPDF(doc, filename);
};

export const exportPrescribedDietPDF = async (
  store: TeamStore,
  student: Student,
  dietPlan: StudentDietPlan
): Promise<PDFExportResult> => {
  const { default: JsPDF } = await import('jspdf');
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 16;

  let y = 12;
  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      doc.addPage();
      y = 14;
    }
  };

  // Header
  doc.setFillColor(21, 12, 12);
  doc.roundedRect(marginX, y, contentWidth, 24, 2.5, 2.5, 'F');
  doc.setDrawColor(217, 172, 60);
  doc.roundedRect(marginX, y, contentWidth, 24, 2.5, 2.5, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(217, 172, 60);
  doc.text(cleanPdfText(store.name || 'Team John Consultorias').toUpperCase(), marginX + 4, y + 7.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(242, 232, 210);
  const scopeLabel = getDietScopeBadgeLabel(dietPlan);
  const versionTag = `v${dietPlan.currentVersion || 1}`;
  doc.text(
    cleanPdfText(`Dieta Prescrita: ${dietPlan.title || 'Plano Alimentar'} (${scopeLabel} · ${versionTag})`),
    marginX + 4,
    y + 13.8
  );
  doc.setFontSize(7.8);
  doc.setTextColor(185, 168, 150);
  doc.text(
    cleanPdfText(
      `Aluno: ${student.name} | Peso: ${student.bw || '-'} kg | Status: ${dietPlan.published ? 'Publicada' : 'Rascunho'} | Emitido em ${formatDateBR(iso(new Date()))}`
    ),
    marginX + 4,
    y + 19.8
  );
  y += 28;

  // Macro goal summary
  const goal = student.macroGoal;
  if (goal && goal.calories > 0) {
    doc.setFillColor(250, 247, 242);
    doc.setDrawColor(220, 210, 195);
    doc.roundedRect(marginX, y, contentWidth, 12, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(28, 22, 20);
    doc.text(
      cleanPdfText(
        `Meta Diaria Alvo: ${goal.calories} kcal · P ${goal.proteinG}g · C ${goal.carbsG}g · G ${goal.fatG}g · Fibras ${goal.fiberG || suggestDefaultFiberGoal(goal.calories)}g`
      ),
      marginX + 3.5,
      y + 7.4
    );
    y += 15;
  }

  // Carb Cycling matrix if enabled
  if (dietPlan.generalNotes?.trim()) {
    const noteLines = doc.splitTextToSize(
      cleanPdfText(`Conduta e Orientacoes Gerais: ${dietPlan.generalNotes.trim()}`),
      contentWidth - 6
    );
    const boxH = noteLines.length * 4 + 4;
    ensureSpace(boxH + 3);
    doc.setFillColor(254, 247, 228);
    doc.setDrawColor(217, 172, 60);
    doc.roundedRect(marginX, y, contentWidth, boxH, 1.2, 1.2, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(28, 22, 20);
    doc.text(noteLines, marginX + 3, y + 4.3);
    y += boxH + 4;
  }

  const weekCount = getEffectiveCycleWeeksCount(dietPlan.scope, dietPlan.cycleWeeks);
  for (let weekIndex = 0; weekIndex < weekCount; weekIndex++) {
    const weeklyMap = DIET_DAY_ORDER.reduce((acc, dayKey) => {
      acc[dayKey] = getDietMealsForDay(dietPlan, dayKey, weekIndex);
      return acc;
    }, {} as Record<DietDayKey, ReturnType<typeof getDietMealsForDay>>);

    if (weekCount > 1) {
      const weekLabel = dietPlan.multiWeekPlans?.[weekIndex]?.label || `Semana ${weekIndex + 1}`;
      ensureSpace(12);
      doc.setFillColor(33, 19, 18);
      doc.roundedRect(marginX, y, contentWidth, 8, 1.2, 1.2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(217, 172, 60);
      doc.text(cleanPdfText(weekLabel), marginX + 3, y + 5.4);
      y += 10;
    }

    if (dietPlan.carbCycle?.enabled) {
      const ccSummary = computeCarbCycleWeeklySummary(weeklyMap, dietPlan.carbCycle);
      ensureSpace(26);
      doc.setFillColor(33, 19, 18);
      doc.roundedRect(marginX, y, contentWidth, 21, 1.5, 1.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(217, 172, 60);
      doc.text(
        cleanPdfText(
          `Ciclo de Carboidratos (${dietPlan.carbCycle.pattern.toUpperCase()}) · Media semanal: ${ccSummary.weeklyAverages.kcal} kcal (P ${ccSummary.weeklyAverages.protein}g · C ${ccSummary.weeklyAverages.carbs}g · G ${ccSummary.weeklyAverages.fat}g)`
        ),
        marginX + 3.5,
        y + 6
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(242, 232, 210);
      const colW = (contentWidth - 7) / 7;
      ccSummary.perDay.forEach((d, idx) => {
        const x = marginX + 3.5 + idx * colW;
        const meta = CARB_CYCLE_DAY_META[d.dayType];
        doc.text(
          cleanPdfText(`${DIET_DAY_META[d.day].shortLabel}: ${meta.shortLabel} (${d.totals.carbs}g C)`),
          x,
          y + 13
        );
        doc.text(cleanPdfText(`${d.totals.kcal} kcal`), x, y + 17.5);
      });
      y += 24;
    }

    const daySignatures = DIET_DAY_ORDER.map((dayKey) =>
      JSON.stringify(
        (weeklyMap[dayKey] || []).map((slot) => ({
          t: slot.title,
          tm: slot.time,
          i: (slot.items || []).map((item) => `${item.foodId}:${item.quantity}:${item.unitLabel}`),
          o: (slot.options || []).map((option) =>
            option.items.map((item) => `${item.foodId}:${item.quantity}:${item.unitLabel}`)
          ),
        }))
      )
    );
    const allDaysIdentical = daySignatures.every((sig) => sig === daySignatures[0]);
    const daysToPrint: Array<{ label: string; dayKey: DietDayKey }> = allDaysIdentical
      ? [{ label: 'Cardapio Padrao (Segunda a Domingo)', dayKey: 'seg' }]
      : DIET_DAY_ORDER.map((dayKey) => ({
          label: DIET_DAY_META[dayKey].label,
          dayKey,
        }));

    daysToPrint.forEach(({ label, dayKey }) => {
      const slots = weeklyMap[dayKey] || [];
      const dayTotals = sumMealItems(slots.flatMap((slot) => slot.items || []));
      const ccType = dietPlan.carbCycle?.enabled ? dietPlan.carbCycle.dayTypes?.[dayKey] : null;
      const ccLabel = ccType ? ` · ${CARB_CYCLE_DAY_META[ccType].badgeText}` : '';

      ensureSpace(16);
      doc.setFillColor(237, 228, 210);
      doc.setDrawColor(184, 138, 34);
      doc.roundedRect(marginX, y, contentWidth, 7.5, 1.2, 1.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(28, 22, 20);
      doc.text(cleanPdfText(`${label}${ccLabel}`), marginX + 3, y + 5.1);
      doc.setFontSize(7.8);
      doc.text(
        cleanPdfText(
          `${dayTotals.kcal} kcal | P ${dayTotals.protein}g · C ${dayTotals.carbs}g · G ${dayTotals.fat}g · Fib ${dayTotals.fiber}g`
        ),
        pageWidth - marginX - 3,
        y + 5.1,
        { align: 'right' }
      );
      y += 9.5;

      const dayNote = getDietDayNote(dietPlan, dayKey, weekIndex)?.trim();
      if (dayNote) {
        const noteLines = doc.splitTextToSize(cleanPdfText(`Orientacao do dia: ${dayNote}`), contentWidth - 10);
        const noteHeight = noteLines.length * 3.8 + 3;
        ensureSpace(noteHeight + 1);
        doc.setFillColor(254, 247, 228);
        doc.setDrawColor(217, 172, 60);
        doc.roundedRect(marginX, y, contentWidth, noteHeight, 1.2, 1.2, 'FD');
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7.2);
        doc.setTextColor(105, 92, 82);
        doc.text(noteLines, marginX + 5, y + 3.5);
        y += noteHeight + 1;
      }

      slots.forEach((slot) => {
        const slotTotals = sumMealItems(slot.items || []);
        ensureSpace(12);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.4);
        doc.setTextColor(150, 102, 14);
        doc.text(
          cleanPdfText(
            `${slot.time} - ${slot.title} (${slotTotals.kcal} kcal | P:${slotTotals.protein}g C:${slotTotals.carbs}g G:${slotTotals.fat}g)`
          ),
          marginX + 2,
          y + 4
        );
        y += 5.2;

        const printItems = (items: typeof slot.items, heading?: string) => {
          if (heading) {
            const headingLines = doc.splitTextToSize(cleanPdfText(heading), contentWidth - 10);
            ensureSpace(headingLines.length * 3.8 + 1);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7.2);
            doc.setTextColor(34, 120, 82);
            doc.text(headingLines, marginX + 5, y + 3);
            y += headingLines.length * 3.8 + 0.5;
          }
          items.forEach((item) => {
            const itemLines = doc.splitTextToSize(
              cleanPdfText(
                `· ${item.foodName}: ${item.quantity} ${item.unitLabel} (${item.gramsEquivalent}g) - ${item.kcal} kcal (P ${item.protein}g / C ${item.carbs}g / G ${item.fat}g)`
              ),
              contentWidth - 10
            );
            const itemHeight = itemLines.length * 3.8;
            ensureSpace(itemHeight + 1);
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7.6);
            doc.setTextColor(38, 30, 26);
            doc.text(itemLines, marginX + 5, y + 3.2);
            y += itemHeight;
          });
        };

        printItems(slot.items || []);
        (slot.options || []).forEach((option) => {
          printItems(option.items || [], `Opcao: ${option.label}`);
          if (option.notes?.trim()) {
            const optionNoteLines = doc.splitTextToSize(
              cleanPdfText(`Obs: ${option.notes.trim()}`),
              contentWidth - 10
            );
            ensureSpace(optionNoteLines.length * 3.8 + 1);
            doc.setFont('helvetica', 'italic');
            doc.setFontSize(7.2);
            doc.setTextColor(105, 92, 82);
            doc.text(optionNoteLines, marginX + 5, y + 3);
            y += optionNoteLines.length * 3.8;
          }
        });

        if (slot.substitutions?.trim()) {
          const subLines = doc.splitTextToSize(
            cleanPdfText(`Trocas aprovadas: ${slot.substitutions.trim()}`),
            contentWidth - 10
          );
          ensureSpace(subLines.length * 3.8 + 2);
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(7.2);
          doc.setTextColor(34, 120, 82);
          doc.text(subLines, marginX + 5, y + 3);
          y += subLines.length * 3.8 + 1;
        }

        if (slot.notes?.trim()) {
          const commentLines = doc.splitTextToSize(
            cleanPdfText(`Obs: ${slot.notes.trim()}`),
            contentWidth - 10
          );
          ensureSpace(commentLines.length * 3.8 + 2);
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(7.2);
          doc.setTextColor(105, 92, 82);
          doc.text(commentLines, marginX + 5, y + 3);
          y += commentLines.length * 3.8 + 1;
        }
        y += 2;
      });
      y += 2;
    });
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(224, 214, 198);
    doc.line(marginX, pageHeight - 11, pageWidth - marginX, pageHeight - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(105, 92, 82);
    doc.text(
      cleanPdfText(`${store.name || 'Team John'} · Dieta Prescrita de ${student.name} (${versionTag})`),
      marginX,
      pageHeight - 6.5
    );
    doc.text(`Pagina ${p} de ${totalPages}`, pageWidth - marginX, pageHeight - 6.5, { align: 'right' });
  }

  const filename = `dieta_prescrita_${slugifyFilename(student.name)}_${versionTag}_${iso(new Date())}.pdf`;
  return deliverPDF(doc, filename);
};

export interface StrengthPrSummaryItem {
  liftName: string;
  latestWeight: number;
  latestReps: number;
  latestE1rm: number;
  latestDate: string;
  previousWeight: number | null;
  deltaWeightKg: number | null;
  deltaWeightPct: number | null;
  isAllTimePR: boolean;
  hasSurpassedPrevious: boolean;
}

export interface ExportStrengthEvolutionPDFOptions {
  store: TeamStore;
  student: Student;
  chartsContainer?: HTMLElement | null;
  periodLabel?: string;
  currentBw: number;
  unifiedSessions: UnifiedPerformanceSession[];
  weeklyVolumeSummary: StudentVolumeSummary;
  prItems: StrengthPrSummaryItem[];
  aggSeries: Array<{ name: string; values: Array<number | null> }>;
  latestRmByLift: Record<string, number>;
}

export const exportStrengthEvolutionPDF = async ({
  store,
  student,
  chartsContainer,
  periodLabel = 'Mensal',
  currentBw,
  unifiedSessions,
  weeklyVolumeSummary,
  prItems,
  aggSeries,
  latestRmByLift,
}: ExportStrengthEvolutionPDFOptions): Promise<PDFExportResult> => {
  const { default: JsPDF } = await import('jspdf');
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 16;

  let y = 12;
  const ensureSpace = (neededMm: number, onNewPage?: () => void) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = 14;
      onNewPage?.();
    }
  };

  const drawSectionHeading = (title: string, subtitle?: string) => {
    ensureSpace(subtitle ? 14 : 10);
    doc.setFillColor(33, 19, 18);
    doc.roundedRect(marginX, y, contentWidth, subtitle ? 9.5 : 6.8, 1.2, 1.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(217, 172, 60);
    doc.text(cleanPdfText(title), marginX + 3, y + 4.6);
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(224, 214, 198);
      doc.text(cleanPdfText(subtitle), marginX + 3, y + 8.1);
    }
    y += (subtitle ? 9.5 : 6.8) + 1.5;
  };

  // Top Header Banner
  doc.setFillColor(21, 12, 12);
  doc.roundedRect(marginX, y, contentWidth, 24, 2.5, 2.5, 'F');
  doc.setDrawColor(217, 172, 60);
  doc.roundedRect(marginX, y, contentWidth, 24, 2.5, 2.5, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(217, 172, 60);
  doc.text(cleanPdfText(store.name || 'Team John Consultorias').toUpperCase(), marginX + 4, y + 7.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(242, 232, 210);
  doc.text(
    cleanPdfText(`Relatorio de Evolucao de Forca, Graficos e Progresso (${periodLabel})`),
    marginX + 4,
    y + 13.8
  );
  doc.setFontSize(7.8);
  doc.setTextColor(185, 168, 150);
  doc.text(
    cleanPdfText(
      `Atleta: ${student.name} (${student.mod}) | Peso Atual: ${currentBw || 0} kg | Emitido em ${formatDateBR(iso(new Date()))}`
    ),
    marginX + 4,
    y + 19.8
  );
  y += 28;

  // Section 1: Main Lifts (SBD) e1RM & Goals Table
  drawSectionHeading(
    '1. Resumo de Forca Maxima (e1RM) e Metas',
    'Comparativo entre e1RM atual, metas definidas e variacao no periodo selecionado'
  );

  const drawLiftHeader = () => {
    doc.setFillColor(48, 32, 28);
    doc.rect(marginX, y, contentWidth, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(242, 232, 210);
    doc.text('LEVANTAMENTO', marginX + 3, y + 4.4);
    doc.text('e1RM ATUAL', marginX + 58, y + 4.4);
    doc.text('META ALVO', marginX + 92, y + 4.4);
    doc.text('% DA META', marginX + 126, y + 4.4);
    doc.text('VARIACAO', pageWidth - marginX - 3, y + 4.4, { align: 'right' });
    y += 6.5;
  };
  drawLiftHeader();

  let totalCurrentSbd = 0;
  let totalTargetSbd = 0;
  let totalDiffSbd = 0;

  LIFTS.forEach((liftName, idx) => {
    const seriesEntry = aggSeries.find((s) => s.name === liftName);
    const valid = (seriesEntry?.values || []).filter((v): v is number => v !== null);
    const current = valid.length ? valid[valid.length - 1] : latestRmByLift[liftName] || student.rm?.[liftName] || 0;
    const diff = valid.length > 1 ? Math.round((current - valid[0]) * 10) / 10 : 0;
    const target = student.rmTargets?.[liftName] ?? student.rmGoals?.[liftName]?.target ?? 0;
    const pctTarget = target > 0 ? Math.min(999, Math.round((current / target) * 100)) : 0;

    totalCurrentSbd += current;
    totalTargetSbd += target;
    totalDiffSbd += diff;

    ensureSpace(7, drawLiftHeader);
    if (idx % 2 === 1) {
      doc.setFillColor(250, 247, 242);
      doc.rect(marginX, y, contentWidth, 6.8, 'F');
    }
    doc.setDrawColor(230, 222, 210);
    doc.line(marginX, y + 6.8, marginX + contentWidth, y + 6.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(28, 22, 20);
    doc.text(cleanPdfText(liftName), marginX + 3, y + 4.6);
    doc.text(cleanPdfText(current > 0 ? `${current} kg` : '-'), marginX + 58, y + 4.6);
    doc.setFont('helvetica', 'normal');
    doc.text(cleanPdfText(target > 0 ? `${target} kg` : 'Sem meta'), marginX + 92, y + 4.6);
    doc.text(cleanPdfText(target > 0 ? `${pctTarget}%` : '-'), marginX + 126, y + 4.6);

    doc.setFont('helvetica', 'bold');
    if (diff > 0) doc.setTextColor(34, 139, 94);
    else if (diff < 0) doc.setTextColor(192, 38, 28);
    else doc.setTextColor(105, 92, 82);
    doc.text(
      cleanPdfText(`${diff > 0 ? '+' : ''}${diff} kg`),
      pageWidth - marginX - 3,
      y + 4.6,
      { align: 'right' }
    );
    y += 6.8;
  });

  // Total SBD Row
  ensureSpace(8);
  const totalPctSbd = totalTargetSbd > 0 ? Math.min(999, Math.round((totalCurrentSbd / totalTargetSbd) * 100)) : 0;
  doc.setFillColor(237, 228, 210);
  doc.rect(marginX, y, contentWidth, 7, 'F');
  doc.setDrawColor(184, 138, 34);
  doc.line(marginX, y + 7, marginX + contentWidth, y + 7);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(28, 22, 20);
  doc.text('Total SBD', marginX + 3, y + 4.8);
  doc.text(cleanPdfText(`${Math.round(totalCurrentSbd)} kg`), marginX + 58, y + 4.8);
  doc.text(cleanPdfText(totalTargetSbd > 0 ? `${Math.round(totalTargetSbd)} kg` : '-'), marginX + 92, y + 4.8);
  doc.text(cleanPdfText(totalTargetSbd > 0 ? `${totalPctSbd}%` : '-'), marginX + 126, y + 4.8);
  doc.text(
    cleanPdfText(`${totalDiffSbd > 0 ? '+' : ''}${Math.round(totalDiffSbd * 10) / 10} kg`),
    pageWidth - marginX - 3,
    y + 4.8,
    { align: 'right' }
  );
  y += 11;

  // Section 2: Personal Records (PRs) Table
  if (prItems.length > 0) {
    drawSectionHeading(
      '2. Recordes Pessoais (PRs) e Evolucao por Exercicio',
      'Desempenho mais recente comparado ao registro anterior'
    );
    const drawPrHeader = () => {
      doc.setFillColor(48, 32, 28);
      doc.rect(marginX, y, contentWidth, 6.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(242, 232, 210);
      doc.text('EXERCICIO', marginX + 3, y + 4.4);
      doc.text('CARGA ATUAL', marginX + 68, y + 4.4);
      doc.text('ANTERIOR', marginX + 102, y + 4.4);
      doc.text('EVOLUCAO', marginX + 128, y + 4.4);
      doc.text('STATUS', pageWidth - marginX - 3, y + 4.4, { align: 'right' });
      y += 6.5;
    };
    drawPrHeader();

    prItems.slice(0, 18).forEach((item, idx) => {
      ensureSpace(6.8, drawPrHeader);
      if (idx % 2 === 1) {
        doc.setFillColor(250, 247, 242);
        doc.rect(marginX, y, contentWidth, 6.6, 'F');
      }
      doc.setDrawColor(230, 222, 210);
      doc.line(marginX, y + 6.6, marginX + contentWidth, y + 6.6);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(28, 22, 20);
      doc.text(cleanPdfText(item.liftName).slice(0, 34), marginX + 3, y + 4.5);

      doc.setFont('helvetica', 'normal');
      doc.text(cleanPdfText(`${item.latestWeight} kg x ${item.latestReps}`), marginX + 68, y + 4.5);
      doc.text(
        cleanPdfText(item.previousWeight !== null ? `${item.previousWeight} kg` : '-'),
        marginX + 102,
        y + 4.5
      );

      const deltaStr =
        item.deltaWeightKg !== null
          ? `${item.deltaWeightKg > 0 ? '+' : ''}${item.deltaWeightKg} kg${
              item.deltaWeightPct !== null ? ` (${item.deltaWeightPct > 0 ? '+' : ''}${item.deltaWeightPct}%)` : ''
            }`
          : `e1RM ${item.latestE1rm} kg`;
      doc.setFont('helvetica', 'bold');
      if (item.deltaWeightKg !== null && item.deltaWeightKg > 0) doc.setTextColor(34, 139, 94);
      else if (item.deltaWeightKg !== null && item.deltaWeightKg < 0) doc.setTextColor(192, 38, 28);
      else doc.setTextColor(105, 92, 82);
      doc.text(cleanPdfText(deltaStr), marginX + 128, y + 4.5);

      const statusLabel = item.isAllTimePR
        ? 'Personal Record'
        : item.hasSurpassedPrevious
        ? 'Novo Avanco'
        : 'Estavel';
      if (item.hasSurpassedPrevious) doc.setTextColor(184, 138, 34);
      else doc.setTextColor(105, 92, 82);
      doc.text(cleanPdfText(statusLabel), pageWidth - marginX - 3, y + 4.5, { align: 'right' });

      y += 6.6;
    });
    y += 4.5;
  }

  // Section 3: Weekly Volume Table
  if (weeklyVolumeSummary.weeks.length > 0) {
    drawSectionHeading(
      '3. Volume Semanal (Prescrito vs Realizado)',
      `Adesao Geral: ${weeklyVolumeSummary.adherencePct}% | Executado Total: ${weeklyVolumeSummary.totalExecutedTons} t`
    );
    const drawVolHeader = () => {
      doc.setFillColor(48, 32, 28);
      doc.rect(marginX, y, contentWidth, 6.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(242, 232, 210);
      doc.text('SEMANA', marginX + 3, y + 4.4);
      doc.text('FASE', marginX + 44, y + 4.4);
      doc.text('PRESCRITO', marginX + 88, y + 4.4);
      doc.text('REALIZADO', marginX + 122, y + 4.4);
      doc.text('ADESAO', pageWidth - marginX - 3, y + 4.4, { align: 'right' });
      y += 6.5;
    };
    drawVolHeader();

    weeklyVolumeSummary.weeks.slice(-12).forEach((wk, idx) => {
      ensureSpace(6.8, drawVolHeader);
      if (idx % 2 === 1) {
        doc.setFillColor(250, 247, 242);
        doc.rect(marginX, y, contentWidth, 6.5, 'F');
      }
      doc.setDrawColor(230, 222, 210);
      doc.line(marginX, y + 6.5, marginX + contentWidth, y + 6.5);

      const adherence =
        wk.prescribedVolumeKg > 0
          ? Math.round((wk.executedVolumeKg / wk.prescribedVolumeKg) * 100)
          : wk.executedVolumeKg > 0
          ? 100
          : 0;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(28, 22, 20);
      doc.text(cleanPdfText(wk.weekLabel || `Sem ${wk.weekIndex + 1}`), marginX + 3, y + 4.4);
      doc.setFont('helvetica', 'normal');
      doc.text(cleanPdfText(wk.phase || 'Base'), marginX + 44, y + 4.4);
      doc.text(cleanPdfText(`${wk.prescribedTons} t`), marginX + 88, y + 4.4);
      doc.setFont('helvetica', 'bold');
      doc.text(cleanPdfText(`${wk.executedTons} t`), marginX + 122, y + 4.4);

      if (adherence >= 85) doc.setTextColor(34, 139, 94);
      else if (adherence >= 50) doc.setTextColor(184, 138, 34);
      else doc.setTextColor(105, 92, 82);
      doc.text(cleanPdfText(`${adherence}%`), pageWidth - marginX - 3, y + 4.4, { align: 'right' });

      y += 6.5;
    });
    y += 4.5;
  }

  // Section 4: Bodyweight History Table
  const sortedBw = [...(student.bwLogs || [])].sort((a, b) => (a.d < b.d ? -1 : 1));
  if (sortedBw.length > 0) {
    drawSectionHeading(
      '4. Historico de Peso Corporal',
      'Ultimas pesagens registradas pelo atleta e treinador'
    );
    const drawBwHeader = () => {
      doc.setFillColor(48, 32, 28);
      doc.rect(marginX, y, contentWidth, 6.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(242, 232, 210);
      doc.text('DATA', marginX + 3, y + 4.4);
      doc.text('PESO CORPORAL', marginX + 62, y + 4.4);
      doc.text('VARIACAO', pageWidth - marginX - 3, y + 4.4, { align: 'right' });
      y += 6.5;
    };
    drawBwHeader();

    const recentBw = sortedBw.slice(-12).reverse();
    recentBw.forEach((entry, idx) => {
      ensureSpace(6.5, drawBwHeader);
      if (idx % 2 === 1) {
        doc.setFillColor(250, 247, 242);
        doc.rect(marginX, y, contentWidth, 6.4, 'F');
      }
      doc.setDrawColor(230, 222, 210);
      doc.line(marginX, y + 6.4, marginX + contentWidth, y + 6.4);

      const prevEntry = recentBw[idx + 1];
      const deltaBw = prevEntry ? Math.round((entry.bw - prevEntry.bw) * 10) / 10 : null;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(28, 22, 20);
      doc.text(cleanPdfText(formatDateBR(entry.d)), marginX + 3, y + 4.4);
      doc.setFont('helvetica', 'bold');
      doc.text(cleanPdfText(`${entry.bw} kg`), marginX + 62, y + 4.4);

      doc.setFont('helvetica', 'normal');
      if (deltaBw !== null && deltaBw > 0) doc.setTextColor(184, 138, 34);
      else if (deltaBw !== null && deltaBw < 0) doc.setTextColor(34, 139, 94);
      else doc.setTextColor(105, 92, 82);
      doc.text(
        cleanPdfText(deltaBw !== null ? `${deltaBw > 0 ? '+' : ''}${deltaBw} kg` : '-'),
        pageWidth - marginX - 3,
        y + 4.4,
        { align: 'right' }
      );
      y += 6.4;
    });
    y += 4.5;
  }

  // Section 5: Consolidated Strength Sessions Table
  if (unifiedSessions.length > 0) {
    drawSectionHeading(
      '5. Tabela de Registros de Carga (Treinos e Manuais)',
      `Exibindo os ${Math.min(25, unifiedSessions.length)} registros mais recentes`
    );
    const drawLogHeader = () => {
      doc.setFillColor(48, 32, 28);
      doc.rect(marginX, y, contentWidth, 6.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(242, 232, 210);
      doc.text('DATA', marginX + 3, y + 4.4);
      doc.text('EXERCICIO', marginX + 28, y + 4.4);
      doc.text('ORIGEM', marginX + 104, y + 4.4);
      doc.text('CARGA x REPS', marginX + 130, y + 4.4);
      doc.text('e1RM', pageWidth - marginX - 3, y + 4.4, { align: 'right' });
      y += 6.5;
    };
    drawLogHeader();

    unifiedSessions
      .slice(-25)
      .reverse()
      .forEach((sess, idx) => {
        ensureSpace(6.5, drawLogHeader);
        if (idx % 2 === 1) {
          doc.setFillColor(250, 247, 242);
          doc.rect(marginX, y, contentWidth, 6.4, 'F');
        }
        doc.setDrawColor(230, 222, 210);
        doc.line(marginX, y + 6.4, marginX + contentWidth, y + 6.4);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(28, 22, 20);
        doc.text(cleanPdfText(formatDateBR(sess.dateISO)), marginX + 3, y + 4.3);
        doc.setFont('helvetica', 'bold');
        doc.text(cleanPdfText(sess.liftName).slice(0, 38), marginX + 28, y + 4.3);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(105, 92, 82);
        doc.text(sess.source === 'workout' ? 'Treino' : 'Manual', marginX + 104, y + 4.3);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(28, 22, 20);
        const setsStr = sess.sets > 1 ? ` (${sess.sets}s)` : '';
        doc.text(cleanPdfText(`${sess.weight} kg x ${sess.reps}${setsStr}`), marginX + 130, y + 4.3);
        doc.setTextColor(184, 138, 34);
        const est = Math.round(sess.e1rm || e1(sess.weight, sess.reps));
        doc.text(cleanPdfText(`${est} kg`), pageWidth - marginX - 3, y + 4.3, { align: 'right' });

        y += 6.4;
      });
    y += 4.5;
  }

  // Section 6: Embedded High-Res Charts captured via html2canvas
  if (chartsContainer) {
    const rawCards = Array.from(
      chartsContainer.querySelectorAll<HTMLElement>('[data-pdf-chart-card]')
    );
    const chartTargets = rawCards.length > 0 ? rawCards : [chartsContainer];

    if (chartTargets.length > 0) {
      doc.addPage();
      y = 14;
      drawSectionHeading(
        '6. Graficos de Evolucao e Desempenho',
        'Visualizacoes geradas a partir dos treinos prescritos e registros do atleta'
      );

      for (const cardEl of chartTargets) {
        try {
          const canvas = await captureSanitizedElementCanvas({
            element: cardEl,
            backgroundColor: '#080505',
            windowWidth: 1040,
            scale: 2,
          });
          if (canvas.width <= 0 || canvas.height <= 0) continue;

          let drawWidthMm = contentWidth;
          let drawHeightMm = (canvas.height * drawWidthMm) / canvas.width;
          const maxPageCardHeight = bottomLimit - 18;
          if (drawHeightMm > maxPageCardHeight) {
            const ratio = maxPageCardHeight / drawHeightMm;
            drawHeightMm = maxPageCardHeight;
            drawWidthMm = drawWidthMm * ratio;
          }

          if (y + drawHeightMm > bottomLimit) {
            doc.addPage();
            y = 14;
          }

          const xOffset = marginX + (contentWidth - drawWidthMm) / 2;
          const imgData = canvas.toDataURL('image/jpeg', 0.92);
          doc.addImage(imgData, 'JPEG', xOffset, y, drawWidthMm, drawHeightMm);
          y += drawHeightMm + 4;
        } catch (cardErr) {
          console.warn('Chart card skipped during PDF export:', cardErr);
        }
      }
    }
  }

  // Page numbers & footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(224, 214, 198);
    doc.line(marginX, pageHeight - 11, pageWidth - marginX, pageHeight - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(105, 92, 82);
    doc.text(
      cleanPdfText(`${store.name || 'Team John'} · Evolucao de Forca de ${student.name}`),
      marginX,
      pageHeight - 6.5
    );
    doc.text(`Pagina ${p} de ${totalPages}`, pageWidth - marginX, pageHeight - 6.5, {
      align: 'right',
    });
  }

  const filename = `evolucao_forca_${slugifyFilename(student.name)}_${iso(new Date())}.pdf`;
  return deliverPDF(doc, filename);
};

export interface PersonalRecordPdfItem {
  liftName: string;
  latestWeight: number;
  latestReps: number;
  latestE1rm: number;
  latestDate: string;
  bestWeight: number;
  bestReps: number;
  bestDate: string;
  bestE1rm: number;
  bestE1rmDate: string;
  previousWeight: number | null;
  deltaWeightKg: number | null;
  deltaWeightPct: number | null;
  isAllTimePR: boolean;
  hasSurpassedPrevious: boolean;
  sessionsCount: number;
}

export interface ExportPersonalRecordsPDFOptions {
  store: TeamStore;
  student: Student;
  currentBw: number;
  prItems: PersonalRecordPdfItem[];
  latestRmByLift: Record<string, number>;
}

export const exportPersonalRecordsPDF = async ({
  store,
  student,
  currentBw,
  prItems,
  latestRmByLift,
}: ExportPersonalRecordsPDFOptions): Promise<PDFExportResult> => {
  const { default: JsPDF } = await import('jspdf');
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 16;

  let y = 12;
  const ensureSpace = (neededMm: number, onNewPage?: () => void) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = 14;
      onNewPage?.();
    }
  };

  const drawSectionHeading = (title: string, subtitle?: string) => {
    ensureSpace(subtitle ? 15 : 11);
    doc.setFillColor(33, 19, 18);
    doc.roundedRect(marginX, y, contentWidth, subtitle ? 9.5 : 6.8, 1.2, 1.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(217, 172, 60);
    doc.text(cleanPdfText(title), marginX + 3, y + 4.6);
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(224, 214, 198);
      doc.text(cleanPdfText(subtitle), marginX + 3, y + 8.1);
    }
    y += (subtitle ? 9.5 : 6.8) + 1.8;
  };

  // Top Header Banner
  doc.setFillColor(21, 12, 12);
  doc.roundedRect(marginX, y, contentWidth, 24, 2.5, 2.5, 'F');
  doc.setDrawColor(217, 172, 60);
  doc.roundedRect(marginX, y, contentWidth, 24, 2.5, 2.5, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(217, 172, 60);
  doc.text(cleanPdfText(store.name || 'Team John Consultorias').toUpperCase(), marginX + 4, y + 7.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(242, 232, 210);
  doc.text(cleanPdfText('Resumo Oficial de Recordes Pessoais (PRs e 1RMs)'), marginX + 4, y + 13.8);
  doc.setFontSize(7.8);
  doc.setTextColor(185, 168, 150);
  doc.text(
    cleanPdfText(
      `Atleta: ${student.name} (${student.mod}) | Peso Corporal: ${currentBw > 0 ? `${currentBw} kg` : 'Nao informado'} | Emitido em ${formatDateBR(iso(new Date()))}`
    ),
    marginX + 4,
    y + 19.8
  );
  y += 28;

  // Compute SBD & Highlights
  const prByLiftMap = new Map<string, PersonalRecordPdfItem>();
  prItems.forEach((item) => prByLiftMap.set(item.liftName, item));

  const getMainLiftBestRm = (liftName: string): number => {
    const prItem = prByLiftMap.get(liftName);
    return Math.max(
      prItem?.bestE1rm || 0,
      latestRmByLift[liftName] || 0,
      student.rm?.[liftName] || 0
    );
  };

  const sbdTotal = LIFTS.reduce((sum, lift) => sum + getMainLiftBestRm(lift), 0);
  const sbdRatio = currentBw > 0 && sbdTotal > 0 ? (sbdTotal / currentBw).toFixed(2) : null;
  const activePrCount = prItems.filter((i) => i.hasSurpassedPrevious || i.isAllTimePR).length;

  const topWeightPr = prItems.reduce<PersonalRecordPdfItem | null>((best, item) => {
    if (!best || item.bestWeight > best.bestWeight) return item;
    return best;
  }, null);

  // KPI Strip (4 cards)
  const kpiGap = 3;
  const kpiW = (contentWidth - kpiGap * 3) / 4;
  const kpiCards = [
    {
      label: 'TOTAL SBD (1RM)',
      value: sbdTotal > 0 ? `${Math.round(sbdTotal)} kg` : '-',
      sub: sbdRatio ? `${sbdRatio}x Peso Corporal` : 'Agach. + Supino + Terra',
    },
    {
      label: 'EXERCICIOS COM REGISTRO',
      value: String(prItems.length),
      sub: 'No historico unificado',
    },
    {
      label: 'PRs CONQUISTADOS',
      value: String(activePrCount),
      sub: 'Evolucoes recentes',
    },
    {
      label: 'MAIOR CARGA MAXIMA',
      value: topWeightPr ? `${topWeightPr.bestWeight} kg` : '-',
      sub: topWeightPr ? cleanPdfText(topWeightPr.liftName).slice(0, 22) : 'Sem carga registrada',
    },
  ];

  kpiCards.forEach((card, idx) => {
    const x = marginX + idx * (kpiW + kpiGap);
    doc.setFillColor(248, 244, 236);
    doc.roundedRect(x, y, kpiW, 17, 1.5, 1.5, 'F');
    doc.setDrawColor(217, 172, 60);
    doc.roundedRect(x, y, kpiW, 17, 1.5, 1.5, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(120, 98, 76);
    doc.text(cleanPdfText(card.label), x + 2.5, y + 4.8);
    doc.setFontSize(11.5);
    doc.setTextColor(28, 22, 20);
    doc.text(cleanPdfText(card.value), x + 2.5, y + 10.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(105, 92, 82);
    doc.text(cleanPdfText(card.sub), x + 2.5, y + 14.8);
  });
  y += 21;

  // Section 1: Main Lifts & Registered 1RMs
  const extraRmLifts = Array.from(
    new Set([
      ...LIFTS,
      ...Object.keys(student.rm || {}).filter((k) => (student.rm?.[k] || 0) > 0),
      ...Object.keys(latestRmByLift || {}).filter((k) => (latestRmByLift?.[k] || 0) > 0),
    ])
  ).filter((liftName, idx, arr) => arr.indexOf(liftName) === idx);

  drawSectionHeading(
    '1. Recordes de Forca Maxima (1RM) e Metas Principais',
    'Consolidado de 1RM registrado, melhor e1RM obtido e forca relativa ao peso corporal'
  );

  const drawMainRmHeader = () => {
    doc.setFillColor(48, 32, 28);
    doc.rect(marginX, y, contentWidth, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(242, 232, 210);
    doc.text('LEVANTAMENTO', marginX + 3, y + 4.4);
    doc.text('1RM RECORD', marginX + 64, y + 4.4);
    doc.text('FORCA RELATIVA', marginX + 98, y + 4.4);
    doc.text('META ALVO', marginX + 134, y + 4.4);
    doc.text('% DA META', pageWidth - marginX - 3, y + 4.4, { align: 'right' });
    y += 6.5;
  };
  drawMainRmHeader();

  let totalTargetSbd = 0;
  extraRmLifts.slice(0, 12).forEach((liftName, idx) => {
    const isCoreSbd = LIFTS.includes(liftName as (typeof LIFTS)[number]);
    const prItem = prByLiftMap.get(liftName);
    const bestRm = Math.max(
      prItem?.bestE1rm || 0,
      latestRmByLift[liftName] || 0,
      student.rm?.[liftName] || 0
    );
    const target = student.rmTargets?.[liftName] ?? student.rmGoals?.[liftName]?.target ?? 0;
    if (isCoreSbd) totalTargetSbd += target;

    const pctTarget = target > 0 && bestRm > 0 ? Math.min(999, Math.round((bestRm / target) * 100)) : 0;
    const relStr = currentBw > 0 && bestRm > 0 ? `${(bestRm / currentBw).toFixed(2)}x PC` : '-';

    ensureSpace(6.8, drawMainRmHeader);
    if (idx % 2 === 1) {
      doc.setFillColor(250, 247, 242);
      doc.rect(marginX, y, contentWidth, 6.6, 'F');
    }
    doc.setDrawColor(230, 222, 210);
    doc.line(marginX, y + 6.6, marginX + contentWidth, y + 6.6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(28, 22, 20);
    doc.text(cleanPdfText(liftName).slice(0, 32), marginX + 3, y + 4.5);
    doc.setTextColor(184, 138, 34);
    doc.text(cleanPdfText(bestRm > 0 ? `${Math.round(bestRm)} kg` : '-'), marginX + 64, y + 4.5);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(65, 55, 48);
    doc.text(cleanPdfText(relStr), marginX + 98, y + 4.5);
    doc.text(cleanPdfText(target > 0 ? `${target} kg` : 'Sem meta'), marginX + 134, y + 4.5);

    doc.setFont('helvetica', 'bold');
    if (pctTarget >= 100) doc.setTextColor(34, 139, 94);
    else if (pctTarget >= 75) doc.setTextColor(184, 138, 34);
    else doc.setTextColor(105, 92, 82);
    doc.text(
      cleanPdfText(target > 0 ? `${pctTarget}%` : '-'),
      pageWidth - marginX - 3,
      y + 4.5,
      { align: 'right' }
    );
    y += 6.6;
  });

  // Total SBD Row
  ensureSpace(8);
  const totalSbdPct =
    totalTargetSbd > 0 && sbdTotal > 0 ? Math.min(999, Math.round((sbdTotal / totalTargetSbd) * 100)) : 0;
  doc.setFillColor(237, 228, 210);
  doc.rect(marginX, y, contentWidth, 7, 'F');
  doc.setDrawColor(184, 138, 34);
  doc.line(marginX, y + 7, marginX + contentWidth, y + 7);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(28, 22, 20);
  doc.text('Total SBD (Agach. + Supino + Terra)', marginX + 3, y + 4.8);
  doc.text(cleanPdfText(sbdTotal > 0 ? `${Math.round(sbdTotal)} kg` : '-'), marginX + 64, y + 4.8);
  doc.text(cleanPdfText(sbdRatio ? `${sbdRatio}x PC` : '-'), marginX + 98, y + 4.8);
  doc.text(cleanPdfText(totalTargetSbd > 0 ? `${Math.round(totalTargetSbd)} kg` : '-'), marginX + 134, y + 4.8);
  doc.text(
    cleanPdfText(totalTargetSbd > 0 ? `${totalSbdPct}%` : '-'),
    pageWidth - marginX - 3,
    y + 4.8,
    { align: 'right' }
  );
  y += 11;

  // Section 2: All-Time Personal Records per Exercise
  drawSectionHeading(
    '2. Quadro Geral de Recordes por Exercicio (PRs)',
    'Melhor marca historica registrada, e1RM maximo, data do recorde e progressao recente'
  );

  if (prItems.length > 0) {
    const drawPrTableHeader = () => {
      doc.setFillColor(48, 32, 28);
      doc.rect(marginX, y, contentWidth, 6.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(242, 232, 210);
      doc.text('EXERCICIO', marginX + 3, y + 4.4);
      doc.text('RECORDE MAX', marginX + 60, y + 4.4);
      doc.text('MELHOR e1RM', marginX + 93, y + 4.4);
      doc.text('DATA PR', marginX + 118, y + 4.4);
      doc.text('ULTIMA / DELTA', marginX + 140, y + 4.4);
      doc.text('STATUS', pageWidth - marginX - 3, y + 4.4, { align: 'right' });
      y += 6.5;
    };
    drawPrTableHeader();

    prItems.forEach((item, idx) => {
      ensureSpace(6.8, drawPrTableHeader);
      if (idx % 2 === 1) {
        doc.setFillColor(250, 247, 242);
        doc.rect(marginX, y, contentWidth, 6.6, 'F');
      }
      doc.setDrawColor(230, 222, 210);
      doc.line(marginX, y + 6.6, marginX + contentWidth, y + 6.6);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(28, 22, 20);
      doc.text(cleanPdfText(item.liftName).slice(0, 30), marginX + 3, y + 4.5);

      doc.setTextColor(184, 138, 34);
      doc.text(cleanPdfText(`${item.bestWeight} kg x ${item.bestReps}`), marginX + 60, y + 4.5);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(28, 22, 20);
      doc.text(cleanPdfText(`${item.bestE1rm} kg`), marginX + 93, y + 4.5);
      doc.setTextColor(95, 85, 76);
      doc.text(cleanPdfText(formatDateBR(item.bestDate)), marginX + 118, y + 4.5);

      const deltaSuffix =
        item.deltaWeightKg !== null && item.deltaWeightKg !== 0
          ? ` (${item.deltaWeightKg > 0 ? '+' : ''}${item.deltaWeightKg})`
          : '';
      if (item.deltaWeightKg !== null && item.deltaWeightKg > 0) doc.setTextColor(34, 139, 94);
      else if (item.deltaWeightKg !== null && item.deltaWeightKg < 0) doc.setTextColor(192, 38, 28);
      else doc.setTextColor(65, 55, 48);
      doc.text(cleanPdfText(`${item.latestWeight} kg${deltaSuffix}`), marginX + 140, y + 4.5);

      doc.setFont('helvetica', 'bold');
      const statusLabel = item.isAllTimePR
        ? 'PR Atual'
        : item.hasSurpassedPrevious
        ? 'Avanco'
        : item.sessionsCount > 1
        ? 'Historico'
        : '1o Reg.';
      if (item.isAllTimePR) doc.setTextColor(184, 138, 34);
      else if (item.hasSurpassedPrevious) doc.setTextColor(34, 139, 94);
      else doc.setTextColor(105, 92, 82);
      doc.text(cleanPdfText(statusLabel), pageWidth - marginX - 3, y + 4.5, { align: 'right' });

      y += 6.6;
    });
    y += 5;
  } else {
    ensureSpace(12);
    doc.setFillColor(250, 247, 242);
    doc.roundedRect(marginX, y, contentWidth, 10, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(105, 92, 82);
    doc.text(
      cleanPdfText('Nenhum registro de carga executado ou manual encontrado para este aluno ainda.'),
      marginX + 4,
      y + 6.2
    );
    y += 14;
  }

  // Section 3: Recent Surpassed PRs Highlights
  const recentPrHighlights = prItems.filter((item) => item.hasSurpassedPrevious && item.deltaWeightKg !== null);
  if (recentPrHighlights.length > 0) {
    drawSectionHeading(
      '3. Destaques de Progressao Recente',
      'Exercicios onde o atleta superou a marca anterior'
    );

    recentPrHighlights.slice(0, 12).forEach((item, idx) => {
      ensureSpace(6.8);
      if (idx % 2 === 1) {
        doc.setFillColor(250, 247, 242);
        doc.rect(marginX, y, contentWidth, 6.4, 'F');
      }
      doc.setDrawColor(230, 222, 210);
      doc.line(marginX, y + 6.4, marginX + contentWidth, y + 6.4);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(28, 22, 20);
      doc.text(cleanPdfText(item.liftName).slice(0, 34), marginX + 3, y + 4.3);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(80, 70, 62);
      doc.text(
        cleanPdfText(
          `De ${item.previousWeight ?? '-'} kg para ${item.latestWeight} kg x ${item.latestReps} em ${formatDateBR(item.latestDate)}`
        ),
        marginX + 64,
        y + 4.3
      );

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(34, 139, 94);
      const pctTxt =
        item.deltaWeightPct !== null
          ? ` (+${item.deltaWeightPct}%)`
          : '';
      doc.text(
        cleanPdfText(`+${item.deltaWeightKg} kg${pctTxt}`),
        pageWidth - marginX - 3,
        y + 4.3,
        { align: 'right' }
      );
      y += 6.4;
    });
  }

  // Page numbers & footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(224, 214, 198);
    doc.line(marginX, pageHeight - 11, pageWidth - marginX, pageHeight - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(105, 92, 82);
    doc.text(
      cleanPdfText(`${store.name || 'Team John'} · Recordes Pessoais de ${student.name}`),
      marginX,
      pageHeight - 6.5
    );
    doc.text(`Pagina ${p} de ${totalPages}`, pageWidth - marginX, pageHeight - 6.5, {
      align: 'right',
    });
  }

  const filename = `recordes_${slugifyFilename(student.name)}_${iso(new Date())}.pdf`;
  return deliverPDF(doc, filename);
};

