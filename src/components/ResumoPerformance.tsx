import React, { useState, useEffect, useRef, useMemo } from 'react';
import * as d3 from 'd3';
import { PowerliftingDivision, TeamStore } from '../types';
import { formatDateBR, getDivisionMeta } from '../utils/calc';
import {
  calculateStudentVolumeSummary,
  StudentVolumeSummary,
  WeekVolumeData,
} from '../utils/performance';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Dumbbell,
  Flame,
  Layers,
  Search,
  Target,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';

interface ResumoPerformanceProps {
  store: TeamStore;
  onSelectStudent?: (studentId: string, view: 'per' | 'evol') => void;
}

export type { WeekVolumeData, StudentVolumeSummary };

const PHASE_COLORS: Record<string, string> = {
  Acumulação: '#d9ac3c',
  Intensificação: '#f59e0b',
  Realização: '#c0261c',
  'Pico/Polimento': '#e11d48',
  Deload: '#22c55e',
  'Regeneração / Recuperação': '#14b8a6',
  Base: '#d9ac3c',
};

const COLOR_PALETTE = [
  '#d9ac3c',
  '#38bdf8',
  '#f43f5e',
  '#4ade80',
  '#c084fc',
  '#fb923c',
  '#2dd4bf',
  '#e879f9',
];

const formatVolumeValue = (
  kg: number,
  tons: number,
  unit: 't' | 'kg',
  compact = false
): string => {
  if (unit === 't') {
    const val = compact ? Number(tons.toFixed(1)) : tons;
    return `${val.toLocaleString('pt-BR')} t`;
  }
  return `${Math.round(kg).toLocaleString('pt-BR')} kg`;
};

const getAdherenceColor = (pct: number): string => {
  if (pct >= 85) return 'text-[#10b981]';
  if (pct >= 50) return 'text-[#f59e0b]';
  return 'text-[#ab9a86]';
};

