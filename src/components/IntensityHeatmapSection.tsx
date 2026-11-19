import React, { useMemo, useState, useRef, useEffect } from 'react';
import * as d3 from 'd3';
import { Student } from '../types';
import { formatDateBR, iso } from '../utils/calc';
import { extractUnifiedExerciseSessions } from '../utils/performance';
import { Calendar, Flame, ChevronLeft, ChevronRight, Info } from 'lucide-react';

interface IntensityHeatmapSectionProps {
  student: Student;
}

export const IntensityHeatmapSection: React.FC<IntensityHeatmapSectionProps> = ({ student }) => {
  const [targetDate, setTargetDate] = useState<Date>(() => new Date());
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoveredDay, setHoveredDay] = useState<{
    dateStr: string;
    avgRpe: number | null;
    exercisesCount: number;
    tonnage: number;
    hasWorkout: boolean;
  } | null>(null);

  const year = targetDate.getFullYear();
  const month = targetDate.getMonth(); // 0-indexed

  // Month navigation
  const handlePrevMonth = () => {
    setTargetDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    setTargetDate(new Date(year, month + 1, 1));
  };

  // Aggregate student training sessions by calendar date (YYYY-MM-DD)
  const dailyMap = useMemo(() => {
    const unified = extractUnifiedExerciseSessions(student, []);
    const map = new Map<
      string,
      {
        rpeValues: number[];
        exercisesCount: number;
        tonnage: number;
      }
    >();

    unified.forEach((sess) => {
      if (!sess.dateISO) return;
      const dStr = sess.dateISO.slice(0, 10);
      let entry = map.get(dStr);
      if (!entry) {
        entry = { rpeValues: [], exercisesCount: 0, tonnage: 0 };
        map.set(dStr, entry);
      }
      entry.exercisesCount += 1;
      entry.tonnage += sess.tonnageKg || 0;
      if (sess.avgRpe !== null && sess.avgRpe > 0) {
        entry.rpeValues.push(sess.avgRpe);
      }
    });

    // Also check student.activityDates
    (student.activityDates || []).forEach((dStr) => {
      const clean = dStr.slice(0, 10);
      if (!map.has(clean)) {
        map.set(clean, { rpeValues: [], exercisesCount: 1, tonnage: 0 });
      }
    });

    return map;
  }, [student]);

  // D3 color scale for RPE (6 to 10 mapped via d3.interpolateYlOrRd or custom Viking gold-to-red)
  const rpeColorScale = useMemo(() => {
    return d3
      .scaleSequential()
      .domain([6, 10])
      .clamp(true)
      .interpolator(d3.interpolateRgbBasis(['#1a100e', '#34d399', '#facc15', '#f97316', '#ef4444']));
  }, []);

  // Days in month calculation
  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);
    const daysInMonth = lastDayOfMonth.getDate();
    const startingDayOfWeek = firstDayOfMonth.getDay(); // 0 (Sun) to 6 (Sat)

    const days: {
      dateStr: string;
      dayNum: number;
      isCurrentMonth: boolean;
      avgRpe: number | null;
      exercisesCount: number;
      tonnage: number;
      hasWorkout: boolean;
    }[] = [];

    // Padding days from previous month to align grid (Sunday start)
    for (let i = 0; i < startingDayOfWeek; i++) {
      const prevDate = new Date(year, month, 1 - (startingDayOfWeek - i));
      const dateStr = prevDate.toISOString().slice(0, 10);
      days.push({
        dateStr,
        dayNum: prevDate.getDate(),
        isCurrentMonth: false,
        avgRpe: null,
        exercisesCount: 0,
        tonnage: 0,
        hasWorkout: false,
      });
    }

    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(year, month, d);
      const dateStr = dt.toISOString().slice(0, 10);
      const record = dailyMap.get(dateStr);
      let avgRpe: number | null = null;
      if (record && record.rpeValues.length > 0) {
        avgRpe = Math.round((record.rpeValues.reduce((a, b) => a + b, 0) / record.rpeValues.length) * 10) / 10;
      }

      days.push({
        dateStr,
        dayNum: d,
        isCurrentMonth: true,
        avgRpe,
        exercisesCount: record?.exercisesCount || 0,
        tonnage: record?.tonnage || 0,
        hasWorkout: Boolean(record),
      });
    }

    return days;
  }, [year, month, dailyMap]);

  const monthNames = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];

  const weekDayLabels = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

  return (
    <div className="card-viking p-4 sm:p-5 space-y-4 border-[#d9ac3c]/50">
      {/* Header & Month Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
        <div className="flex items-center gap-2.5">
          <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40 shrink-0">
            <Calendar className="w-5 h-5" />
          </span>
          <div>
            <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
              Mapa de Calor de Intensidade (RPE)
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Frequência mensal de treinos colorida com base na média de RPE registrada via D3.js.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handlePrevMonth}
            className="p-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] cursor-pointer"
            title="Mês anterior"
            aria-label="Mês anterior"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-cinzel text-sm font-bold text-[#f2e8d2] min-w-[130px] text-center">
            {monthNames[month]} {year}
          </span>
          <button
            type="button"
            onClick={handleNextMonth}
            className="p-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] cursor-pointer"
            title="Próximo mês"
            aria-label="Próximo mês"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Weekday Header Row */}
      <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-[#ab9a86] uppercase tracking-wider">
        {weekDayLabels.map((wd) => (
          <div key={wd} className="py-1">
            {wd}
          </div>
        ))}
      </div>

      {/* Calendar Grid */}
      <div className="grid grid-cols-7 gap-1.5">
        {calendarDays.map((day, idx) => {
          const hasData = day.hasWorkout;
          const bgCol = hasData
            ? day.avgRpe !== null
              ? rpeColorScale(day.avgRpe)
              : '#d9ac3c'
            : '#150c0c';

          return (
            <div
              key={`${day.dateStr}-${idx}`}
              onMouseEnter={() => setHoveredDay(day)}
              onMouseLeave={() => setHoveredDay(null)}
              style={{ backgroundColor: bgCol }}
              className={`min-h-[52px] sm:min-h-[64px] rounded-xl border p-1.5 flex flex-col justify-between transition-all select-none ${
                day.isCurrentMonth
                  ? hasData
                    ? 'border-[#d9ac3c]/70 shadow-sm cursor-pointer'
                    : 'border-[#3b1b18] bg-[#150c0c] text-[#ab9a86]'
                  : 'border-[#3b1b18]/40 bg-[#0d0707] opacity-40 text-[#ab9a86]/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-xs font-bold tabular-nums ${
                    hasData ? 'text-black font-extrabold' : 'text-[#f2e8d2]'
                  }`}
                >
                  {day.dayNum}
                </span>
                {hasData && (
                  <span className="w-2 h-2 rounded-full bg-black/60 shadow-xs" title="Treino realizado" />
                )}
              </div>

              {hasData && (
                <div className="text-[10px] font-bold text-black/90 truncate tabular-nums">
                  {day.avgRpe !== null ? `RPE ${day.avgRpe}` : `${day.exercisesCount} ex.`}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Hover Tooltip Info Bar */}
      <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] flex items-center justify-between gap-3 text-xs tabular-nums">
        <div className="flex items-center gap-2 min-w-0">
          <Info className="w-4 h-4 text-[#d9ac3c] shrink-0" />
          <span className="text-[#ab9a86] truncate">
            {hoveredDay ? (
              <>
                <strong className="text-[#f2e8d2]">{formatDateBR(hoveredDay.dateStr)}</strong>:{' '}
                {hoveredDay.hasWorkout
                  ? `${hoveredDay.exercisesCount} exercício(s) · Média RPE ${hoveredDay.avgRpe ?? 'N/A'} · Volume ${hoveredDay.tonnage} kg`
                  : 'Nenhum treino registrado neste dia.'}
              </>
            ) : (
              'Passe o mouse sobre um dia para ver os detalhes da sessão.'
            )}
          </span>
        </div>
      </div>

      {/* RPE Color Gradient Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#ab9a86]">
        <span>Legenda RPE:</span>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded-sm bg-[#34d399]" /> 6-7 (Moderado)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded-sm bg-[#facc15]" /> 8 (Forte)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded-sm bg-[#f97316]" /> 9 (Muito Forte)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded-sm bg-[#ef4444]" /> 10 (Máx/Falha)
          </span>
        </div>
      </div>
    </div>
  );
};
