import React, { useState, useEffect, useRef, useMemo } from 'react';
import * as d3 from 'd3';
import { Student, TeamStore, PhaseType } from '../types';
import {
  getExerciseLoad,
  parseExercisePrescription,
  isCardioExercise,
  isMobilityExercise,
  formatBRL,
} from '../utils/calc';
import {
  TrendingUp,
  Dumbbell,
  Target,
  Trophy,
  Users,
  ChevronRight,
  Info,
  Calendar,
  Layers,
  ArrowUpRight,
  ArrowDownRight,
  Sparkles,
} from 'lucide-react';

interface ResumoPerformanceProps {
  store: TeamStore;
  onSelectStudent?: (studentId: string, view: 'per' | 'evol') => void;
}

export interface WeekVolumeData {
  weekIndex: number;
  weekLabel: string;
  phase: string;
  intensityPct: number;
  prescribedVolumeKg: number;
  executedVolumeKg: number;
  prescribedTons: number;
  executedTons: number;
  isPublished: boolean;
  isFinished: boolean;
  exercisesCount: number;
  setsCount: number;
  repsCount: number;
}

export interface StudentVolumeSummary {
  studentId: string;
  studentName: string;
  studentMod: string;
  studentDivision?: string;
  photo: string | null;
  totalPrescribedVolumeKg: number;
  totalExecutedVolumeKg: number;
  totalPrescribedTons: number;
  totalExecutedTons: number;
  adherencePct: number;
  peakWeekIndex: number;
  peakVolumeKg: number;
  weeks: WeekVolumeData[];
}

const PHASE_COLORS: Record<string, string> = {
  Acumulação: '#d9ac3c',
  Intensificação: '#c0261c',
  'Pico/Polimento': '#e11d48',
  Deload: '#22c55e',
  'Regeneração / Recuperação': '#14b8a6',
  Base: '#d9ac3c',
};

const COLOR_PALETTE = [
  '#d9ac3c', // Viking gold
  '#38bdf8', // Sky cyan
  '#f43f5e', // Rose
  '#4ade80', // Emerald
  '#c084fc', // Purple
  '#fb923c', // Amber
  '#2dd4bf', // Teal
  '#e879f9', // Fuchsia
];