const getRpeColor = (rpe: number | null): string => {
  if (rpe === null) return 'text-[#ab9a86]';
  if (rpe >= 9) return 'text-[#f87171]';
  if (rpe >= 7.5) return 'text-[#f59e0b]';
  return 'text-[#10b981]';
};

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

  // Detailed breakdown tabs & search/sort states
  const [clanDetailTab, setClanDetailTab] = useState<'athletes' | 'weekly'>('athletes');
  const [athleteSearch, setAthleteSearch] = useState<string>('');
  const [athleteSort, setAthleteSort] = useState<'adherence' | 'executed' | 'prescribed' | 'name'>('executed');
  const [studentDetailTab, setStudentDetailTab] = useState<'weeks' | 'exercises' | 'muscles'>('weeks');
  const [expandedWeekIdx, setExpandedWeekIdx] = useState<number | null>(null);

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
    executedSets: number;
    reps: number;
    avgRpe: number | null;
    adherence: number;
  } | null>(null);

  const cardTopRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(340);

  const selectStudentAndScroll = (studentId: string) => {
    setSelectedStudentId(studentId);
    if (studentId !== 'all') {
      requestAnimationFrame(() => {
        cardTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
  };

  // Compute detailed Volume & Performance for all students
  const allStudentsVolume = useMemo<StudentVolumeSummary[]>(() => {
    return students.map((student) => calculateStudentVolumeSummary(student, store.lib));
  }, [students, store.lib]);

  // Available modalities
  const availableModalities = useMemo(() => {
    return Array.from(new Set(students.map((s) => s.mod).filter(Boolean))).sort();
  }, [students]);

  // Filtered students by modality
  const filteredStudentsVolume = useMemo(() => {
    if (modalityFilter === 'all') return allStudentsVolume;
    return allStudentsVolume.filter((s) => s.studentMod === modalityFilter);
  }, [allStudentsVolume, modalityFilter]);

  // Reconcile selectedStudentId if deleted or excluded by modality filter
  useEffect(() => {
    if (selectedStudentId === 'all') return;
    const stillVisible = filteredStudentsVolume.some((s) => s.studentId === selectedStudentId);
    if (!stillVisible) {
      setSelectedStudentId('all');
    }
  }, [filteredStudentsVolume, selectedStudentId]);

  // Reset expanded week when switching student
  useEffect(() => {
    setExpandedWeekIdx(null);
    setTooltip(null);
  }, [selectedStudentId]);

  // Current active student if single-mode
  const singleStudent = useMemo(() => {
    if (selectedStudentId === 'all') return null;
    return filteredStudentsVolume.find((s) => s.studentId === selectedStudentId) || null;
  }, [filteredStudentsVolume, selectedStudentId]);

  // Sorted & searched athlete scorecards for Clan View
  const sortedAthleteScorecards = useMemo(() => {
    const q = athleteSearch.trim().toLowerCase();
    const list = q
      ? filteredStudentsVolume.filter((s) => s.studentName.toLowerCase().includes(q))
      : [...filteredStudentsVolume];

    list.sort((a, b) => {
      if (athleteSort === 'adherence') {
        if (b.adherencePct !== a.adherencePct) return b.adherencePct - a.adherencePct;
        return b.totalExecutedVolumeKg - a.totalExecutedVolumeKg;
      }
      if (athleteSort === 'executed') {
        if (b.totalExecutedVolumeKg !== a.totalExecutedVolumeKg) {
          return b.totalExecutedVolumeKg - a.totalExecutedVolumeKg;
        }
        return b.adherencePct - a.adherencePct;
      }
      if (athleteSort === 'prescribed') {
        return b.totalPrescribedVolumeKg - a.totalPrescribedVolumeKg;
      }
      return a.studentName.localeCompare(b.studentName);
    });
    return list;
  }, [filteredStudentsVolume, athleteSearch, athleteSort]);

  // Overall Clan Aggregate Metrics
  const clanAggregate = useMemo(() => {
    const list = filteredStudentsVolume;
    const totalClanPrescribedKg = list.reduce((acc, s) => acc + s.totalPrescribedVolumeKg, 0);
    const totalClanExecutedKg = list.reduce((acc, s) => acc + s.totalExecutedVolumeKg, 0);
    const totalClanPrescribedTons = +(totalClanPrescribedKg / 1000).toFixed(1);
    const totalClanExecutedTons = +(totalClanExecutedKg / 1000).toFixed(1);
    const totalSetsPrescribed = list.reduce((acc, s) => acc + s.totalSetsPrescribed, 0);
    const totalSetsExecuted = list.reduce((acc, s) => acc + s.totalSetsExecuted, 0);

    const rpeStudents = list.filter((s) => s.avgRpe !== null);
    const avgClanRpe =
      rpeStudents.length > 0
        ? Math.round(
            (rpeStudents.reduce((acc, s) => acc + (s.avgRpe || 0), 0) / rpeStudents.length) * 10
          ) / 10
        : null;

    const totalWeeksPrescribed = list.reduce((acc, s) => acc + s.weeks.length, 0);
    const avgWeeklyPerStudentKg =
      totalWeeksPrescribed > 0
        ? Math.round(
            (lineMode === 'executed' ? totalClanExecutedKg : totalClanPrescribedKg) /
              totalWeeksPrescribed
          )
        : 0;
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
        const refVol = lineMode === 'executed' ? w.executedVolumeKg : w.prescribedVolumeKg;
        if (refVol > maxSingleWeekVolume) {
          maxSingleWeekVolume = refVol;
          maxSingleWeekStudent = s.studentName;
          maxSingleWeekIndex = w.weekIndex;
        }
      });
    });

    const maxWeeksCount = Math.max(0, ...list.map((s) => s.weeks.length));
    const weeklyAveragePoints: {
      weekIndex: number;
      weekLabel: string;
      avgPrescribedKg: number;
      avgExecutedKg: number;
      avgPrescribedTons: number;
      avgExecutedTons: number;
      avgRpe: number | null;
      athletesCount: number;
    }[] = [];

    for (let i = 0; i < maxWeeksCount; i++) {
      const activeInWeek = list.filter((s) => s.weeks[i]);
      if (activeInWeek.length > 0) {
        const sumPres = activeInWeek.reduce((acc, s) => acc + s.weeks[i].prescribedVolumeKg, 0);
        const sumExec = activeInWeek.reduce((acc, s) => acc + s.weeks[i].executedVolumeKg, 0);
        const avgPres = Math.round(sumPres / activeInWeek.length);
        const avgExec = Math.round(sumExec / activeInWeek.length);
        const weekRpeStudents = activeInWeek.filter((s) => s.weeks[i].avgRpe !== null);
        const weekRpe =
          weekRpeStudents.length > 0
            ? Math.round(
                (weekRpeStudents.reduce((acc, s) => acc + (s.weeks[i].avgRpe || 0), 0) /
                  weekRpeStudents.length) *
                  10
              ) / 10
            : null;

        weeklyAveragePoints.push({
          weekIndex: i,
          weekLabel: `Sem ${i + 1}`,
          avgPrescribedKg: avgPres,
          avgExecutedKg: avgExec,
          avgPrescribedTons: +(avgPres / 1000).toFixed(2),
          avgExecutedTons: +(avgExec / 1000).toFixed(2),
          avgRpe: weekRpe,
          athletesCount: activeInWeek.length,
        });
      }
    }

    return {
      totalClanPrescribedKg,
      totalClanExecutedKg,
      totalClanPrescribedTons,
      totalClanExecutedTons,
      totalSetsPrescribed,
      totalSetsExecuted,
      avgClanRpe,
      avgWeeklyPerStudentKg,
      avgWeeklyPerStudentTons,
      overallAdherence,
      maxSingleWeekVolume,
      maxSingleWeekStudent,
      maxSingleWeekIndex,
      weeklyAveragePoints,
      maxWeeksCount,
    };
  }, [filteredStudentsVolume, lineMode]);

  // Observe inner chart container size synchronously + via ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.floor(el.clientWidth);
      if (w > 0) setContainerWidth(w);
    };
    measure();
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setContainerWidth(Math.floor(entry.contentRect.width));
        }
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const maxWeeksCount = singleStudent ? singleStudent.weeks.length : clanAggregate.maxWeeksCount;
  const needsHorizontalScroll = maxWeeksCount > 10;
  const svgWidth = needsHorizontalScroll
    ? Math.max(containerWidth, maxWeeksCount * 46)
    : Math.max(containerWidth, 240);

  // -------------------------------------------------------------
  // D3 Chart Rendering
  // -------------------------------------------------------------
  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    const isNarrow = svgWidth < 460;
    const margin = {
      top: 48,
      right: isNarrow ? 24 : 34,
      bottom: 36,
      left: isNarrow ? 44 : 56,
    };
    const chartTotalHeight = 290;
    const width = Math.max(180, svgWidth - margin.left - margin.right);
    const height = chartTotalHeight - margin.top - margin.bottom;

    svg
      .attr('viewBox', `0 0 ${svgWidth} ${chartTotalHeight}`)
      .attr('width', svgWidth)
      .attr('height', chartTotalHeight);

    svg.on('click', () => {
      setTooltip(null);
    });

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);
    const defs = svg.append('defs');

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

    const areaGrad = defs
      .append('linearGradient')
      .attr('id', 'd3-gold-area-grad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    areaGrad.append('stop').attr('offset', '0%').attr('stop-color', '#d9ac3c').attr('stop-opacity', '0.35');
    areaGrad.append('stop').attr('offset', '100%').attr('stop-color', '#d9ac3c').attr('stop-opacity', '0.02');

    const execGrad = defs
      .append('linearGradient')
      .attr('id', 'd3-green-area-grad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    execGrad.append('stop').attr('offset', '0%').attr('stop-color', '#10b981').attr('stop-opacity', '0.25');
    execGrad.append('stop').attr('offset', '100%').attr('stop-color', '#10b981').attr('stop-opacity', '0.02');

    const maxWeeks = singleStudent ? singleStudent.weeks.length : clanAggregate.maxWeeksCount;

    if (maxWeeks === 0 || (singleStudent && singleStudent.weeks.length === 0)) {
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

    let maxYValue = 0;
    if (singleStudent) {
      singleStudent.weeks.forEach((w) => {
        const valP = metricUnit === 't' ? w.prescribedTons : w.prescribedVolumeKg;
        const valE = metricUnit === 't' ? w.executedTons : w.executedVolumeKg;
        if (lineMode === 'both') maxYValue = Math.max(maxYValue, valP, valE);
        else if (lineMode === 'prescribed') maxYValue = Math.max(maxYValue, valP);
        else maxYValue = Math.max(maxYValue, valE);
      });
    } else {
      filteredStudentsVolume.forEach((s) => {
        s.weeks.forEach((w) => {
          const valP = metricUnit === 't' ? w.prescribedTons : w.prescribedVolumeKg;
          const valE = metricUnit === 't' ? w.executedTons : w.executedVolumeKg;
          if (lineMode === 'executed') maxYValue = Math.max(maxYValue, valE);
          else if (lineMode === 'prescribed') maxYValue = Math.max(maxYValue, valP);
          else maxYValue = Math.max(maxYValue, valP, valE);
        });
      });
      clanAggregate.weeklyAveragePoints.forEach((p) => {
        const valP = metricUnit === 't' ? p.avgPrescribedTons : p.avgPrescribedKg;
        const valE = metricUnit === 't' ? p.avgExecutedTons : p.avgExecutedKg;
        if (lineMode === 'executed') maxYValue = Math.max(maxYValue, valE);
        else maxYValue = Math.max(maxYValue, valP);
      });
    }

    const safeMaxY = maxYValue > 0 ? maxYValue * 1.24 : metricUnit === 't' ? 5 : 1000;
    const yScale = d3.scaleLinear().domain([0, safeMaxY]).range([height, 0]).nice();

    const yAxisGrid = d3.axisLeft(yScale).tickSize(-width).tickFormat(() => '').ticks(5);

    g.append('g')
      .attr('class', 'y-grid')
      .call(yAxisGrid)
      .selectAll('line')
      .attr('stroke', '#3b1b18')
      .attr('stroke-dasharray', '3 3')
      .attr('opacity', 0.65);
    g.select('.y-grid .domain').remove();

    const compactXLabels = isNarrow && maxWeeks > 5;
    const xAxis = d3
      .axisBottom(xScale)
      .tickFormat((d) => `${compactXLabels ? 'S' : 'Sem '}${Number(d) + 1}`);
    const xAxisGroup = g.append('g').attr('transform', `translate(0,${height})`).call(xAxis);
    xAxisGroup.select('.domain').attr('stroke', '#3b1b18');
    xAxisGroup
      .selectAll('text')
      .attr('fill', '#ab9a86')
      .attr('font-size', compactXLabels ? '10px' : '11px')
      .attr('font-weight', '600')
      .attr('dy', '1.1em');
    xAxisGroup.selectAll('.tick line').attr('stroke', '#3b1b18');

    const yAxis = d3.axisLeft(yScale).ticks(5).tickFormat((d) => {
      const num = Number(d);
      if (metricUnit === 't') {
        return `${num.toFixed(num >= 10 ? 0 : 1)} t`;
      }
      return num >= 1000 ? `${Math.round(num / 1000)}k` : `${num}`;
    });

    const yAxisGroup = g.append('g').call(yAxis);
    yAxisGroup.select('.domain').attr('stroke', '#3b1b18');
    yAxisGroup.selectAll('text').attr('fill', '#ab9a86').attr('font-size', '10.5px').attr('font-weight', '500');
    yAxisGroup.selectAll('.tick line').attr('stroke', '#3b1b18');

    g.append('text')
      .attr('x', -margin.left + 6)
      .attr('y', -14)
      .attr('fill', '#ab9a86')
      .attr('font-size', '10px')
      .attr('font-weight', '600')
      .text(metricUnit === 't' ? 'Tonnage (Toneladas)' : 'Carga Total (kg)');

    if (singleStudent) {
      const studentData = singleStudent.weeks;

      if (lineMode === 'both' || lineMode === 'prescribed') {
        const areaGen = d3
          .area<WeekVolumeData>()
          .x((d) => xScale(d.weekIndex) || 0)
          .y0(height)
          .y1((d) => yScale(metricUnit === 't' ? d.prescribedTons : d.prescribedVolumeKg))
          .curve(d3.curveMonotoneX);

        g.append('path').datum(studentData).attr('fill', 'url(#d3-gold-area-grad)').attr('d', areaGen);
      } else if (lineMode === 'executed') {
        const areaExecGen = d3
          .area<WeekVolumeData>()
          .x((d) => xScale(d.weekIndex) || 0)
          .y0(height)
          .y1((d) => yScale(metricUnit === 't' ? d.executedTons : d.executedVolumeKg))
          .curve(d3.curveMonotoneX);

        g.append('path').datum(studentData).attr('fill', 'url(#d3-green-area-grad)').attr('d', areaExecGen);
      }

      if (lineMode === 'both' || lineMode === 'prescribed') {
        const linePrescribed = d3
          .line<WeekVolumeData>()
          .x((d) => xScale(d.weekIndex) || 0)
          .y((d) => yScale(metricUnit === 't' ? d.prescribedTons : d.prescribedVolumeKg))
          .curve(d3.curveMonotoneX);

        g.append('path')
          .datum(studentData)
          .attr('fill', 'none')
          .attr('stroke', '#d9ac3c')
          .attr('stroke-width', 3)
          .attr('filter', 'url(#d3-viking-glow)')
          .attr('d', linePrescribed);
      }

      if (lineMode === 'both' || lineMode === 'executed') {
        const lineExecuted = d3
          .line<WeekVolumeData>()
          .x((d) => xScale(d.weekIndex) || 0)
          .y((d) => yScale(metricUnit === 't' ? d.executedTons : d.executedVolumeKg))
          .curve(d3.curveMonotoneX);

        g.append('path')
          .datum(studentData)
          .attr('fill', 'none')
          .attr('stroke', '#10b981')
          .attr('stroke-width', lineMode === 'both' ? 2.5 : 3)
          .attr('stroke-dasharray', lineMode === 'both' ? '5 3' : null)
          .attr('d', lineExecuted);
      }

      const showEveryStep = studentData.length > 7 ? 2 : 1;

      studentData.forEach((w, idx) => {
        const cx = xScale(w.weekIndex) || 0;
        const cyPres = yScale(metricUnit === 't' ? w.prescribedTons : w.prescribedVolumeKg);
        const cyExec = yScale(metricUnit === 't' ? w.executedTons : w.executedVolumeKg);

        const phaseColor = PHASE_COLORS[w.phase] || '#d9ac3c';
        const showLabel = idx % showEveryStep === 0 || idx === studentData.length - 1;

        if (showLabel) {
          const anchorY = lineMode === 'executed' ? cyExec : Math.min(cyPres, cyExec);
          const labelY = Math.max(-24, anchorY - 22);
          const valY = Math.max(-13, anchorY - 11);
          const tonnageVal = lineMode === 'executed' ? w.executedTons : w.prescribedTons;
          const kgVal = lineMode === 'executed' ? w.executedVolumeKg : w.prescribedVolumeKg;

          g.append('text')
            .attr('x', cx)
            .attr('y', labelY)
            .attr('text-anchor', 'middle')
            .attr('fill', phaseColor)
            .attr('font-size', '9px')
            .attr('font-weight', '700')
            .text(w.phase.split('/')[0]);

          g.append('text')
            .attr('x', cx)
            .attr('y', valY)
            .attr('text-anchor', 'middle')
            .attr('fill', lineMode === 'executed' ? '#34d399' : '#f2e8d2')
            .attr('font-size', '9px')
            .attr('font-weight', '600')
            .text(
              metricUnit === 't'
                ? `${tonnageVal.toFixed(1)}t`
                : `${Math.round(kgVal).toLocaleString('pt-BR')}kg`
            );
        }

        const buildSingleTooltip = (event: MouseEvent) => {
          const [mX, mY] = d3.pointer(event, containerRef.current);
          return {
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
            executedSets: w.executedSetsCount,
            reps: w.repsCount,
            avgRpe: w.avgRpe,
            adherence:
              w.prescribedVolumeKg > 0
                ? Math.min(100, Math.round((w.executedVolumeKg / w.prescribedVolumeKg) * 100))
                : 0,
          };
        };

        if (lineMode === 'both' || lineMode === 'prescribed') {
          const circle = g
            .append('circle')
            .attr('cx', cx)
            .attr('cy', cyPres)
            .attr('r', 5.5)
            .attr('fill', '#211312')
            .attr('stroke', '#d9ac3c')
            .attr('stroke-width', 2.5)
            .attr('cursor', 'pointer');

          circle
            .on('mouseenter', (event) => {
              circle.transition().duration(150).attr('r', 7.5).attr('fill', '#d9ac3c');
              setTooltip(buildSingleTooltip(event));
            })
            .on('mouseleave', () => {
              circle.transition().duration(150).attr('r', 5.5).attr('fill', '#211312');
              setTooltip(null);
            })
            .on('click', (event: MouseEvent) => {
              event.stopPropagation();
              setExpandedWeekIdx(w.weekIndex);
              setStudentDetailTab('weeks');
              setTooltip((prev) =>
                prev &&
                prev.weekIndex === w.weekIndex &&
                prev.studentName === singleStudent.studentName
                  ? null
                  : buildSingleTooltip(event)
              );
            });
        }

        if (lineMode === 'both' || lineMode === 'executed') {
          const circleExec = g
            .append('circle')
            .attr('cx', cx)
            .attr('cy', cyExec)
            .attr('r', 5)
            .attr('fill', '#10b981')
            .attr('stroke', '#064e3b')
            .attr('stroke-width', 1.5)
            .attr('cursor', 'pointer');

          circleExec
            .on('mouseenter', (event) => {
              circleExec.transition().duration(150).attr('r', 7);
              setTooltip(buildSingleTooltip(event));
            })
            .on('mouseleave', () => {
              circleExec.transition().duration(150).attr('r', 5);
              setTooltip(null);
            })
            .on('click', (event: MouseEvent) => {
              event.stopPropagation();
              setExpandedWeekIdx(w.weekIndex);
              setStudentDetailTab('weeks');
              setTooltip((prev) =>
                prev &&
                prev.weekIndex === w.weekIndex &&
                prev.studentName === singleStudent.studentName
                  ? null
                  : buildSingleTooltip(event)
              );
            });
        }
      });
    } else {
      // Clan Comparative Multi-Student View
      if (clanAggregate.weeklyAveragePoints.length > 0) {
        const lineAvg = d3
          .line<{
            weekIndex: number;
            avgPrescribedKg: number;
            avgExecutedKg: number;
            avgPrescribedTons: number;
            avgExecutedTons: number;
          }>()
          .x((d) => xScale(d.weekIndex) || 0)
          .y((d) => {
            if (lineMode === 'executed') {
              return yScale(metricUnit === 't' ? d.avgExecutedTons : d.avgExecutedKg);
            }
            return yScale(metricUnit === 't' ? d.avgPrescribedTons : d.avgPrescribedKg);
          })
          .curve(d3.curveMonotoneX);

        g.append('path')
          .datum(clanAggregate.weeklyAveragePoints)
          .attr('fill', 'none')
          .attr('stroke', lineMode === 'executed' ? '#10b981' : '#e2e8f0')
          .attr('stroke-width', 2)
          .attr('stroke-dasharray', '5 4')
          .attr('opacity', 0.45)
          .attr('d', lineAvg);
      }

      filteredStudentsVolume.forEach((st, sIdx) => {
        if (st.weeks.length === 0) return;

        const color = COLOR_PALETTE[sIdx % COLOR_PALETTE.length];

        if (lineMode === 'prescribed' || lineMode === 'both') {
          const lineGen = d3
            .line<WeekVolumeData>()
            .x((d) => xScale(d.weekIndex) || 0)
            .y((d) => yScale(metricUnit === 't' ? d.prescribedTons : d.prescribedVolumeKg))
            .curve(d3.curveMonotoneX);

          g.append('path')
            .datum(st.weeks)
            .attr('class', 'student-line')
            .attr('data-student-id', st.studentId)
            .attr('data-base-width', lineMode === 'both' ? '1.8' : '2.3')
            .attr('fill', 'none')
            .attr('stroke', color)
            .attr('stroke-width', lineMode === 'both' ? 1.8 : 2.3)
            .attr('opacity', lineMode === 'both' ? 0.55 : 0.9)
            .attr('d', lineGen)
            .attr('cursor', 'pointer')
            .on('mouseenter', () => setHoveredStudentId(st.studentId))
            .on('mouseleave', () => setHoveredStudentId(null))
            .on('click', () => setSelectedStudentId(st.studentId));
        }

        if (
          (lineMode === 'executed' || lineMode === 'both') &&
          (lineMode === 'executed' || st.totalExecutedVolumeKg > 0)
        ) {
          const lineExecGen = d3
            .line<WeekVolumeData>()
            .x((d) => xScale(d.weekIndex) || 0)
            .y((d) => yScale(metricUnit === 't' ? d.executedTons : d.executedVolumeKg))
            .curve(d3.curveMonotoneX);

          g.append('path')
            .datum(st.weeks)
            .attr('class', 'student-line')
            .attr('data-student-id', st.studentId)
            .attr('data-base-width', '2.5')
            .attr('fill', 'none')
            .attr('stroke', color)
            .attr('stroke-width', 2.5)
            .attr('stroke-dasharray', lineMode === 'both' ? '4 3' : null)
            .attr('opacity', 0.95)
            .attr('d', lineExecGen)
            .attr('cursor', 'pointer')
            .on('mouseenter', () => setHoveredStudentId(st.studentId))
            .on('mouseleave', () => setHoveredStudentId(null))
            .on('click', () => setSelectedStudentId(st.studentId));
        }

        st.weeks.forEach((w) => {
          const cx = xScale(w.weekIndex) || 0;
          const cy = yScale(
            lineMode === 'executed'
              ? metricUnit === 't'
                ? w.executedTons
                : w.executedVolumeKg
              : metricUnit === 't'
              ? w.prescribedTons
              : w.prescribedVolumeKg
          );

          const circle = g
            .append('circle')
            .attr('class', 'student-dot')
            .attr('data-student-id', st.studentId)
            .attr('data-color', color)
            .attr('cx', cx)
            .attr('cy', cy)
            .attr('r', 4)
            .attr('fill', lineMode === 'executed' ? color : '#211312')
            .attr('stroke', color)
            .attr('stroke-width', 2)
            .attr('opacity', 0.95)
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
                executedSets: w.executedSetsCount,
                reps: w.repsCount,
                avgRpe: w.avgRpe,
                adherence:
                  w.prescribedVolumeKg > 0
                    ? Math.min(100, Math.round((w.executedVolumeKg / w.prescribedVolumeKg) * 100))
                    : 0,
              });
            })
            .on('mouseleave', () => {
              setHoveredStudentId(null);
              circle.transition().duration(100).attr('r', 4);
              setTooltip(null);
            })
            .on('click', () => {
              setSelectedStudentId(st.studentId);
            });
        });
      });
    }
  }, [filteredStudentsVolume, singleStudent, clanAggregate, metricUnit, lineMode, svgWidth]);

  // Lightweight Hover Highlight Effect
  useEffect(() => {
    if (!svgRef.current || singleStudent) return;
    const svg = d3.select(svgRef.current);

    svg.selectAll<SVGPathElement, unknown>('.student-line').each(function () {
      const el = d3.select(this);
      const id = el.attr('data-student-id');
      const baseWidth = Number(el.attr('data-base-width')) || 2.2;
      const isHovered = hoveredStudentId !== null && id === hoveredStudentId;
      const isDimmed = hoveredStudentId !== null && id !== hoveredStudentId;

      el.attr('stroke-width', isHovered ? Math.max(3.5, baseWidth + 1.2) : baseWidth)
        .attr('opacity', isDimmed ? 0.16 : 0.95)
        .attr('filter', isHovered ? 'url(#d3-viking-glow)' : null);
      if (isHovered) {
        (this as SVGPathElement).parentNode?.appendChild(this);
      }
    });

    svg.selectAll<SVGCircleElement, unknown>('.student-dot').each(function () {
      const el = d3.select(this);
      const id = el.attr('data-student-id');
      const color = el.attr('data-color') || '#d9ac3c';
      const isHovered = hoveredStudentId !== null && id === hoveredStudentId;
      const isDimmed = hoveredStudentId !== null && id !== hoveredStudentId;

      el.attr('r', isHovered ? 5.5 : 4)
        .attr('fill', isHovered || lineMode === 'executed' ? color : '#211312')
        .attr('opacity', isDimmed ? 0.16 : 0.95);
      if (isHovered) {
        (this as SVGCircleElement).parentNode?.appendChild(this);
      }
    });
  }, [hoveredStudentId, singleStudent, lineMode]);

  const singleDivisionMeta = singleStudent
    ? getDivisionMeta(singleStudent.studentDivision as PowerliftingDivision | undefined)
    : null;

  return (
    <div
      ref={cardTopRef}
      className="card-viking p-3 sm:p-5 space-y-3.5 sm:space-y-4 border-[#d9ac3c] min-w-0 max-w-full overflow-hidden"
    >
      {/* Header with Title and Clean Responsive Controls */}
      <div className="space-y-2.5 sm:space-y-3 pb-3 border-b border-[#3b1b18]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/35 shrink-0">
              <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="font-cinzel text-sm sm:text-lg font-bold text-[#d9ac3c] flex flex-wrap items-center gap-2">
                <span>Resumo de Performance</span>
                <span className="text-[10px] px-2 py-0.5 rounded-md bg-[#2a2008] border border-[#d9ac3c]/50 text-[#d9ac3c] font-sans font-bold uppercase tracking-wider">
                  Tonnage & Execução
                </span>
              </h3>
              <p className="text-[11px] sm:text-xs text-[#ab9a86] mt-0.5 line-clamp-1 sm:line-clamp-none">
                Carga total (séries × reps × kg), adesão real, RPE médio e detalhamento por exercício.
              </p>
            </div>
          </div>

          {selectedStudentId !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedStudentId('all')}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black text-xs font-bold cursor-pointer whitespace-nowrap self-start sm:self-auto transition-colors"
            >
              ← Voltar ao Clã ({filteredStudentsVolume.length})
            </button>
          )}
        </div>

        {/* Filter Selectors & Toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
          {availableModalities.length > 1 && (
            <div className="sm:col-span-3 min-w-0">
              <select
                aria-label="Filtrar por modalidade"
                value={modalityFilter}
                onChange={(e) => setModalityFilter(e.target.value)}
                className="w-full min-w-0 px-3 py-1.5 min-h-[38px] rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-xs font-semibold focus:border-[#d9ac3c] outline-none truncate"
              >
                <option value="all">Todas Modalidades</option>
                {availableModalities.map((m) => (
                  <option key={m} value={m}>
                    {m === 'Funcional' ? 'Treino Funcional' : m}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={`${availableModalities.length > 1 ? 'sm:col-span-4' : 'sm:col-span-6'} min-w-0`}>
            <select
              aria-label="Selecionar atleta para resumo detalhado"
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="w-full min-w-0 px-3 py-1.5 min-h-[38px] rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-xs font-semibold focus:border-[#d9ac3c] outline-none truncate"
            >
              <option value="all">
                Visão Comparativa do Clã ({filteredStudentsVolume.length})
              </option>
              {filteredStudentsVolume.map((s) => (
                <option key={s.studentId} value={s.studentId}>
                  {s.studentName} ({s.studentMod})
                </option>
              ))}
            </select>
          </div>

          <div className={`${availableModalities.length > 1 ? 'sm:col-span-5' : 'sm:col-span-6'} flex flex-wrap items-center justify-between sm:justify-end gap-1.5`}>
            {/* Metric Unit Toggle */}
            <div className="flex items-center rounded-xl bg-[#211312] border border-[#3b1b18] p-0.5 text-[11px] sm:text-xs">
              <button
                type="button"
                onClick={() => setMetricUnit('t')}
                className={`px-2.5 py-1 min-h-[32px] rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  metricUnit === 't'
                    ? 'bg-[#d9ac3c] text-black shadow'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                Ton (t)
              </button>
              <button
                type="button"
                onClick={() => setMetricUnit('kg')}
                className={`px-2.5 py-1 min-h-[32px] rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  metricUnit === 'kg'
                    ? 'bg-[#d9ac3c] text-black shadow'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                Kg
              </button>
            </div>

            {/* Line Mode Toggle */}
            <div className="flex items-center rounded-xl bg-[#211312] border border-[#3b1b18] p-0.5 text-[11px] sm:text-xs">
              <button
                type="button"
                onClick={() => setLineMode('both')}
                className={`px-2 sm:px-2.5 py-1 min-h-[32px] rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap ${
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
                className={`px-2 sm:px-2.5 py-1 min-h-[32px] rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap ${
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
                className={`px-2 sm:px-2.5 py-1 min-h-[32px] rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  lineMode === 'executed'
                    ? 'bg-[#10b981] text-black'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                Realizado
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Single Student Spotlight Header */}
      {singleStudent && (
        <div className="p-3.5 rounded-xl bg-[#180e0e] border border-[#d9ac3c]/45 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-in">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-full border-2 border-[#d9ac3c] bg-[#211312] overflow-hidden flex items-center justify-center font-cinzel text-lg font-bold text-[#d9ac3c] shrink-0">
              {singleStudent.photo ? (
                <img
                  src={singleStudent.photo}
                  alt={singleStudent.studentName}
                  className="w-full h-full object-cover"
                />
              ) : (
                singleStudent.studentName[0] || '?'
              )}
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <strong className="font-cinzel text-sm sm:text-base font-bold text-[#f2e8d2] truncate">
                  {singleStudent.studentName}
                </strong>
                <span className="px-2 py-0.5 rounded-md bg-[#211312] border border-[#3b1b18] text-[10px] font-bold text-[#d9ac3c]">
                  {singleStudent.studentMod}
                </span>
                {singleStudent.studentMod === 'Powerlifting' && singleDivisionMeta && (
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${singleDivisionMeta.badgeBg} ${singleDivisionMeta.badgeBorder}`}
                    style={{ color: singleDivisionMeta.color }}
                  >
                    {singleDivisionMeta.shortLabel}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#ab9a86] tabular-nums">
                {singleStudent.bw > 0 ? `${singleStudent.bw} kg corporal · ` : ''}
                {singleStudent.sbdTotal > 0 ? `Total SBD: ${singleStudent.sbdTotal} kg · ` : ''}
                {singleStudent.lastWorkoutDate
                  ? `Último treino: ${formatDateBR(singleStudent.lastWorkoutDate)}`
                  : 'Sem treino concluído registrado'}
              </p>
            </div>
          </div>

          {onSelectStudent && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onSelectStudent(singleStudent.studentId, 'per')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#d9ac3c] text-black font-bold text-xs hover:brightness-110 transition-all flex items-center gap-1 cursor-pointer shadow"
              >
                <span>Periodização</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onSelectStudent(singleStudent.studentId, 'evol')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] font-semibold text-xs transition-colors flex items-center gap-1 cursor-pointer"
              >
                <BarChart3 className="w-3.5 h-3.5 text-[#d9ac3c]" />
                <span>Evolução</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-3">
        {/* Card 1: Volume (Executed / Prescribed) */}
        <div className="card-viking p-2.5 sm:p-3.5 bg-[#180e0e]/85 space-y-0.5 sm:space-y-1">
          <div className="flex items-center justify-between text-[#ab9a86] text-[11px] gap-1">
            <span className="truncate">
              {lineMode === 'executed'
                ? 'Volume Realizado'
                : lineMode === 'prescribed'
                ? 'Volume Prescrito'
                : singleStudent
                ? 'Realizado / Prescrito'
                : 'Volume do Clã'}
            </span>
            <Dumbbell className="w-4 h-4 text-[#d9ac3c] shrink-0" />
          </div>
          <b className="font-cinzel text-lg sm:text-2xl font-bold text-[#d9ac3c] block tabular-nums truncate">
            {singleStudent
              ? lineMode === 'executed'
                ? formatVolumeValue(
                    singleStudent.totalExecutedVolumeKg,
                    singleStudent.totalExecutedTons,
                    metricUnit,
                    true
                  )
                : formatVolumeValue(
                    singleStudent.totalPrescribedVolumeKg,
                    singleStudent.totalPrescribedTons,
                    metricUnit,
                    true
                  )
              : lineMode === 'executed'
              ? formatVolumeValue(
                  clanAggregate.totalClanExecutedKg,
                  clanAggregate.totalClanExecutedTons,
                  metricUnit,
                  true
                )
              : formatVolumeValue(
                  clanAggregate.totalClanPrescribedKg,
                  clanAggregate.totalClanPrescribedTons,
                  metricUnit,
                  true
                )}
          </b>
          <span className="text-[10px] text-[#ab9a86] block truncate tabular-nums">
            {singleStudent
              ? `${formatVolumeValue(
                  singleStudent.totalExecutedVolumeKg,
                  singleStudent.totalExecutedTons,
                  metricUnit,
                  true
                )} exec. · ${singleStudent.weeks.length} sem.`
              : `${formatVolumeValue(
                  clanAggregate.totalClanExecutedKg,
                  clanAggregate.totalClanExecutedTons,
                  metricUnit,
                  true
                )} exec. · ${filteredStudentsVolume.length} atletas`}
          </span>
        </div>

        {/* Card 2: Adherence & Executed Sets */}
        <div className="card-viking p-2.5 sm:p-3.5 bg-[#180e0e]/85 space-y-0.5 sm:space-y-1">
          <div className="flex items-center justify-between text-[#ab9a86] text-[11px] gap-1">
            <span className="truncate">Adesão & Séries</span>
            <Target className="w-4 h-4 text-[#10b981] shrink-0" />
          </div>
          <b
            className={`font-cinzel text-lg sm:text-2xl font-bold block tabular-nums ${getAdherenceColor(
              singleStudent ? singleStudent.adherencePct : clanAggregate.overallAdherence
            )}`}
          >
            {singleStudent ? `${singleStudent.adherencePct}%` : `${clanAggregate.overallAdherence}%`}
          </b>
          <span className="text-[10px] text-[#ab9a86] block truncate tabular-nums">
            {singleStudent
              ? `${singleStudent.totalSetsExecuted}/${singleStudent.totalSetsPrescribed} séries · ${singleStudent.finishedWeeksCount}/${singleStudent.weeks.length} sem.`
              : `${clanAggregate.totalSetsExecuted}/${clanAggregate.totalSetsPrescribed} séries executadas`}
          </span>
        </div>

        {/* Card 3: Weekly Average & RPE */}
        <div className="card-viking p-2.5 sm:p-3.5 bg-[#180e0e]/85 space-y-0.5 sm:space-y-1">
          <div className="flex items-center justify-between text-[#ab9a86] text-[11px] gap-1">
            <span className="truncate">Média / Semana</span>
            <Flame className="w-4 h-4 text-[#38bdf8] shrink-0" />
          </div>
          <b className="font-cinzel text-lg sm:text-2xl font-bold text-[#f2e8d2] block tabular-nums truncate">
            {singleStudent
              ? singleStudent.weeks.length > 0
                ? metricUnit === 't'
                  ? `${(
                      (lineMode === 'executed'
                        ? singleStudent.totalExecutedTons
                        : singleStudent.totalPrescribedTons) / singleStudent.weeks.length
                    ).toFixed(1)} t`
                  : `${Math.round(
                      (lineMode === 'executed'
                        ? singleStudent.totalExecutedVolumeKg
                        : singleStudent.totalPrescribedVolumeKg) / singleStudent.weeks.length
                    ).toLocaleString('pt-BR')} kg`
                : '0'
              : metricUnit === 't'
              ? `${clanAggregate.avgWeeklyPerStudentTons.toLocaleString('pt-BR')} t`
              : `${clanAggregate.avgWeeklyPerStudentKg.toLocaleString('pt-BR')} kg`}
          </b>
          <span className="text-[10px] text-[#ab9a86] block truncate tabular-nums">
            {singleStudent ? (
              <>
                RPE Médio:{' '}
                <strong className={getRpeColor(singleStudent.avgRpe)}>
                  {singleStudent.avgRpe !== null ? singleStudent.avgRpe : '—'}
                </strong>
                {singleStudent.avgIntensityPct ? ` · ${singleStudent.avgIntensityPct}% 1RM` : ''}
              </>
            ) : (
              <>
                RPE Clã:{' '}
                <strong className={getRpeColor(clanAggregate.avgClanRpe)}>
                  {clanAggregate.avgClanRpe !== null ? clanAggregate.avgClanRpe : '—'}
                </strong>
              </>
            )}
          </span>
        </div>

        {/* Card 4: Peak Volume / SBD */}
        <div className="card-viking p-2.5 sm:p-3.5 bg-[#180e0e]/85 space-y-0.5 sm:space-y-1">
          <div className="flex items-center justify-between text-[#ab9a86] text-[11px] gap-1">
            <span className="truncate">
              {singleStudent && singleStudent.sbdTotal > 0 ? 'Pico & SBD Atual' : 'Pico de Volume'}
            </span>
            <Trophy className="w-4 h-4 text-[#eab308] shrink-0" />
          </div>
          <b className="font-cinzel text-lg sm:text-2xl font-bold text-[#eab308] block tabular-nums truncate">
            {singleStudent
              ? metricUnit === 't'
                ? `${(
                    (lineMode === 'executed'
                      ? singleStudent.peakExecutedVolumeKg
                      : singleStudent.peakVolumeKg) / 1000
                  ).toFixed(1)} t`
                : `${(lineMode === 'executed'
                    ? singleStudent.peakExecutedVolumeKg
                    : singleStudent.peakVolumeKg
                  ).toLocaleString('pt-BR')} kg`
              : metricUnit === 't'
              ? `${(clanAggregate.maxSingleWeekVolume / 1000).toFixed(1)} t`
              : `${clanAggregate.maxSingleWeekVolume.toLocaleString('pt-BR')} kg`}
          </b>
          <span className="text-[10px] text-[#ab9a86] truncate block tabular-nums">
            {singleStudent
              ? `Sem ${
                  (lineMode === 'executed'
                    ? singleStudent.peakExecutedWeekIndex
                    : singleStudent.peakWeekIndex) + 1
                }${
                  singleStudent.sbdTotal > 0
                    ? ` · SBD ${singleStudent.sbdTotal}kg`
                    : ` · ${
                        singleStudent.weeks[singleStudent.peakWeekIndex]?.phase || 'Ciclo'
                      }`
                }`
              : clanAggregate.maxSingleWeekStudent
              ? `${clanAggregate.maxSingleWeekStudent} · Sem ${
                  clanAggregate.maxSingleWeekIndex + 1
                }`
              : 'Sem dados'}
          </span>
        </div>
      </div>

      {/* D3.js Chart Area */}
      <div className="relative w-full rounded-xl bg-[#120909]/80 border border-[#3b1b18] p-2 sm:p-3">
        <div ref={containerRef} className="w-full overflow-x-auto no-scrollbar">
          <svg
            ref={svgRef}
            className="block select-none"
            style={{ width: `${svgWidth}px`, height: '290px', maxWidth: 'none' }}
          />
        </div>
        {needsHorizontalScroll && (
          <div className="text-[10px] text-[#ab9a86] text-right pt-1 pr-1">
            ← Deslize o gráfico para ver todas as {maxWeeksCount} semanas →
          </div>
        )}

        {/* Interactive Floating Tooltip */}
        {tooltip && tooltip.visible && (
          <div
            className="absolute z-30 pointer-events-none p-3 rounded-xl bg-[#1c1010]/95 border border-[#d9ac3c] shadow-2xl backdrop-blur-md text-xs space-y-1.5 min-w-[205px] max-w-[260px]"
            style={{
              left: Math.min(Math.max(8, tooltip.x + 12), Math.max(8, containerWidth - 220)),
              top: Math.min(Math.max(8, tooltip.y - 45), 145),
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
                <strong className="text-[#f2e8d2] block truncate">{tooltip.studentName}</strong>
                <span className="text-[10px] text-[#ab9a86]">
                  Semana {tooltip.weekIndex + 1} · {tooltip.phase}
                  {tooltip.intensityPct ? ` (${tooltip.intensityPct}%)` : ''}
                </span>
              </div>
            </div>

            <div className="space-y-1 text-xs tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#ab9a86]">Prescrito:</span>
                <b className="text-[#d9ac3c]">
                  {tooltip.prescribedKg.toLocaleString('pt-BR')} kg ({tooltip.prescribedTons} t)
                </b>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#ab9a86]">Realizado:</span>
                <b className="text-[#10b981]">
                  {tooltip.executedKg.toLocaleString('pt-BR')} kg ({tooltip.executedTons} t)
                </b>
              </div>
              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-[#3b1b18]/60">
                <span className="text-[#ab9a86]">Adesão:</span>
                <span className={`font-bold ${getAdherenceColor(tooltip.adherence)}`}>
                  {tooltip.adherence}%
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-[#ab9a86]">
                <span>Séries / RPE:</span>
                <span>
                  {tooltip.executedSets}/{tooltip.sets} séries
                  {tooltip.avgRpe !== null ? ` · RPE ${tooltip.avgRpe}` : ''}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Chart Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        {selectedStudentId === 'all' ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[#ab9a86] font-semibold mr-1">Atletas (toque para detalhar):</span>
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
            <div className="flex items-center gap-1.5 text-[#e2e8f0]/80 pl-1">
              <span className="w-4 h-0.5 border-t border-dashed border-[#e2e8f0]" />
              <span>Média do Clã</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-[#d9ac3c]" />
              <span className="text-[#f2e8d2] font-semibold">Volume Prescrito</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-[#10b981]" />
              <span className="text-[#10b981] font-semibold">Volume Realizado</span>
            </div>
            <span className="text-[11px] text-[#ab9a86]">
              (Toque em qualquer ponto do gráfico para expandir a semana)
            </span>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* DETAILED RESULTS SECTION                                          */}
      {/* ================================================================= */}
      {!singleStudent ? (
        /* CLAN MODE: Per-Athlete Detailed Scorecards & Weekly Clan Averages */
        <div className="pt-3 border-t border-[#3b1b18] space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#110909] border border-[#3b1b18]">
              <button
                type="button"
                onClick={() => setClanDetailTab('athletes')}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                  clanDetailTab === 'athletes'
                    ? 'bg-[#d9ac3c] text-black shadow'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Resultados por Aluno ({filteredStudentsVolume.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setClanDetailTab('weekly')}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                  clanDetailTab === 'weekly'
                    ? 'bg-[#d9ac3c] text-black shadow'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Média Semanal do Clã</span>
              </button>
            </div>

            {clanDetailTab === 'athletes' && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
                <div className="relative flex-1 sm:w-44 min-w-0">
                  <Search className="w-3.5 h-3.5 text-[#ab9a86] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={athleteSearch}
                    onChange={(e) => setAthleteSearch(e.target.value)}
                    placeholder="Buscar aluno..."
                    className="w-full min-h-[38px] pl-8 pr-3 rounded-xl bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs text-[#f2e8d2] placeholder:text-[#ab9a86]/60 focus:outline-none"
                  />
                </div>
                <select
                  aria-label="Ordenar alunos"
                  value={athleteSort}
                  onChange={(e) =>
                    setAthleteSort(e.target.value as 'adherence' | 'executed' | 'prescribed' | 'name')
                  }
                  className="w-full sm:w-auto min-w-0 min-h-[38px] px-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs text-[#f2e8d2] font-semibold focus:outline-none truncate"
                >
                  <option value="executed">Maior Vol. Realizado</option>
                  <option value="adherence">Maior Adesão %</option>
                  <option value="prescribed">Maior Vol. Prescrito</option>
                  <option value="name">Ordem Alfabética</option>
                </select>
              </div>
            )}
          </div>

          {clanDetailTab === 'athletes' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {sortedAthleteScorecards.map((st, idx) => {
                const color = COLOR_PALETTE[idx % COLOR_PALETTE.length];
                return (
                  <div
                    key={st.studentId}
                    className="p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] hover:border-[#d9ac3c]/60 transition-colors space-y-3"
                  >
                    {/* Athlete Row Header */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-10 h-10 rounded-full border-2 bg-[#211312] overflow-hidden flex items-center justify-center font-cinzel text-sm font-bold text-[#d9ac3c] shrink-0"
                          style={{ borderColor: color }}
                        >
                          {st.photo ? (
                            <img
                              src={st.photo}
                              alt={st.studentName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            st.studentName[0] || '?'
                          )}
                        </div>
                        <div className="min-w-0">
                          <strong className="text-sm font-bold text-[#f2e8d2] block truncate">
                            {st.studentName}
                          </strong>
                          <span className="text-[11px] text-[#ab9a86] block truncate">
                            {st.studentMod}
                            {st.lastWorkoutDate ? ` · Treinou ${formatDateBR(st.lastWorkoutDate)}` : ''}
                          </span>
                        </div>
                      </div>

                      <span
                        className={`px-2 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] text-xs font-bold tabular-nums shrink-0 ${getAdherenceColor(
                          st.adherencePct
                        )}`}
                      >
                        {st.adherencePct}% adesão
                      </span>
                    </div>

                    {/* Volume Progress Bar */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] tabular-nums">
                        <span className="text-[#10b981] font-bold">
                          Realizado:{' '}
                          {formatVolumeValue(
                            st.totalExecutedVolumeKg,
                            st.totalExecutedTons,
                            metricUnit,
                            true
                          )}
                        </span>
                        <span className="text-[#ab9a86]">
                          Prescrito:{' '}
                          <strong className="text-[#d9ac3c]">
                            {formatVolumeValue(
                              st.totalPrescribedVolumeKg,
                              st.totalPrescribedTons,
                              metricUnit,
                              true
                            )}
                          </strong>
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-[#241312] overflow-hidden border border-[#3b1b18]">
                        <div
                          className="h-full rounded-full transition-all duration-300 bg-gradient-to-r from-[#10b981] to-[#34d399]"
                          style={{ width: `${Math.min(100, st.adherencePct)}%` }}
                        />
                      </div>
                    </div>

                    {/* Metrics Mini Grid */}
                    <div className="grid grid-cols-3 gap-1.5 text-center tabular-nums">
                      <div className="px-2 py-1.5 rounded-lg bg-[#110909] border border-[#3b1b18]">
                        <span className="text-[10px] text-[#ab9a86] block">Séries</span>
                        <strong className="text-xs font-bold text-[#f2e8d2]">
                          {st.totalSetsExecuted}/{st.totalSetsPrescribed}
                        </strong>
                      </div>
                      <div className="px-2 py-1.5 rounded-lg bg-[#110909] border border-[#3b1b18]">
                        <span className="text-[10px] text-[#ab9a86] block">RPE Médio</span>
                        <strong className={`text-xs font-bold ${getRpeColor(st.avgRpe)}`}>
                          {st.avgRpe !== null ? st.avgRpe : '—'}
                        </strong>
                      </div>
                      <div className="px-2 py-1.5 rounded-lg bg-[#110909] border border-[#3b1b18]">
                        <span className="text-[10px] text-[#ab9a86] block">
                          {st.sbdTotal > 0 ? 'Total SBD' : 'Semanas'}
                        </span>
                        <strong className="text-xs font-bold text-[#d9ac3c]">
                          {st.sbdTotal > 0
                            ? `${st.sbdTotal} kg`
                            : `${st.finishedWeeksCount}/${st.weeks.length}`}
                        </strong>
                      </div>
                    </div>

                    {/* Action Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => selectStudentAndScroll(st.studentId)}
                        className="min-h-[36px] flex-1 px-3 py-1.5 rounded-xl bg-[#d9ac3c]/15 border border-[#d9ac3c]/50 hover:bg-[#d9ac3c] hover:text-black text-[#d9ac3c] text-xs font-bold cursor-pointer transition-colors"
                      >
                        Detalhar Resultados
                      </button>
                      {onSelectStudent && (
                        <>
                          <button
                            type="button"
                            onClick={() => onSelectStudent(st.studentId, 'per')}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#f2e8d2] cursor-pointer"
                          >
                            Treinos
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectStudent(st.studentId, 'evol')}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#f2e8d2] cursor-pointer"
                          >
                            Evolução
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}

              {sortedAthleteScorecards.length === 0 && (
                <div className="md:col-span-2 p-6 rounded-xl bg-[#160d0d] border border-[#3b1b18] text-center text-xs text-[#ab9a86]">
                  Nenhum aluno encontrado para os filtros aplicados.
                </div>
              )}
            </div>
          ) : (
            /* Clan Weekly Summary */
            <div className="overflow-x-auto rounded-xl border border-[#3b1b18]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#211312] text-[#ab9a86] font-semibold uppercase text-[10px] tracking-wider border-b border-[#3b1b18]">
                  <tr>
                    <th className="p-3">Semana</th>
                    <th className="p-3">Atletas</th>
                    <th className="p-3 text-right">Média Prescrita</th>
                    <th className="p-3 text-right">Média Realizada</th>
                    <th className="p-3 text-right">Adesão</th>
                    <th className="p-3 text-right">RPE Médio</th>
                    <th className="p-3 text-right">WoW</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#3b1b18] tabular-nums">
                  {clanAggregate.weeklyAveragePoints.map((p, i) => {
                    const prevP = i > 0 ? clanAggregate.weeklyAveragePoints[i - 1] : null;
                    const wowDiff =
                      prevP && prevP.avgPrescribedKg > 0
                        ? Math.round(
                            ((p.avgPrescribedKg - prevP.avgPrescribedKg) / prevP.avgPrescribedKg) *
                              100
                          )
                        : null;
                    const adherence =
                      p.avgPrescribedKg > 0
                        ? Math.min(100, Math.round((p.avgExecutedKg / p.avgPrescribedKg) * 100))
                        : 0;

                    return (
                      <tr key={p.weekIndex} className="hover:bg-[#211312]/60 transition-colors">
                        <td className="p-3 font-semibold text-[#f2e8d2]">
                          Semana {p.weekIndex + 1}
                        </td>
                        <td className="p-3 text-[#ab9a86]">{p.athletesCount} atleta(s)</td>
                        <td className="p-3 text-right font-bold text-[#d9ac3c]">
                          {p.avgPrescribedKg.toLocaleString('pt-BR')} kg{' '}
                          <span className="text-[10px] text-[#ab9a86]">({p.avgPrescribedTons} t)</span>
                        </td>
                        <td className="p-3 text-right font-bold text-[#10b981]">
                          {p.avgExecutedKg.toLocaleString('pt-BR')} kg{' '}
                          <span className="text-[10px] text-[#ab9a86]">({p.avgExecutedTons} t)</span>
                        </td>
                        <td className={`p-3 text-right font-bold ${getAdherenceColor(adherence)}`}>
                          {adherence}%
                        </td>
                        <td className={`p-3 text-right font-bold ${getRpeColor(p.avgRpe)}`}>
                          {p.avgRpe !== null ? p.avgRpe : '—'}
                        </td>
                        <td className="p-3 text-right">
                          {wowDiff === null ? (
                            <span className="text-[#ab9a86]">—</span>
                          ) : wowDiff > 0 ? (
                            <span className="text-[#10b981] font-semibold inline-flex items-center gap-0.5">
                              <ArrowUpRight className="w-3 h-3" />+{wowDiff}%
                            </span>
                          ) : wowDiff < 0 ? (
                            <span className="text-[#f43f5e] font-semibold inline-flex items-center gap-0.5">
                              <ArrowDownRight className="w-3 h-3" />
                              {wowDiff}%
                            </span>
                          ) : (
                            <span className="text-[#ab9a86]">0%</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* SINGLE STUDENT MODE: Rich 3-Tab Coach Performance Dossier */
        <div className="pt-3 border-t border-[#3b1b18] space-y-3.5 animate-fade-in">
          {/* 1RM Snapshot Strip when available */}
          {singleStudent.sbdTotal > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center tabular-nums">
              {(['Agachamento', 'Supino', 'Terra'] as const).map((lift) => (
                <div
                  key={lift}
                  className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]"
                >
                  <span className="text-[10px] text-[#ab9a86] block truncate">{lift}</span>
                  <strong className="font-cinzel text-sm sm:text-base font-bold text-[#f2e8d2]">
                    {singleStudent.rm[lift] || 0} kg
                  </strong>
                </div>
              ))}
              <div className="p-2.5 rounded-xl bg-[#2a2008]/60 border border-[#d9ac3c]/50">
                <span className="text-[10px] text-[#d9ac3c] block truncate">Total SBD</span>
                <strong className="font-cinzel text-sm sm:text-base font-bold text-[#d9ac3c]">
                  {singleStudent.sbdTotal} kg
                </strong>
              </div>
            </div>
          )}

          {/* Student Detail Sub-Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#110909] border border-[#3b1b18]">
            <button
              type="button"
              onClick={() => setStudentDetailTab('weeks')}
              className={`min-h-[40px] px-1.5 sm:px-2 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 cursor-pointer transition-all min-w-0 ${
                studentDetailTab === 'weeks'
                  ? 'bg-[#d9ac3c] text-black shadow'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0 hidden sm:block" />
              <span className="truncate">Semanas ({singleStudent.weeks.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setStudentDetailTab('exercises')}
              className={`min-h-[40px] px-1.5 sm:px-2 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 cursor-pointer transition-all min-w-0 ${
                studentDetailTab === 'exercises'
                  ? 'bg-[#d9ac3c] text-black shadow'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              <Dumbbell className="w-3.5 h-3.5 shrink-0 hidden sm:block" />
              <span className="truncate">Exercícios ({singleStudent.exerciseBreakdown.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setStudentDetailTab('muscles')}
              className={`min-h-[40px] px-1.5 sm:px-2 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 cursor-pointer transition-all min-w-0 ${
                studentDetailTab === 'muscles'
                  ? 'bg-[#d9ac3c] text-black shadow'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              <Activity className="w-3.5 h-3.5 shrink-0 hidden sm:block" />
              <span className="truncate">Grupos ({singleStudent.muscleGroupVolume.length})</span>
            </button>
          </div>

          {/* TAB 1: Expandable Week-by-Week Breakdown */}
          {studentDetailTab === 'weeks' && (
            <div className="space-y-2.5">
              {singleStudent.weeks.length === 0 ? (
                <div className="p-6 rounded-xl bg-[#160d0d] border border-[#3b1b18] text-center text-xs text-[#ab9a86]">
                  Nenhuma semana prescrita para este aluno ainda.
                </div>
              ) : (
                singleStudent.weeks.map((w, i) => {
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
                      ? Math.min(100, Math.round((w.executedVolumeKg / w.prescribedVolumeKg) * 100))
                      : 0;
                  const isWeekExpanded = expandedWeekIdx === w.weekIndex;
                  const phaseColor = PHASE_COLORS[w.phase] || '#d9ac3c';

                  return (
                    <div
                      key={w.weekIndex}
                      className="rounded-xl bg-[#160d0d] border border-[#3b1b18] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedWeekIdx(isWeekExpanded ? null : w.weekIndex)
                        }
                        className="w-full p-3.5 text-left hover:bg-[#1f1211] transition-colors cursor-pointer space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <strong className="font-cinzel text-sm font-bold text-[#f2e8d2]">
                              Semana {w.weekIndex + 1}
                            </strong>
                            <span
                              className="px-2 py-0.5 rounded-full text-[10px] font-bold border"
                              style={{
                                color: phaseColor,
                                borderColor: `${phaseColor}44`,
                                backgroundColor: `${phaseColor}15`,
                              }}
                            >
                              {w.phase} · {w.intensityPct}%
                            </span>
                            {w.isFinished ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] bg-[#10b981]/20 text-[#10b981] border border-[#10b981]/40 font-semibold">
                                Concluída
                              </span>
                            ) : w.isPublished ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] bg-[#d9ac3c]/20 text-[#d9ac3c] border border-[#d9ac3c]/40 font-semibold">
                                Liberada
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] bg-[#211312] text-[#ab9a86] border border-[#3b1b18]">
                                Rascunho
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 text-xs tabular-nums">
                            <span className={`font-bold ${getAdherenceColor(adherence)}`}>
                              {adherence}% adesão
                            </span>
                            {isWeekExpanded ? (
                              <ChevronUp className="w-4 h-4 text-[#d9ac3c]" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-[#ab9a86]" />
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
                          <div>
                            <span className="text-[10px] text-[#ab9a86] block">Prescrito</span>
                            <strong className="text-[#d9ac3c]">
                              {formatVolumeValue(
                                w.prescribedVolumeKg,
                                w.prescribedTons,
                                metricUnit
                              )}
                            </strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-[#ab9a86] block">Realizado</span>
                            <strong className="text-[#10b981]">
                              {formatVolumeValue(w.executedVolumeKg, w.executedTons, metricUnit)}
                            </strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-[#ab9a86] block">Séries / Treinos</span>
                            <strong className="text-[#f2e8d2]">
                              {w.executedSetsCount}/{w.setsCount} séries
                              {w.totalTabsCount > 0
                                ? ` · ${w.completedTabsCount}/${w.totalTabsCount} tr`
                                : ''}
                            </strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-[#ab9a86] block">RPE / WoW</span>
                            <span className="font-bold">
                              <span className={getRpeColor(w.avgRpe)}>
                                {w.avgRpe !== null ? `RPE ${w.avgRpe}` : 'RPE —'}
                              </span>
                              {wowDiff !== null && (
                                <span
                                  className={`ml-1.5 text-[11px] ${
                                    wowDiff > 0
                                      ? 'text-[#10b981]'
                                      : wowDiff < 0
                                      ? 'text-[#f43f5e]'
                                      : 'text-[#ab9a86]'
                                  }`}
                                >
                                  ({wowDiff > 0 ? `+${wowDiff}%` : `${wowDiff}%`})
                                </span>
                              )}
                            </span>
                          </div>
                        </div>

                        <div className="w-full h-1.5 rounded-full bg-[#241312] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#10b981] to-[#34d399]"
                            style={{ width: `${Math.min(100, adherence)}%` }}
                          />
                        </div>
                      </button>

                      {/* Expanded Exercise List for that Week */}
                      {isWeekExpanded && (
                        <div className="px-3.5 pb-3.5 pt-2 border-t border-[#3b1b18] bg-[#120909] space-y-2 animate-fade-in">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#ab9a86] block">
                            Exercícios da Semana {w.weekIndex + 1} ({w.exercises.length})
                          </span>
                          {w.exercises.length === 0 ? (
                            <p className="text-xs text-[#ab9a86]">
                              Nenhum exercício de carga prescrito nesta semana.
                            </p>
                          ) : (
                            <div className="divide-y divide-[#3b1b18]/60">
                              {w.exercises.map((ex, exIdx) => (
                                <div
                                  key={`${ex.name}-${exIdx}`}
                                  className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs tabular-nums"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <strong className="text-[#f2e8d2] truncate">
                                        {ex.name}
                                      </strong>
                                      <span className="px-1.5 py-0.5 rounded bg-[#211312] border border-[#3b1b18] text-[10px] text-[#ab9a86] shrink-0">
                                        {ex.muscleGroup}
                                      </span>
                                    </div>
                                    <span className="text-[11px] text-[#ab9a86]">
                                      {ex.setsExecuted}/{ex.setsPrescribed} séries × {ex.reps} reps @{' '}
                                      <strong className="text-[#d9ac3c]">{ex.load} kg</strong>
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-3 shrink-0">
                                    <span className="text-[#10b981] font-bold">
                                      {ex.executedVolumeKg.toLocaleString('pt-BR')} /{' '}
                                      <span className="text-[#ab9a86] font-normal">
                                        {ex.prescribedVolumeKg.toLocaleString('pt-BR')} kg
                                      </span>
                                    </span>
                                    {ex.avgRpe !== null && (
                                      <span
                                        className={`px-1.5 py-0.5 rounded bg-[#211312] border border-[#3b1b18] text-[10px] font-bold ${getRpeColor(
                                          ex.avgRpe
                                        )}`}
                                      >
                                        RPE {ex.avgRpe}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 2: Per-Exercise Breakdown */}
          {studentDetailTab === 'exercises' && (
            <div className="space-y-2">
              {singleStudent.exerciseBreakdown.length === 0 ? (
                <div className="p-6 rounded-xl bg-[#160d0d] border border-[#3b1b18] text-center text-xs text-[#ab9a86]">
                  Nenhum exercício de força prescrito neste ciclo.
                </div>
              ) : (
                singleStudent.exerciseBreakdown.map((ex) => (
                  <div
                    key={ex.name}
                    className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-2 tabular-nums"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <strong className="text-xs sm:text-sm font-bold text-[#f2e8d2] truncate">
                          {ex.name}
                        </strong>
                        <span className="px-1.5 py-0.5 rounded bg-[#211312] border border-[#3b1b18] text-[10px] text-[#ab9a86] shrink-0">
                          {ex.muscleGroup}
                        </span>
                      </div>
                      <span className={`text-xs font-bold ${getAdherenceColor(ex.adherencePct)}`}>
                        {ex.adherencePct}% adesão
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div>
                        <span className="text-[10px] text-[#ab9a86] block">Carga Máx / e1RM</span>
                        <strong className="text-[#d9ac3c]">
                          {ex.maxLoadKg} kg
                          {ex.bestE1rmKg > ex.maxLoadKg ? ` (1RM ${ex.bestE1rmKg} kg)` : ''}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-[#ab9a86] block">Vol. Realizado</span>
                        <strong className="text-[#10b981]">
                          {ex.executedVolumeKg.toLocaleString('pt-BR')} kg
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-[#ab9a86] block">Vol. Prescrito</span>
                        <strong className="text-[#f2e8d2]">
                          {ex.prescribedVolumeKg.toLocaleString('pt-BR')} kg
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-[#ab9a86] block">Séries / RPE</span>
                        <strong className="text-[#f2e8d2]">
                          {ex.setsExecuted}/{ex.setsPrescribed}
                          {ex.avgRpe !== null ? (
                            <span className={`ml-1.5 ${getRpeColor(ex.avgRpe)}`}>
                              · RPE {ex.avgRpe}
                            </span>
                          ) : (
                            ''
                          )}
                        </strong>
                      </div>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-[#241312] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#d9ac3c] to-[#10b981]"
                        style={{ width: `${Math.min(100, ex.adherencePct)}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: Muscle Group Volume Distribution */}
          {studentDetailTab === 'muscles' && (
            <div className="space-y-2.5">
              {singleStudent.muscleGroupVolume.length === 0 ? (
                <div className="p-6 rounded-xl bg-[#160d0d] border border-[#3b1b18] text-center text-xs text-[#ab9a86]">
                  Sem grupos musculares calculados para este ciclo.
                </div>
              ) : (
                singleStudent.muscleGroupVolume.map((grp) => {
                  const sharePct =
                    singleStudent.totalPrescribedVolumeKg > 0
                      ? Math.round(
                          (grp.prescribedVolumeKg / singleStudent.totalPrescribedVolumeKg) * 100
                        )
                      : 0;
                  return (
                    <div
                      key={grp.group}
                      className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-1.5 tabular-nums"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <strong className="font-bold text-[#f2e8d2]">{grp.group}</strong>
                          <span className="px-1.5 py-0.5 rounded bg-[#211312] border border-[#3b1b18] text-[10px] text-[#d9ac3c] font-bold">
                            {sharePct}% do volume
                          </span>
                        </div>
                        <span className={`font-bold ${getAdherenceColor(grp.adherencePct)}`}>
                          {grp.adherencePct}% adesão
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-[#ab9a86]">
                        <span>
                          Realizado:{' '}
                          <strong className="text-[#10b981]">
                            {grp.executedVolumeKg.toLocaleString('pt-BR')} kg
                          </strong>{' '}
                          / Prescrito:{' '}
                          <strong className="text-[#d9ac3c]">
                            {grp.prescribedVolumeKg.toLocaleString('pt-BR')} kg
                          </strong>
                        </span>
                        <span>
                          {grp.setsExecuted}/{grp.setsPrescribed} séries
                        </span>
                      </div>

                      <div className="w-full h-2 rounded-full bg-[#241312] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#10b981] to-[#34d399]"
                          style={{ width: `${Math.min(100, grp.adherencePct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