export const ResumoPerformance: React.FC<ResumoPerformanceProps> = ({
  store,
  onSelectStudent,
}) => {
  const { students } = store;

  // Filters & display state
  const [selectedStudentId, setSelectedStudentId] = useState<string>('all');
  const [metricUnit, setMetricUnit] = useState<'t' | 'kg'>('t');
  const [lineMode, setLineMode] = useState<'both' | 'prescribed' | 'executed'>('both');
  const [modalityFilter, setModalityFilter] = useState<string>('all');
  const [hoveredStudentId, setHoveredStudentId] = useState<string | null>(null);
  const [showTableDetails, setShowTableDetails] = useState<boolean>(false);

  // Tooltip tracking
  const [tooltip, setTooltip] = useState<{
    visible: boolean;
    x: number;
    y: number;
    studentName: string;
    studentPhoto: string | null;
    weekIndex: number;
    weekLabel: string;
    phase: string;
    intensityPct: number;
    prescribedKg: number;
    executedKg: number;
    prescribedTons: number;
    executedTons: number;
    sets: number;
    reps: number;
    adherence: number;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(700);

  // Compute Volume for all students
  const allStudentsVolume = useMemo<StudentVolumeSummary[]>(() => {
    return students.map((student) => {
      const weeksData: WeekVolumeData[] = student.weeks.map((w, wIdx) => {
        let weekPrescribedKg = 0;
        let weekExecutedKg = 0;
        let weekSets = 0;
        let weekReps = 0;

        (w.ex || []).forEach((x) => {
          const isCardio = isCardioExercise(x.n, store.lib);
          const isMob = isMobilityExercise(x.n, store.lib);
          const parsed = parseExercisePrescription(x.sr, isCardio, isMob);

          if (!parsed.isDuration) {
            const sets = Math.max(1, parsed.setsCount || 1);
            const reps = Math.max(1, parsed.repsOrMinutes || 1);
            const load = getExerciseLoad(student, x);

            // Working sets volume (sets * reps * load)
            const exerciseTonnage = sets * reps * load;
            weekPrescribedKg += exerciseTonnage;
            weekSets += sets;
            weekReps += sets * reps;

            // Warmup sets volume if configured
            if (x.wl && x.wl.length > 0) {
              x.wl.forEach(([wKg, wR]) => {
                weekPrescribedKg += (wKg || 0) * (wR || 0);
              });
            }

            // Back-off sets volume if configured
            if (x.bo && (x.bo.k || 0) > 0) {
              const boLoad = x.bo.k || 0;
              const boReps = Math.max(1, x.bo.n || 5);
              const boTonnage = boReps * boLoad;
              weekPrescribedKg += boTonnage;
              weekSets += 1;
              weekReps += boReps;
            }

            // Executed volume based on student checkmarks (dn: s0, s1, ...)
            const doneKeys = Object.keys(x.dn || {}).filter(
              (k) => k.startsWith('s') && x.dn?.[k]
            );
            const doneCount = doneKeys.length;

            if (doneCount > 0) {
              weekExecutedKg += doneCount * reps * load;
              if (x.bo && x.dn?.['b0']) {
                const boLoad = x.bo.k || 0;
                const boReps = Math.max(1, x.bo.n || 5);
                weekExecutedKg += boReps * boLoad;
              }
            } else if (w.fin || x.fin) {
              weekExecutedKg += exerciseTonnage;
            }
          }
        });

        return {
          weekIndex: wIdx,
          weekLabel: `Sem ${wIdx + 1}`,
          phase: w.ph || 'Base',
          intensityPct: w.p || 0,
          prescribedVolumeKg: Math.round(weekPrescribedKg),
          executedVolumeKg: Math.round(weekExecutedKg),
          prescribedTons: +(weekPrescribedKg / 1000).toFixed(2),
          executedTons: +(weekExecutedKg / 1000).toFixed(2),
          isPublished: Boolean(w.pub),
          isFinished: Boolean(w.fin),
          exercisesCount: (w.ex || []).length,
          setsCount: weekSets,
          repsCount: weekReps,
        };
      });

      const totalPrescribed = weeksData.reduce((acc, w) => acc + w.prescribedVolumeKg, 0);
      const totalExecuted = weeksData.reduce((acc, w) => acc + w.executedVolumeKg, 0);
      const adherencePct =
        totalPrescribed > 0
          ? Math.min(100, Math.round((totalExecuted / totalPrescribed) * 100))
          : 0;

      let peakWeekIdx = 0;
      let peakKg = 0;
      weeksData.forEach((w) => {
        if (w.prescribedVolumeKg > peakKg) {
          peakKg = w.prescribedVolumeKg;
          peakWeekIdx = w.weekIndex;
        }
      });

      return {
        studentId: student.id,
        studentName: student.name,
        studentMod: student.mod,
        studentDivision: student.division,
        photo: student.photo,
        totalPrescribedVolumeKg: totalPrescribed,
        totalExecutedVolumeKg: totalExecuted,
        totalPrescribedTons: +(totalPrescribed / 1000).toFixed(2),
        totalExecutedTons: +(totalExecuted / 1000).toFixed(2),
        adherencePct,
        peakWeekIndex: peakWeekIdx,
        peakVolumeKg: peakKg,
        weeks: weeksData,
      };
    });
  }, [students, store.lib]);

  // Filtered students by modality
  const filteredStudentsVolume = useMemo(() => {
    if (modalityFilter === 'all') return allStudentsVolume;
    return allStudentsVolume.filter((s) => s.studentMod === modalityFilter);
  }, [allStudentsVolume, modalityFilter]);

  // Current active student if single-mode
  const singleStudent = useMemo(() => {
    if (selectedStudentId === 'all') return null;
    return allStudentsVolume.find((s) => s.studentId === selectedStudentId) || null;
  }, [allStudentsVolume, selectedStudentId]);

  // Overall Clan Aggregate Metrics
  const clanAggregate = useMemo(() => {
    const list = filteredStudentsVolume;
    const totalClanPrescribedKg = list.reduce(
      (acc, s) => acc + s.totalPrescribedVolumeKg,
      0
    );
    const totalClanExecutedKg = list.reduce((acc, s) => acc + s.totalExecutedVolumeKg, 0);
    const totalClanPrescribedTons = +(totalClanPrescribedKg / 1000).toFixed(1);
    const totalClanExecutedTons = +(totalClanExecutedKg / 1000).toFixed(1);

    const totalWeeksPrescribed = list.reduce((acc, s) => acc + s.weeks.length, 0);
    const avgWeeklyPerStudentKg =
      totalWeeksPrescribed > 0 ? Math.round(totalClanPrescribedKg / totalWeeksPrescribed) : 0;
    const avgWeeklyPerStudentTons = +(avgWeeklyPerStudentKg / 1000).toFixed(2);

    const overallAdherence =
      totalClanPrescribedKg > 0
        ? Math.min(100, Math.round((totalClanExecutedKg / totalClanPrescribedKg) * 100))
        : 0;

    let maxSingleWeekVolume = 0;
    let maxSingleWeekStudent = '';
    let maxSingleWeekIndex = 0;

    list.forEach((s) => {
      s.weeks.forEach((w) => {
        if (w.prescribedVolumeKg > maxSingleWeekVolume) {
          maxSingleWeekVolume = w.prescribedVolumeKg;
          maxSingleWeekStudent = s.studentName;
          maxSingleWeekIndex = w.weekIndex;
        }
      });
    });

    // Compute average curve per week
    const maxWeeksCount = Math.max(0, ...list.map((s) => s.weeks.length));
    const weeklyAveragePoints: {
      weekIndex: number;
      weekLabel: string;
      avgPrescribedKg: number;
      avgExecutedKg: number;
      avgPrescribedTons: number;
      avgExecutedTons: number;
      athletesCount: number;
    }[] = [];

    for (let i = 0; i < maxWeeksCount; i++) {
      const activeInWeek = list.filter((s) => s.weeks[i]);
      if (activeInWeek.length > 0) {
        const sumPres = activeInWeek.reduce(
          (acc, s) => acc + s.weeks[i].prescribedVolumeKg,
          0
        );
        const sumExec = activeInWeek.reduce((acc, s) => acc + s.weeks[i].executedVolumeKg, 0);
        const avgPres = Math.round(sumPres / activeInWeek.length);
        const avgExec = Math.round(sumExec / activeInWeek.length);
        weeklyAveragePoints.push({
          weekIndex: i,
          weekLabel: `Sem ${i + 1}`,
          avgPrescribedKg: avgPres,
          avgExecutedKg: avgExec,
          avgPrescribedTons: +(avgPres / 1000).toFixed(2),
          avgExecutedTons: +(avgExec / 1000).toFixed(2),
          athletesCount: activeInWeek.length,
        });
      }
    }

    return {
      totalClanPrescribedKg,
      totalClanExecutedKg,
      totalClanPrescribedTons,
      totalClanExecutedTons,
      avgWeeklyPerStudentKg,
      avgWeeklyPerStudentTons,
      overallAdherence,
      maxSingleWeekVolume,
      maxSingleWeekStudent,
      maxSingleWeekIndex,
      weeklyAveragePoints,
      maxWeeksCount,
    };
  }, [filteredStudentsVolume]);

  // Observe container size
  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setContainerWidth(Math.floor(entry.contentRect.width));
        }
      }
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  // -------------------------------------------------------------
  // D3 Chart Rendering
  // -------------------------------------------------------------
  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    const margin = { top: 35, right: 35, bottom: 45, left: 60 };
    const width = Math.max(300, containerWidth - margin.left - margin.right);
    const height = 300 - margin.top - margin.bottom;

    svg.attr('viewBox', `0 0 ${containerWidth} 300`);

    const g = svg
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    // Defs for gradients & filters
    const defs = svg.append('defs');

    // Glow filter
    const filter = defs
      .append('filter')
      .attr('id', 'd3-viking-glow')
      .attr('x', '-20%')
      .attr('y', '-20%')
      .attr('width', '140%')
      .attr('height', '140%');
    filter
      .append('feDropShadow')
      .attr('dx', '0')
      .attr('dy', '0')
      .attr('stdDeviation', '3.5')
      .attr('flood-color', '#d9ac3c')
      .attr('flood-opacity', '0.7');

    // Area fill gradient for single student view
    const areaGrad = defs
      .append('linearGradient')
      .attr('id', 'd3-gold-area-grad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    areaGrad.append('stop').attr('offset', '0%').attr('stop-color', '#d9ac3c').attr('stop-opacity', '0.35');
    areaGrad.append('stop').attr('offset', '100%').attr('stop-color', '#d9ac3c').attr('stop-opacity', '0.02');

    // Executed line green area gradient
    const execGrad = defs
      .append('linearGradient')
      .attr('id', 'd3-green-area-grad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    execGrad.append('stop').attr('offset', '0%').attr('stop-color', '#10b981').attr('stop-opacity', '0.25');
    execGrad.append('stop').attr('offset', '100%').attr('stop-color', '#10b981').attr('stop-opacity', '0.02');

    // Determine week domain
    const maxWeeks = singleStudent
      ? Math.max(singleStudent.weeks.length, 1)
      : Math.max(clanAggregate.maxWeeksCount, 1);

    if (maxWeeks === 0 || (singleStudent && singleStudent.weeks.length === 0)) {
      // Empty state inside SVG
      g.append('text')
        .attr('x', width / 2)
        .attr('y', height / 2)
        .attr('text-anchor', 'middle')
        .attr('fill', '#ab9a86')
        .attr('font-size', '13')
        .attr('font-family', 'sans-serif')
        .text('Nenhuma semana prescrita para calcular o volume de carga.');
      return;
    }

    const weekDomain = Array.from({ length: maxWeeks }, (_, i) => i);
    const xScale = d3.scalePoint<number>().domain(weekDomain).range([0, width]).padding(0.35);

    // Calculate Y domain max
    let maxYValue = 10;
    if (singleStudent) {
      singleStudent.weeks.forEach((w) => {
        const valP = metricUnit === 't' ? w.prescribedTons : w.prescribedVolumeKg;
        const valE = metricUnit === 't' ? w.executedTons : w.executedVolumeKg;
        maxYValue = Math.max(maxYValue, valP, valE);
      });
    } else {
      filteredStudentsVolume.forEach((s) => {
        s.weeks.forEach((w) => {
          const valP = metricUnit === 't' ? w.prescribedTons : w.prescribedVolumeKg;
          maxYValue = Math.max(maxYValue, valP);
        });
      });
      clanAggregate.weeklyAveragePoints.forEach((p) => {
        const val = metricUnit === 't' ? p.avgPrescribedTons : p.avgPrescribedKg;
        maxYValue = Math.max(maxYValue, val);
      });
    }

    const yScale = d3
      .scaleLinear()
      .domain([0, maxYValue * 1.18 || 10])
      .range([height, 0])
      .nice();

    // 1. Horizontal Gridlines
    const yAxisGrid = d3
      .axisLeft(yScale)
      .tickSize(-width)
      .tickFormat(() => '')
      .ticks(5);

    g.append('g')
      .attr('class', 'y-grid')
      .call(yAxisGrid)
      .selectAll('line')
      .attr('stroke', '#3b1b18')
      .attr('stroke-dasharray', '3 3')
      .attr('opacity', 0.65);
    g.select('.y-grid .domain').remove();

    // 2. X-Axis
    const xAxis = d3
      .axisBottom(xScale)
      .tickFormat((d) => `Sem ${Number(d) + 1}`);

    const xAxisGroup = g
      .append('g')
      .attr('transform', `translate(0,${height})`)
      .call(xAxis);

    xAxisGroup.select('.domain').attr('stroke', '#3b1b18');
    xAxisGroup
      .selectAll('text')
      .attr('fill', '#ab9a86')
      .attr('font-size', '11px')
      .attr('font-weight', '600')
      .attr('dy', '1.1em');
    xAxisGroup.selectAll('.tick line').attr('stroke', '#3b1b18');

    // 3. Y-Axis
    const yAxis = d3.axisLeft(yScale).ticks(5).tickFormat((d) => {
      const num = Number(d);
      if (metricUnit === 't') {
        return `${num.toFixed(num >= 10 ? 0 : 1)} t`;
      }
      return num >= 1000 ? `${Math.round(num / 1000)}k` : `${num}`;
    });

    const yAxisGroup = g.append('g').call(yAxis);
    yAxisGroup.select('.domain').attr('stroke', '#3b1b18');
    yAxisGroup
      .selectAll('text')
      .attr('fill', '#ab9a86')
      .attr('font-size', '10.5px')
      .attr('font-weight', '500');
    yAxisGroup.selectAll('.tick line').attr('stroke', '#3b1b18');

    // Y Axis unit title
    g.append('text')
      .attr('x', -margin.left + 8)
      .attr('y', -12)
      .attr('fill', '#ab9a86')
      .attr('font-size', '10px')
      .attr('font-weight', '600')
      .text(metricUnit === 't' ? 'Tonnage (Toneladas)' : 'Carga Total (kg)');

    // -------------------------------------------------------------
    // MODE A: SINGLE STUDENT DETAIL VIEW
    // -------------------------------------------------------------
    if (singleStudent) {
      const studentData = singleStudent.weeks;

      // Area generator for prescribed
      if (lineMode === 'both' || lineMode === 'prescribed') {
        const areaGen = d3
          .area<WeekVolumeData>()
          .x((d) => xScale(d.weekIndex) || 0)
          .y0(height)
          .y1((d) => yScale(metricUnit === 't' ? d.prescribedTons : d.prescribedVolumeKg))
          .curve(d3.curveMonotoneX);

        g.append('path')
          .datum(studentData)
          .attr('fill', 'url(#d3-gold-area-grad)')
          .attr('d', areaGen);
      }

      // Prescribed Line
      if (lineMode === 'both' || lineMode === 'prescribed') {
        const linePrescribed = d3
          .line<WeekVolumeData>()
          .x((d) => xScale(d.weekIndex) || 0)
          .y((d) => yScale(metricUnit === 't' ? d.prescribedTons : d.prescribedVolumeKg))
          .curve(d3.curveMonotoneX);

        const path = g
          .append('path')
          .datum(studentData)
          .attr('fill', 'none')
          .attr('stroke', '#d9ac3c')
          .attr('stroke-width', 3)
          .attr('filter', 'url(#d3-viking-glow)')
          .attr('d', linePrescribed);

        // Smooth entry transition
        const totalLength = (path.node() as SVGPathElement)?.getTotalLength() || 1000;
        path
          .attr('stroke-dasharray', `${totalLength} ${totalLength}`)
          .attr('stroke-dashoffset', totalLength)
          .transition()
          .duration(700)
          .ease(d3.easeCubicOut)
          .attr('stroke-dashoffset', 0);
      }

      // Executed Line
      if (lineMode === 'both' || lineMode === 'executed') {
        const lineExecuted = d3
          .line<WeekVolumeData>()
          .x((d) => xScale(d.weekIndex) || 0)
          .y((d) => yScale(metricUnit === 't' ? d.executedTons : d.executedVolumeKg))
          .curve(d3.curveMonotoneX);

        const pathExec = g
          .append('path')
          .datum(studentData)
          .attr('fill', 'none')
          .attr('stroke', '#10b981')
          .attr('stroke-width', lineMode === 'both' ? 2.5 : 3)
          .attr('stroke-dasharray', lineMode === 'both' ? '4 3' : null)
          .attr('d', lineExecuted);

        const totalLength = (pathExec.node() as SVGPathElement)?.getTotalLength() || 1000;
        pathExec
          .attr('stroke-dasharray', `${totalLength} ${totalLength}`)
          .attr('stroke-dashoffset', totalLength)
          .transition()
          .duration(850)
          .ease(d3.easeCubicOut)
          .attr('stroke-dashoffset', 0);
      }

      // Data Points (Circles)
      studentData.forEach((w) => {
        const cx = xScale(w.weekIndex) || 0;
        const cyPres = yScale(metricUnit === 't' ? w.prescribedTons : w.prescribedVolumeKg);
        const cyExec = yScale(metricUnit === 't' ? w.executedTons : w.executedVolumeKg);

        const phaseColor = PHASE_COLORS[w.phase] || '#d9ac3c';

        // Phase badge text on peak
        g.append('text')
          .attr('x', cx)
          .attr('y', cyPres - 14)
          .attr('text-anchor', 'middle')
          .attr('fill', phaseColor)
          .attr('font-size', '9.5px')
          .attr('font-weight', '700')
          .text(w.phase);

        // Intensity pill
        g.append('text')
          .attr('x', cx)
          .attr('y', cyPres - 4)
          .attr('text-anchor', 'middle')
          .attr('fill', '#f2e8d2')
          .attr('font-size', '9px')
          .attr('font-weight', '600')
          .text(
            metricUnit === 't'
              ? `${w.prescribedTons.toFixed(1)}t`
              : `${Math.round(w.prescribedVolumeKg).toLocaleString('pt-BR')}kg`
          );

        // Prescribed Dot
        if (lineMode === 'both' || lineMode === 'prescribed') {
          const circle = g
            .append('circle')
            .attr('cx', cx)
            .attr('cy', cyPres)
            .attr('r', 5)
            .attr('fill', '#211312')
            .attr('stroke', '#d9ac3c')
            .attr('stroke-width', 2.5)
            .attr('cursor', 'pointer');

          circle
            .on('mouseenter', (event) => {
              circle.transition().duration(150).attr('r', 7.5).attr('fill', '#d9ac3c');
              const [mX, mY] = d3.pointer(event, containerRef.current);
              setTooltip({
                visible: true,
                x: mX,
                y: mY,
                studentName: singleStudent.studentName,
                studentPhoto: singleStudent.photo,
                weekIndex: w.weekIndex,
                weekLabel: w.weekLabel,
                phase: w.phase,
                intensityPct: w.intensityPct,
                prescribedKg: w.prescribedVolumeKg,
                executedKg: w.executedVolumeKg,
                prescribedTons: w.prescribedTons,
                executedTons: w.executedTons,
                sets: w.setsCount,
                reps: w.repsCount,
                adherence:
                  w.prescribedVolumeKg > 0
                    ? Math.min(
                        100,
                        Math.round((w.executedVolumeKg / w.prescribedVolumeKg) * 100)
                      )
                    : 0,
              });
            })
            .on('mouseleave', () => {
              circle.transition().duration(150).attr('r', 5).attr('fill', '#211312');
              setTooltip(null);
            });
        }

        // Executed Dot
        if (lineMode === 'both' || lineMode === 'executed') {
          const circleExec = g
            .append('circle')
            .attr('cx', cx)
            .attr('cy', cyExec)
            .attr('r', 4)
            .attr('fill', '#10b981')
            .attr('stroke', '#064e3b')
            .attr('stroke-width', 1.5)
            .attr('cursor', 'pointer');

          circleExec
            .on('mouseenter', (event) => {
              circleExec.transition().duration(150).attr('r', 6.5);
              const [mX, mY] = d3.pointer(event, containerRef.current);
              setTooltip({
                visible: true,
                x: mX,
                y: mY,
                studentName: singleStudent.studentName,
                studentPhoto: singleStudent.photo,
                weekIndex: w.weekIndex,
                weekLabel: w.weekLabel,
                phase: w.phase,
                intensityPct: w.intensityPct,
                prescribedKg: w.prescribedVolumeKg,
                executedKg: w.executedVolumeKg,
                prescribedTons: w.prescribedTons,
                executedTons: w.executedTons,
                sets: w.setsCount,
                reps: w.repsCount,
                adherence:
                  w.prescribedVolumeKg > 0
                    ? Math.min(
                        100,
                        Math.round((w.executedVolumeKg / w.prescribedVolumeKg) * 100)
                      )
                    : 0,
              });
            })
            .on('mouseleave', () => {
              circleExec.transition().duration(150).attr('r', 4);
              setTooltip(null);
            });
        }
      });
    } else {
      // -------------------------------------------------------------
      // MODE B: COMPARATIVE MULTI-STUDENT VIEW
      // -------------------------------------------------------------

      // 1. Draw Clan Average Benchmark Line (Dashed)
      if (clanAggregate.weeklyAveragePoints.length > 0) {
        const lineAvg = d3
          .line<{
            weekIndex: number;
            avgPrescribedKg: number;
            avgPrescribedTons: number;
          }>()
          .x((d) => xScale(d.weekIndex) || 0)
          .y((d) =>
            yScale(metricUnit === 't' ? d.avgPrescribedTons : d.avgPrescribedKg)
          )
          .curve(d3.curveMonotoneX);

        g.append('path')
          .datum(clanAggregate.weeklyAveragePoints)
          .attr('fill', 'none')
          .attr('stroke', '#e2e8f0')
          .attr('stroke-width', 2)
          .attr('stroke-dasharray', '5 4')
          .attr('opacity', 0.5)
          .attr('d', lineAvg);
      }

      // 2. Draw lines for each student
      filteredStudentsVolume.forEach((st, sIdx) => {
        if (st.weeks.length === 0) return;

        const color = COLOR_PALETTE[sIdx % COLOR_PALETTE.length];
        const isHovered = hoveredStudentId === st.studentId;
        const isDimmed = hoveredStudentId !== null && !isHovered;

        const lineGen = d3
          .line<WeekVolumeData>()
          .x((d) => xScale(d.weekIndex) || 0)
          .y((d) => yScale(metricUnit === 't' ? d.prescribedTons : d.prescribedVolumeKg))
          .curve(d3.curveMonotoneX);

        const path = g
          .append('path')
          .datum(st.weeks)
          .attr('fill', 'none')
          .attr('stroke', color)
          .attr('stroke-width', isHovered ? 3.5 : 2.2)
          .attr('opacity', isDimmed ? 0.18 : 1)
          .attr('d', lineGen)
          .attr('cursor', 'pointer');

        if (isHovered) {
          path.attr('filter', 'url(#d3-viking-glow)');
        }

        // Draw points for each student
        st.weeks.forEach((w) => {
          const cx = xScale(w.weekIndex) || 0;
          const cy = yScale(metricUnit === 't' ? w.prescribedTons : w.prescribedVolumeKg);

          const circle = g
            .append('circle')
            .attr('cx', cx)
            .attr('cy', cy)
            .attr('r', isHovered ? 5.5 : 3.5)
            .attr('fill', isHovered ? color : '#211312')
            .attr('stroke', color)
            .attr('stroke-width', 2)
            .attr('opacity', isDimmed ? 0.18 : 1)
            .attr('cursor', 'pointer');

          circle
            .on('mouseenter', (event) => {
              setHoveredStudentId(st.studentId);
              circle.transition().duration(100).attr('r', 7);
              const [mX, mY] = d3.pointer(event, containerRef.current);
              setTooltip({
                visible: true,
                x: mX,
                y: mY,
                studentName: st.studentName,
                studentPhoto: st.photo,
                weekIndex: w.weekIndex,
                weekLabel: w.weekLabel,
                phase: w.phase,
                intensityPct: w.intensityPct,
                prescribedKg: w.prescribedVolumeKg,
                executedKg: w.executedVolumeKg,
                prescribedTons: w.prescribedTons,
                executedTons: w.executedTons,
                sets: w.setsCount,
                reps: w.repsCount,
                adherence:
                  w.prescribedVolumeKg > 0
                    ? Math.min(
                        100,
                        Math.round((w.executedVolumeKg / w.prescribedVolumeKg) * 100)
                      )
                    : 0,
              });
            })
            .on('mouseleave', () => {
              setHoveredStudentId(null);
              circle.transition().duration(100).attr('r', 3.5);
              setTooltip(null);
            })
            .on('click', () => {
              setSelectedStudentId(st.studentId);
            });
        });
      });
    }
  }, [
    filteredStudentsVolume,
    singleStudent,
    clanAggregate,
    metricUnit,
    lineMode,
    containerWidth,
    hoveredStudentId,
  ]);

  return (
    <div className="card-viking p-5 space-y-5 border-[#d9ac3c]">
      {/* Header with Title and Primary Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-[#3b1b18]">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c]">
              <TrendingUp className="w-5 h-5" />
            </span>
            <div>
              <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
                <span>Resumo de Performance</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#2a2008] border border-[#d9ac3c]/50 text-[#d9ac3c] font-sans font-bold uppercase tracking-wider">
                  D3.js Tonnage
                </span>
              </h3>
              <p className="text-xs text-[#ab9a86]">
                Evolução semanal do volume de carga total (sets × reps × kg) dos atletas
              </p>
            </div>
          </div>
        </div>

        {/* Filters & Control Toggles */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Student Selector */}
          <select
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-xs font-semibold focus:border-[#d9ac3c] outline-none"
          >
            <option value="all">Visão Comparativa do Clã (Todos)</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.mod})
              </option>
            ))}
          </select>

          {/* Metric Unit Toggle */}
          <div className="flex items-center rounded-xl bg-[#211312] border border-[#3b1b18] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMetricUnit('t')}
              className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                metricUnit === 't'
                  ? 'bg-[#d9ac3c] text-black shadow'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
              title="Exibir volume em Toneladas (t)"
            >
              Toneladas (t)
            </button>
            <button
              type="button"
              onClick={() => setMetricUnit('kg')}
              className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                metricUnit === 'kg'
                  ? 'bg-[#d9ac3c] text-black shadow'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
              title="Exibir volume em Quilogramas (kg)"
            >
              Kg (kg)
            </button>
          </div>

          {/* Line Mode Toggle (Prescribed / Executed / Both) */}
          {singleStudent && (
            <div className="flex items-center rounded-xl bg-[#211312] border border-[#3b1b18] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setLineMode('both')}
                className={`px-2 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                  lineMode === 'both'
                    ? 'bg-[#d9ac3c] text-black'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                Ambos
              </button>
              <button
                type="button"
                onClick={() => setLineMode('prescribed')}
                className={`px-2 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                  lineMode === 'prescribed'
                    ? 'bg-[#d9ac3c] text-black'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                Prescrito
              </button>
              <button
                type="button"
                onClick={() => setLineMode('executed')}
                className={`px-2 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                  lineMode === 'executed'
                    ? 'bg-[#10b981] text-black'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                Realizado
              </button>
            </div>
          )}

          {/* Reset to Clan View */}
          {selectedStudentId !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedStudentId('all')}
              className="px-2.5 py-1.5 rounded-xl bg-[#1c1212] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] text-xs font-semibold cursor-pointer"
            >
              Voltar ao Clã
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {/* Total Volume */}
        <div className="card-viking p-3.5 bg-[#180e0e]/80">
          <div className="flex items-center justify-between text-[#ab9a86] text-xs mb-1">
            <span>{singleStudent ? 'Volume Total do Ciclo' : 'Volume Total do Clã'}</span>
            <Dumbbell className="w-4 h-4 text-[#d9ac3c]" />
          </div>
          <b className="font-cinzel text-xl sm:text-2xl font-bold text-[#d9ac3c] block tabular-nums">
            {singleStudent
              ? metricUnit === 't'
                ? `${singleStudent.totalPrescribedTons.toLocaleString('pt-BR')} t`
                : `${singleStudent.totalPrescribedVolumeKg.toLocaleString('pt-BR')} kg`
              : metricUnit === 't'
              ? `${clanAggregate.totalClanPrescribedTons.toLocaleString('pt-BR')} t`
              : `${clanAggregate.totalClanPrescribedKg.toLocaleString('pt-BR')} kg`}
          </b>
          <span className="text-[10px] text-[#ab9a86]">
            {singleStudent
              ? `${singleStudent.weeks.length} semanas prescritas`
              : `${students.length} atletas monitorados`}
          </span>
        </div>

        {/* Weekly Average */}
        <div className="card-viking p-3.5 bg-[#180e0e]/80">
          <div className="flex items-center justify-between text-[#ab9a86] text-xs mb-1">
            <span>Média Semanal</span>
            <TrendingUp className="w-4 h-4 text-[#38bdf8]" />
          </div>
          <b className="font-cinzel text-xl sm:text-2xl font-bold text-[#f2e8d2] block tabular-nums">
            {singleStudent
              ? singleStudent.weeks.length > 0
                ? metricUnit === 't'
                  ? `${(
                      singleStudent.totalPrescribedTons / singleStudent.weeks.length
                    ).toFixed(1)} t/sem`
                  : `${Math.round(
                      singleStudent.totalPrescribedVolumeKg / singleStudent.weeks.length
                    ).toLocaleString('pt-BR')} kg/sem`
                : '0'
              : metricUnit === 't'
              ? `${clanAggregate.avgWeeklyPerStudentTons.toLocaleString('pt-BR')} t/sem`
              : `${clanAggregate.avgWeeklyPerStudentKg.toLocaleString('pt-BR')} kg/sem`}
          </b>
          <span className="text-[10px] text-[#ab9a86]">Tonnage médio / semana</span>
        </div>

        {/* Peak Volume Week (PR) */}
        <div className="card-viking p-3.5 bg-[#180e0e]/80">
          <div className="flex items-center justify-between text-[#ab9a86] text-xs mb-1">
            <span>Pico Máximo de Volume</span>
            <Trophy className="w-4 h-4 text-[#eab308]" />
          </div>
          <b className="font-cinzel text-xl sm:text-2xl font-bold text-[#eab308] block tabular-nums">
            {singleStudent
              ? metricUnit === 't'
                ? `${(singleStudent.peakVolumeKg / 1000).toFixed(1)} t`
                : `${singleStudent.peakVolumeKg.toLocaleString('pt-BR')} kg`
              : metricUnit === 't'
              ? `${(clanAggregate.maxSingleWeekVolume / 1000).toFixed(1)} t`
              : `${clanAggregate.maxSingleWeekVolume.toLocaleString('pt-BR')} kg`}
          </b>
          <span className="text-[10px] text-[#ab9a86] truncate block">
            {singleStudent
              ? `Semana ${singleStudent.peakWeekIndex + 1} (${
                  singleStudent.weeks[singleStudent.peakWeekIndex]?.phase || 'Pico'
                })`
              : clanAggregate.maxSingleWeekStudent
              ? `${clanAggregate.maxSingleWeekStudent} · Sem ${
                  clanAggregate.maxSingleWeekIndex + 1
                }`
              : 'Sem dados'}
          </span>
        </div>

        {/* Adherence Rate */}
        <div className="card-viking p-3.5 bg-[#180e0e]/80">
          <div className="flex items-center justify-between text-[#ab9a86] text-xs mb-1">
            <span>Adesão ao Volume</span>
            <Target className="w-4 h-4 text-[#10b981]" />
          </div>
          <b className="font-cinzel text-xl sm:text-2xl font-bold text-[#10b981] block tabular-nums">
            {singleStudent
              ? `${singleStudent.adherencePct}%`
              : `${clanAggregate.overallAdherence}%`}
          </b>
          <span className="text-[10px] text-[#ab9a86]">
            {singleStudent
              ? `${singleStudent.totalExecutedTons.toLocaleString('pt-BR')} t executadas`
              : `${clanAggregate.totalClanExecutedTons.toLocaleString('pt-BR')} t executadas`}
          </span>
        </div>
      </div>

      {/* D3.js Chart Area */}
      <div className="relative w-full" ref={containerRef}>
        <div className="overflow-x-auto no-scrollbar py-2">
          <svg
            ref={svgRef}
            className="w-full h-auto min-w-[560px] select-none"
            style={{ minHeight: '300px' }}
          />
        </div>

        {/* Interactive Floating Tooltip */}
        {tooltip && tooltip.visible && (
          <div
            className="absolute z-30 pointer-events-none p-3 rounded-xl bg-[#1c1010]/95 border border-[#d9ac3c] shadow-2xl backdrop-blur-md text-xs space-y-1.5 min-w-[210px] transition-all duration-75"
            style={{
              left: Math.min(Math.max(10, tooltip.x + 15), containerWidth - 230),
              top: Math.max(10, tooltip.y - 45),
            }}
          >
            <div className="flex items-center gap-2 pb-1.5 border-b border-[#3b1b18]">
              {tooltip.studentPhoto ? (
                <img
                  src={tooltip.studentPhoto}
                  alt={tooltip.studentName}
                  className="w-6 h-6 rounded-full object-cover border border-[#d9ac3c]"
                />
              ) : (
                <div className="w-6 h-6 rounded-full bg-[#2a2008] border border-[#d9ac3c] flex items-center justify-center font-bold text-[10px] text-[#d9ac3c]">
                  {tooltip.studentName[0]}
                </div>
              )}
              <div className="truncate">
                <strong className="text-[#f2e8d2] block truncate">
                  {tooltip.studentName}
                </strong>
                <span className="text-[10px] text-[#ab9a86]">
                  Semana {tooltip.weekIndex + 1} · {tooltip.phase}
                </span>
              </div>
            </div>

            <div className="space-y-1 text-xs tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-[#ab9a86]">Volume Prescrito:</span>
                <b className="text-[#d9ac3c]">
                  {tooltip.prescribedKg.toLocaleString('pt-BR')} kg ({tooltip.prescribedTons} t)
                </b>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#ab9a86]">Volume Realizado:</span>
                <b className="text-[#10b981]">
                  {tooltip.executedKg.toLocaleString('pt-BR')} kg ({tooltip.executedTons} t)
                </b>
              </div>
              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-[#3b1b18]/60">
                <span className="text-[#ab9a86]">Adesão Semanal:</span>
                <span
                  className={`font-bold ${
                    tooltip.adherence >= 85
                      ? 'text-[#10b981]'
                      : tooltip.adherence >= 50
                      ? 'text-[#f59e0b]'
                      : 'text-[#ef4444]'
                  }`}
                >
                  {tooltip.adherence}%
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-[#ab9a86]">
                <span>Séries × Reps:</span>
                <span>
                  {tooltip.sets} séries · {tooltip.reps} reps
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Chart Legend & Student Badges */}
      <div className="pt-3 border-t border-[#3b1b18] flex flex-wrap items-center justify-between gap-3 text-xs">
        {selectedStudentId === 'all' ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[#ab9a86] font-semibold">Atletas:</span>
            {filteredStudentsVolume.map((st, idx) => {
              const color = COLOR_PALETTE[idx % COLOR_PALETTE.length];
              const isHovered = hoveredStudentId === st.studentId;
              return (
                <button
                  key={st.studentId}
                  type="button"
                  onClick={() => setSelectedStudentId(st.studentId)}
                  onMouseEnter={() => setHoveredStudentId(st.studentId)}
                  onMouseLeave={() => setHoveredStudentId(null)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-all cursor-pointer ${
                    isHovered
                      ? 'bg-[#2a2008] border-[#d9ac3c] text-[#f2e8d2] shadow'
                      : 'bg-[#1b1110] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full flex-none"
                    style={{ backgroundColor: color }}
                  />
                  <span>{st.studentName}</span>
                </button>
              );
            })}
            <div className="flex items-center gap-1.5 text-[#e2e8f0]/80">
              <span className="w-4 h-0.5 border-t border-dashed border-[#e2e8f0]" />
              <span>Média do Clã</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-[#d9ac3c]" />
              <span className="text-[#f2e8d2] font-semibold">
                Volume Prescrito ({singleStudent?.studentName})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-[#10b981]" />
              <span className="text-[#10b981] font-semibold">Volume Realizado</span>
            </div>
            {Object.entries(PHASE_COLORS)
              .slice(0, 4)
              .map(([ph, col]) => (
                <div key={ph} className="flex items-center gap-1 text-[11px] text-[#ab9a86]">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: col }}
                  />
                  <span>{ph}</span>
                </div>
              ))}
          </div>
        )}

        {/* Action button */}
        <div className="flex items-center gap-2 ml-auto">
          <button
            type="button"
            onClick={() => setShowTableDetails(!showTableDetails)}
            className="px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-[#d9ac3c]" />
            <span>{showTableDetails ? 'Ocultar Detalhes' : 'Ver Decomposição Semanal'}</span>
          </button>

          {singleStudent && onSelectStudent && (
            <button
              type="button"
              onClick={() => onSelectStudent(singleStudent.studentId, 'per')}
              className="px-3 py-1.5 rounded-lg bg-[#d9ac3c] text-black font-bold text-xs hover:brightness-110 transition-all flex items-center gap-1 cursor-pointer shadow"
            >
              <span>Abrir Periodização</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Expandable Weekly Breakdown Table */}
      {showTableDetails && (
        <div className="pt-3 border-t border-[#3b1b18] space-y-3 animate-fade-in">
          <h4 className="font-cinzel text-xs font-bold text-[#d9ac3c] uppercase tracking-wider">
            {singleStudent
              ? `Tabela de Volume Semanal de ${singleStudent.studentName}`
              : 'Médias e Trajetória de Volume por Semana do Clã'}
          </h4>

          <div className="overflow-x-auto rounded-xl border border-[#3b1b18]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#211312] text-[#ab9a86] font-semibold uppercase text-[10px] tracking-wider border-b border-[#3b1b18]">
                <tr>
                  <th className="p-3">Semana</th>
                  <th className="p-3">Fase / %1RM</th>
                  <th className="p-3 text-right">Volume Prescrito</th>
                  <th className="p-3 text-right">Volume Realizado</th>
                  <th className="p-3 text-right">Adesão</th>
                  <th className="p-3 text-right">Variação WoW</th>
                  <th className="p-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#3b1b18] tabular-nums">
                {singleStudent
                  ? singleStudent.weeks.map((w, i) => {
                      const prevW = i > 0 ? singleStudent.weeks[i - 1] : null;
                      const wowDiff =
                        prevW && prevW.prescribedVolumeKg > 0
                          ? Math.round(
                              ((w.prescribedVolumeKg - prevW.prescribedVolumeKg) /
                                prevW.prescribedVolumeKg) *
                                100
                            )
                          : null;
                      const adherence =
                        w.prescribedVolumeKg > 0
                          ? Math.min(
                              100,
                              Math.round(
                                (w.executedVolumeKg / w.prescribedVolumeKg) * 100
                              )
                            )
                          : 0;

                      return (
                        <tr
                          key={w.weekIndex}
                          className="hover:bg-[#211312]/60 transition-colors"
                        >
                          <td className="p-3 font-semibold text-[#f2e8d2]">
                            Semana {w.weekIndex + 1}
                          </td>
                          <td className="p-3">
                            <span
                              className="px-2 py-0.5 rounded-full text-[10px] font-semibold border"
                              style={{
                                color: PHASE_COLORS[w.phase] || '#d9ac3c',
                                borderColor:
                                  (PHASE_COLORS[w.phase] || '#d9ac3c') + '44',
                                backgroundColor:
                                  (PHASE_COLORS[w.phase] || '#d9ac3c') + '15',
                              }}
                            >
                              {w.phase} · {w.intensityPct}%
                            </span>
                          </td>
                          <td className="p-3 text-right font-bold text-[#d9ac3c]">
                            {w.prescribedVolumeKg.toLocaleString('pt-BR')} kg{' '}
                            <span className="text-[10px] text-[#ab9a86]">
                              ({w.prescribedTons} t)
                            </span>
                          </td>
                          <td className="p-3 text-right font-bold text-[#10b981]">
                            {w.executedVolumeKg.toLocaleString('pt-BR')} kg{' '}
                            <span className="text-[10px] text-[#ab9a86]">
                              ({w.executedTons} t)
                            </span>
                          </td>
                          <td className="p-3 text-right">
                            <span
                              className={`font-semibold ${
                                adherence >= 85
                                  ? 'text-[#10b981]'
                                  : adherence >= 50
                                  ? 'text-[#f59e0b]'
                                  : 'text-[#ab9a86]'
                              }`}
                            >
                              {adherence}%
                            </span>
                          </td>
                          <td className="p-3 text-right">
                            {wowDiff === null ? (
                              <span className="text-[#ab9a86]">—</span>
                            ) : wowDiff > 0 ? (
                              <span className="text-[#10b981] font-semibold flex items-center justify-end gap-0.5">
                                <ArrowUpRight className="w-3 h-3" />+{wowDiff}%
                              </span>
                            ) : wowDiff < 0 ? (
                              <span className="text-[#f43f5e] font-semibold flex items-center justify-end gap-0.5">
                                <ArrowDownRight className="w-3 h-3" />
                                {wowDiff}%
                              </span>
                            ) : (
                              <span className="text-[#ab9a86]">0%</span>
                            )}
                          </td>
                          <td className="p-3 text-center">
                            {w.isFinished ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] bg-[#10b981]/20 text-[#10b981] border border-[#10b981]/40 font-semibold">
                                ✔ Concluída
                              </span>
                            ) : w.isPublished ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] bg-[#d9ac3c]/20 text-[#d9ac3c] border border-[#d9ac3c]/40 font-semibold">
                                📤 Liberada
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] bg-[#211312] text-[#ab9a86] border border-[#3b1b18]">
                                Rascunho
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  : clanAggregate.weeklyAveragePoints.map((p, i) => {
                      const prevP = i > 0 ? clanAggregate.weeklyAveragePoints[i - 1] : null;
                      const wowDiff =
                        prevP && prevP.avgPrescribedKg > 0
                          ? Math.round(
                              ((p.avgPrescribedKg - prevP.avgPrescribedKg) /
                                prevP.avgPrescribedKg) *
                                100
                            )
                          : null;
                      const adherence =
                        p.avgPrescribedKg > 0
                          ? Math.min(
                              100,
                              Math.round((p.avgExecutedKg / p.avgPrescribedKg) * 100)
                            )
                          : 0;

                      return (
                        <tr
                          key={p.weekIndex}
                          className="hover:bg-[#211312]/60 transition-colors"
                        >
                          <td className="p-3 font-semibold text-[#f2e8d2]">
                            Semana {p.weekIndex + 1}
                          </td>
                          <td className="p-3 text-[#ab9a86]">
                            Média do Clã ({p.athletesCount} atletas)
                          </td>
                          <td className="p-3 text-right font-bold text-[#d9ac3c]">
                            {p.avgPrescribedKg.toLocaleString('pt-BR')} kg{' '}
                            <span className="text-[10px] text-[#ab9a86]">
                              ({p.avgPrescribedTons} t)
                            </span>
                          </td>
                          <td className="p-3 text-right font-bold text-[#10b981]">
                            {p.avgExecutedKg.toLocaleString('pt-BR')} kg{' '}
                            <span className="text-[10px] text-[#ab9a86]">
                              ({p.avgExecutedTons} t)
                            </span>
                          </td>
                          <td className="p-3 text-right">
                            <span
                              className={`font-semibold ${
                                adherence >= 85
                                  ? 'text-[#10b981]'
                                  : adherence >= 50
                                  ? 'text-[#f59e0b]'
                                  : 'text-[#ab9a86]'
                              }`}
                            >
                              {adherence}%
                            </span>
                          </td>
                          <td className="p-3 text-right">
                            {wowDiff === null ? (
                              <span className="text-[#ab9a86]">—</span>
                            ) : wowDiff > 0 ? (
                              <span className="text-[#10b981] font-semibold flex items-center justify-end gap-0.5">
                                <ArrowUpRight className="w-3 h-3" />+{wowDiff}%
                              </span>
                            ) : wowDiff < 0 ? (
                              <span className="text-[#f43f5e] font-semibold flex items-center justify-end gap-0.5">
                                <ArrowDownRight className="w-3 h-3" />
                                {wowDiff}%
                              </span>
                            ) : (
                              <span className="text-[#ab9a86]">0%</span>
                            )}
                          </td>
                          <td className="p-3 text-center text-[#ab9a86]">
                            Consolidado
                          </td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
