import { TeamStore, Student, ExerciseLibraryItem, UserSession, WorkoutTemplate } from '../types';
import { e1, iso, uid, hashPassword, genWeeks, COACH_HASH, isPowerliftingExercise } from './calc';
import { doc, setDoc, onSnapshot } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

const STORAGE_KEY = 'teamjohn_v1';
const SESSION_KEY = 'teamjohn_v1_s';
const COLLAPSED_KEY = 'teamjohn_v1_c';

export const DEFAULT_LIBRARY: ExerciseLibraryItem[] = [
  // Pernas (Agachamento & Variações Powerlifting + Acessórios)
  { n: 'Agachamento', g: 'Pernas', methodOptions: ['Tradicional', 'Top Set + Back-off', 'Wave Loading', 'Cluster Set', 'Tempo Controlado', 'Pausa Isométrica', 'AMRAP'] },
  { n: 'Squat Low Bar', g: 'Pernas', methodOptions: ['Tradicional', 'Top Set + Back-off', 'Wave Loading', 'Cluster Set', 'AMRAP'] },
  { n: 'Squat High Bar', g: 'Pernas', methodOptions: ['Tradicional', 'Top Set + Back-off', 'Tempo Controlado', 'Pausa Isométrica', 'AMRAP'] },
  { n: 'Squat Safety Bar (SSB)', g: 'Pernas', methodOptions: ['Tradicional', 'Tempo Controlado', 'Pausa Isométrica', 'Cluster Set'] },
  { n: 'Pause Squat', g: 'Pernas', defaultMethod: 'Pausa Isométrica', methodOptions: ['Pausa Isométrica', 'Tradicional', 'Top Set + Back-off'] },
  { n: 'Pin Squat', g: 'Pernas', defaultMethod: 'Pausa Isométrica', methodOptions: ['Pausa Isométrica', 'Cluster Set', 'Tradicional'] },
  { n: 'Box Squat', g: 'Pernas', methodOptions: ['Tradicional', 'Pausa Isométrica', 'Wave Loading', 'Cluster Set'] },
  { n: 'Tempo Squat (3-1-0)', g: 'Pernas', defaultMethod: 'Tempo Controlado', methodOptions: ['Tempo Controlado', 'Pausa Isométrica', 'Tradicional'] },
  { n: 'Agachamento frontal', g: 'Pernas', methodOptions: ['Tradicional', 'Cluster Set', 'Tempo Controlado', 'Pausa Isométrica'] },
  { n: 'Leg press', g: 'Pernas', methodOptions: ['Tradicional', 'Drop Set', 'Cluster Set', 'Rest-Pause', 'Myo-Reps', 'Bi-Set / Super-Set'] },
  { n: 'Cadeira extensora', g: 'Pernas', methodOptions: ['Tradicional', 'Drop Set', 'Rest-Pause', 'Myo-Reps', 'Pré-Exaustão', 'Bi-Set / Super-Set', 'Pausa Isométrica'] },
  { n: 'Mesa flexora', g: 'Pernas', methodOptions: ['Tradicional', 'Drop Set', 'Rest-Pause', 'Myo-Reps', 'Bi-Set / Super-Set', 'Tempo Controlado'] },
  { n: 'Afundo', g: 'Pernas', methodOptions: ['Tradicional', 'Drop Set', 'Bi-Set / Super-Set', 'Tempo Controlado'] },
  // Peito (Supino & Variações Powerlifting + Acessórios)
  { n: 'Supino', g: 'Peito', methodOptions: ['Tradicional', 'Top Set + Back-off', 'Wave Loading', 'Cluster Set', 'Pausa Isométrica', 'AMRAP'] },
  { n: 'Supino Pausa (Competição)', g: 'Peito', defaultMethod: 'Pausa Isométrica', methodOptions: ['Pausa Isométrica', 'Top Set + Back-off', 'Tradicional'] },
  { n: 'Supino Pegada Fechada', g: 'Peito', methodOptions: ['Tradicional', 'Top Set + Back-off', 'Tempo Controlado', 'Cluster Set'] },
  { n: 'Spotto Press', g: 'Peito', defaultMethod: 'Pausa Isométrica', methodOptions: ['Pausa Isométrica', 'Tempo Controlado', 'Tradicional'] },
  { n: 'Board Press', g: 'Peito', methodOptions: ['Tradicional', 'Cluster Set', 'Top Set + Back-off'] },
  { n: 'Supino inclinado', g: 'Peito', methodOptions: ['Tradicional', 'Drop Set', 'Cluster Set', 'Rest-Pause', 'Bi-Set / Super-Set', 'Tempo Controlado'] },
  { n: 'Crucifixo', g: 'Peito', methodOptions: ['Tradicional', 'Drop Set', 'Pré-Exaustão', 'Bi-Set / Super-Set', 'Myo-Reps', 'Tempo Controlado'] },
  { n: 'Flexão', g: 'Peito', methodOptions: ['Tradicional', 'AMRAP', 'Bi-Set / Super-Set', 'Tempo Controlado'] },
  // Costas (Terra / Deadlift & Variações Powerlifting + Acessórios)
  { n: 'Terra', g: 'Costas', methodOptions: ['Tradicional', 'Top Set + Back-off', 'Cluster Set', 'Wave Loading', 'AMRAP'] },
  { n: 'Deadlift Convencional', g: 'Costas', methodOptions: ['Tradicional', 'Top Set + Back-off', 'Cluster Set', 'AMRAP'] },
  { n: 'Deadlift Sumô', g: 'Costas', methodOptions: ['Tradicional', 'Top Set + Back-off', 'Cluster Set', 'Pausa Isométrica'] },
  { n: 'Deficit Deadlift', g: 'Costas', methodOptions: ['Tradicional', 'Tempo Controlado', 'Cluster Set'] },
  { n: 'Block Pull / Rack Pull', g: 'Costas', methodOptions: ['Tradicional', 'Cluster Set', 'Top Set + Back-off'] },
  { n: 'Paused Deadlift', g: 'Costas', defaultMethod: 'Pausa Isométrica', methodOptions: ['Pausa Isométrica', 'Tempo Controlado', 'Tradicional'] },
  { n: 'Levantamento terra romeno', g: 'Costas', methodOptions: ['Tradicional', 'Tempo Controlado', 'Top Set + Back-off', 'Bi-Set / Super-Set'] },
  { n: 'Stiff / RDL', g: 'Costas', methodOptions: ['Tradicional', 'Tempo Controlado', 'Drop Set', 'Bi-Set / Super-Set'] },
  { n: 'Remada curvada', g: 'Costas', methodOptions: ['Tradicional', 'Drop Set', 'Cluster Set', 'Rest-Pause', 'Bi-Set / Super-Set'] },
  { n: 'Puxada frontal', g: 'Costas', methodOptions: ['Tradicional', 'Drop Set', 'Rest-Pause', 'Myo-Reps', 'Bi-Set / Super-Set'] },
  { n: 'Barra fixa', g: 'Costas', methodOptions: ['Tradicional', 'AMRAP', 'Cluster Set', 'Rest-Pause', 'Tempo Controlado'] },
  // Ombros
  { n: 'Desenvolvimento', g: 'Ombros', methodOptions: ['Tradicional', 'Top Set + Back-off', 'Cluster Set', 'Drop Set', 'Rest-Pause', 'Bi-Set / Super-Set'] },
  { n: 'Elevação lateral', g: 'Ombros', methodOptions: ['Tradicional', 'Drop Set', 'Myo-Reps', 'Rest-Pause', 'Bi-Set / Super-Set', 'Tri-Set', 'Pré-Exaustão'] },
  // Braços
  { n: 'Rosca direta', g: 'Braços', methodOptions: ['Tradicional', 'Drop Set', 'Cluster Set', 'Bi-Set / Super-Set', 'Rest-Pause', 'Myo-Reps'] },
  { n: 'Tríceps corda', g: 'Braços', methodOptions: ['Tradicional', 'Drop Set', 'Cluster Set', 'Bi-Set / Super-Set', 'Rest-Pause', 'Myo-Reps', 'Tri-Set'] },
  // Core
  { n: 'Prancha', g: 'Core', methodOptions: ['Tradicional', 'Pausa Isométrica', 'Bi-Set / Super-Set'] },
  { n: 'Abdominal', g: 'Core', methodOptions: ['Tradicional', 'Bi-Set / Super-Set', 'Tri-Set', 'AMRAP'] },
  // Cardio
  { n: 'Corrida', g: 'Cardio', methodOptions: ['Tradicional', 'AMRAP'] },
  { n: 'Bike', g: 'Cardio', methodOptions: ['Tradicional', 'AMRAP'] },
];

export const DEFAULT_TEMPLATES: WorkoutTemplate[] = [
  {
    id: 'tpl_pwr_base_4w',
    name: 'Powerlifting SBD · Base 4 Semanas',
    description:
      'Estrutura clássica 3x/semana (A/B/C) com progressão linear de %1RM, variações técnicas e acessórios com Drop Set, Cluster Set e Bi-Set.',
    modality: 'Powerlifting',
    phase: 'Acumulação',
    objective: 'b',
    weeksCount: 4,
    tags: ['Powerlifting', 'SBD', '4 Semanas', 'Acumulação'],
    createdAt: '2026-01-10',
    updatedAt: '2026-01-10',
    weeks: genWeeks(4, { Agachamento: 100, Supino: 80, Terra: 120 }),
  },
  {
    id: 'tpl_hip_abc_4w',
    name: 'Hipertrofia Clássica ABC · 4 Semanas',
    description:
      'Divisão Push / Pull / Legs com técnicas de densidade metabólica (Drop Set, Rest-Pause, Myo-Reps e Bi-Set) e RPE progressivo.',
    modality: 'Hipertrofia',
    phase: 'Acumulação',
    objective: 'b',
    weeksCount: 4,
    tags: ['Hipertrofia', 'ABC', 'Metodologias'],
    createdAt: '2026-01-10',
    updatedAt: '2026-01-10',
    weeks: [0, 1, 2, 3].map((idx) => {
      const isDeload = idx === 3;
      const ph = isDeload ? 'Deload' : idx === 2 ? 'Intensificação' : 'Acumulação';
      const basePct = isDeload ? 60 : 68 + idx * 4;
      const baseRpe = isDeload ? 6.5 : 7.5 + idx * 0.5;
      return {
        ph,
        p: basePct,
        r: baseRpe,
        tr: ['A', 'B', 'C'],
        notes: {
          A: isDeload ? 'Deload técnico: reduzir volume pela metade.' : 'Foco em tensão mecânica no peito/ombro/tríceps.',
          B: 'Costas e bíceps com controle excêntrico.',
          C: 'Membros inferiores completos com amplitude total.',
        },
        ex: [
          {
            d: 'A',
            n: 'Supino inclinado',
            sr: isDeload ? '2x10' : '4x10',
            p: 0,
            k: isDeload ? 40 : 55 + idx * 2.5,
            r: baseRpe,
            wu: 1,
            method: 'Tradicional',
            progression: 'Ao bater 4×10 com RPE ≤ 8.5, aumente +2.5 kg.',
          },
          {
            d: 'A',
            n: 'Crucifixo',
            sr: isDeload ? '2x12' : '3x12',
            p: 0,
            k: isDeload ? 12 : 16,
            r: baseRpe,
            wu: 0,
            method: 'Rest-Pause',
            methodDetail: 'Última série até RPE 9, pausar 15s e completar +2 mini-séries.',
          },
          {
            d: 'A',
            n: 'Elevação lateral',
            sr: isDeload ? '2x15' : '4x15',
            p: 0,
            k: isDeload ? 8 : 12,
            r: baseRpe + 0.5,
            wu: 0,
            method: 'Myo-Reps',
            methodDetail: 'Ativação 15 reps + 3 mini-blocos de 4 reps com 15s de pausa.',
          },
          {
            d: 'A',
            n: 'Tríceps corda',
            sr: isDeload ? '2x12' : '3x12',
            p: 0,
            k: isDeload ? 18 : 25,
            r: baseRpe + 0.5,
            wu: 0,
            method: 'Drop Set',
            methodDetail: 'Última série com 2 reduções de -20% na carga sem descanso.',
          },
          {
            d: 'B',
            n: 'Puxada frontal',
            sr: isDeload ? '2x10' : '4x10',
            p: 0,
            k: isDeload ? 45 : 60 + idx * 2.5,
            r: baseRpe,
            wu: 1,
            method: 'Tradicional',
          },
          {
            d: 'B',
            n: 'Remada curvada',
            sr: isDeload ? '2x10' : '4x10',
            p: 0,
            k: isDeload ? 45 : 65 + idx * 2.5,
            r: baseRpe,
            wu: 0,
            method: 'Cluster Set',
            methodDetail: 'Blocos de 4+3+3 reps com 15s de pausa intra-série.',
          },
          {
            d: 'B',
            n: 'Rosca direta',
            sr: isDeload ? '2x12' : '3x12',
            p: 0,
            k: isDeload ? 18 : 25,
            r: baseRpe + 0.5,
            wu: 0,
            method: 'Bi-Set / Super-Set',
            methodPair: 'Tríceps corda',
            methodDetail: 'Execução controlada sem balanço de tronco.',
          },
          {
            d: 'C',
            n: 'Leg press',
            sr: isDeload ? '2x10' : '4x12',
            p: 0,
            k: isDeload ? 120 : 180 + idx * 10,
            r: baseRpe,
            wu: 1,
            method: 'Tradicional',
          },
          {
            d: 'C',
            n: 'Cadeira extensora',
            sr: isDeload ? '2x12' : '3x12',
            p: 0,
            k: isDeload ? 35 : 50,
            r: baseRpe + 0.5,
            wu: 0,
            method: 'Drop Set',
            methodDetail: 'Última série com 2 drops de -20% até a falha técnica.',
          },
          {
            d: 'C',
            n: 'Mesa flexora',
            sr: isDeload ? '2x12' : '3x12',
            p: 0,
            k: isDeload ? 30 : 45,
            r: baseRpe,
            wu: 0,
            method: 'Tempo Controlado',
            methodDetail: 'Descida controlada em 3s em todas as repetições.',
          },
        ],
      };
    }),
  },
  {
    id: 'tpl_transicao_deload_2w',
    name: 'Transição & Deload Estruturado · 2 Semanas',
    description:
      'Bloco ideal para períodos de transição entre ciclos ou recuperação ativa pós-campeonato, mantendo padrão técnico com fadiga reduzida.',
    modality: 'Powerlifting',
    phase: 'Deload',
    objective: 'b',
    weeksCount: 2,
    tags: ['Transição', 'Deload', 'Recuperação'],
    createdAt: '2026-01-10',
    updatedAt: '2026-01-10',
    weeks: [0, 1].map((idx) => ({
      ph: 'Deload',
      p: idx === 0 ? 60 : 65,
      r: idx === 0 ? 6 : 6.5,
      tr: ['A', 'B'],
      notes: {
        A: 'Semana de transição: velocidade explosiva na concêntrica, zero falha.',
        B: 'Foco em mobilidade, estabilidade e ritmo técnico limpo.',
      },
      ex: [
        {
          d: 'A',
          n: 'Pause Squat',
          sr: '3x4',
          p: idx === 0 ? 60 : 65,
          k: 0,
          r: 6.5,
          wu: 1,
          method: 'Pausa Isométrica',
          methodDetail: 'Pausa de 2s no fundo mantendo tensão de core.',
        },
        {
          d: 'A',
          n: 'Spotto Press',
          sr: '3x5',
          p: idx === 0 ? 62 : 66,
          k: 0,
          r: 6.5,
          wu: 1,
          method: 'Pausa Isométrica',
          methodDetail: 'Pausa de 2s a 3cm do peito.',
        },
        {
          d: 'B',
          n: 'Paused Deadlift',
          sr: '3x3',
          p: idx === 0 ? 60 : 65,
          k: 0,
          r: 6.5,
          wu: 1,
          method: 'Tempo Controlado',
          methodDetail: 'Pausa logo abaixo do joelho por 2 segundos.',
        },
        {
          d: 'B',
          n: 'Puxada frontal',
          sr: '3x10',
          p: 0,
          k: 45,
          r: 7,
          wu: 0,
          method: 'Tradicional',
        },
      ],
    })),
  },
];

const makeStudent = (
  name: string,
  mod: 'Powerlifting' | 'Hipertrofia' | 'Funcional' | 'Emagrecimento' | 'Crossfit',
  base: [number, number, number], // [Agachamento, Supino, Terra]
  gain: [number, number, number],
  user: string
): Student => {
  const logs: Student['logs'] = [];
  const now = new Date();
  const lifts = ['Agachamento', 'Supino', 'Terra'] as const;

  lifts.forEach((L, j) => {
    for (let i = 0; i < 60; i++) {
      const d = new Date(now.getTime() - (59 - i) * 7 * 864e5);
      const k = Math.round((base[j] + gain[j] * i + ((i * 7) % 5) - 2) / 2.5) * 2.5;
      const r = 3 + (i % 3);
      logs.push({ d: iso(d), l: L, k, r });
    }
  });

  const rm: Record<string, number> = {};
  lifts.forEach((L) => {
    rm[L] = Math.round(Math.max(...logs.filter((x) => x.l === L).map((x) => e1(x.k, x.r))));
  });

  const weeks = genWeeks(8, rm);
  const nowIso = iso(new Date());

  // Mark first 4 weeks as published and populate realistic RPE logs for instant student experience
  weeks.forEach((w, idx) => {
    if (idx < 4) {
      w.pub = new Date(Date.now() - (4 - idx) * 864e5 * 7).toISOString();
    }
    if (idx < 3) {
      w.ex.forEach((x, exIdx) => {
        const numSets = parseInt(x.sr) || 3;
        x.dn = x.dn || {};
        x.rpe = x.rpe || {};
        for (let s = 0; s < numSets; s++) {
          x.dn[`s${s}`] = true;
          // Perceived RPE around prescribed RPE x.r +/- 0.5
          const variance = (s * 0.5) - (exIdx % 2 === 0 ? 0 : 0.5);
          const rpeVal = Math.min(10, Math.max(6.5, (x.r || 8) + variance));
          x.rpe[`s${s}`] = Math.round(rpeVal * 2) / 2;
        }
        x.ku = new Date(Date.now() - (3 - idx) * 864e5 * 7 + (exIdx % 3) * 864e5).toISOString().slice(0, 10);
      });
    }
  });

  // Generate sample bodyweight logs over the last 10 weeks
  const bwLogs: Student['bwLogs'] = [];
  const startBw = mod === 'Powerlifting' ? 82 : 65;
  for (let i = 0; i < 10; i++) {
    const d = new Date(now.getTime() - (9 - i) * 7 * 864e5);
    const varWeight = Math.round((startBw + i * 0.3 + (i % 2 === 0 ? 0.2 : -0.1)) * 10) / 10;
    bwLogs.push({ d: iso(d), bw: varWeight });
  }

  const currentBw = bwLogs[bwLogs.length - 1]?.bw || startBw;

  const rmTargets: Record<string, number> = {};
  lifts.forEach((L) => {
    rmTargets[L] = Math.round(((rm[L] || 80) * 1.1) / 2.5) * 2.5;
  });

  const isRagnar = name.includes('Ragnar');
  const lastWorkoutTime = isRagnar
    ? new Date(Date.now() - 2 * 3600 * 1000).toISOString()
    : new Date(Date.now() - 5 * 864e5).toISOString();
  const lastWorkoutDate = lastWorkoutTime.slice(0, 10);

  return {
    id: uid(),
    name,
    user,
    ph: hashPassword('1234'),
    photo: null,
    mod,
    bw: currentBw,
    bwLogs,
    rm,
    rmTargets,
    rmGoals: {
      Agachamento: { target: rmTargets['Agachamento'] || 135, deadline: new Date(now.getFullYear(), now.getMonth() + 2, 0).toISOString().slice(0, 10), notes: 'Trabalho de estabilidade e base profunda' },
      Supino: { target: rmTargets['Supino'] || 90, deadline: new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10), notes: 'Pausa de 2s no peito' },
      Terra: { target: rmTargets['Terra'] || 155, deadline: new Date(now.getFullYear(), now.getMonth() + 3, 0).toISOString().slice(0, 10), notes: 'Reforço de lockout e pegada' },
    },
    weeks,
    logs,
    techniqueNotes: {
      Agachamento: 'Foco em profundidade abaixo da paralela e bracing abdominal forte.',
      Supino: 'Travar escápulas no banco, peito alto e leg drive firme.',
      Terra: 'Dorsais travadas antes de tirar a barra do chão; manter barra rente à canela.',
      'Tríceps corda': 'Cotovelos fixos ao lado do tronco e extensão completa no final.',
    },
    lastWorkoutTime,
    lastWorkoutDate,
    activityDates: isRagnar
      ? Array.from({ length: 7 }).map((_, idx) =>
          new Date(Date.now() - (6 - idx) * 864e5).toISOString().slice(0, 10)
        )
      : [lastWorkoutDate],
    badges: [],
    ps: nowIso,
    seen: nowIso,
    comps: [
      {
        id: uid(),
        n: 'Campeonato Estadual de Powerlifting',
        d: new Date(Date.now() + 45 * 864e5).toISOString().slice(0, 10),
        l: 'Ginásio Principal, Porto Alegre',
      },
    ],
    goals: [
      {
        id: uid(),
        title: mod === 'Powerlifting' ? 'Bater recorde de 1RM no supino até o fim do mês' : 'Atingir 75kg no Agachamento com técnica sólida',
        term: 'curto',
        type: '1rm',
        targetLift: mod === 'Powerlifting' ? 'Supino' : 'Agachamento',
        startVal: mod === 'Powerlifting' ? 80 : 65,
        currentVal: mod === 'Powerlifting' ? 82.5 : 70,
        targetVal: mod === 'Powerlifting' ? 90 : 75,
        unit: 'kg',
        deadline: new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10),
        createdAt: iso(new Date(now.getTime() - 14 * 864e5)),
        status: 'em_andamento',
        notes: mod === 'Powerlifting' ? 'Foco em pausa de 2s no peito e overshooting controlado na semana 4.' : 'Controle excêntrico de 3s para recrutamento de quadríceps.',
      },
      {
        id: uid(),
        title: mod === 'Powerlifting' ? 'Alcançar Total de 400kg no Powerlifting (SBD)' : 'Consolidar 68kg de peso corporal com qualidade',
        term: 'longo',
        type: mod === 'Powerlifting' ? 'outro' : 'peso_corporal',
        targetLift: undefined,
        startVal: mod === 'Powerlifting' ? 340 : 65,
        currentVal: mod === 'Powerlifting' ? 365 : 66.8,
        targetVal: mod === 'Powerlifting' ? 400 : 68,
        unit: 'kg',
        deadline: new Date(now.getTime() + 150 * 864e5).toISOString().slice(0, 10),
        createdAt: nowIso,
        status: 'em_andamento',
        notes: mod === 'Powerlifting' ? 'Preparação direcionada para o Campeonato Estadual do clã.' : 'Progressão contínua com superávit controlado.',
      },
    ],
    pay: {
      plan: 'Mensal',
      val: 250,
      due: new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10),
      start: nowIso,
      hist: [
        {
          id: uid(),
          d: new Date(Date.now() - 15 * 864e5).toISOString().slice(0, 10),
          v: 250,
          m: 'Pix',
        },
      ],
    },
  };
};

export const createSeedData = (): TeamStore => {
  const a = makeStudent('Ragnar Lima', 'Powerlifting', [120, 80, 140], [1, 0.7, 1.2], 'ragnar');
  const b = makeStudent('Freya Santos', 'Hipertrofia', [70, 45, 80], [0.6, 0.3, 0.7], 'freya');

  return {
    name: 'Team John Consultorias',
    logo: null,
    students: [a, b],
    pending: [],
    lib: DEFAULT_LIBRARY,
    templates: DEFAULT_TEMPLATES,
    pubm: 1,
  };
};

export const loadStore = (): TeamStore => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: TeamStore = JSON.parse(raw);
      // Data migrations & defaults
      parsed.pending = parsed.pending || [];
      parsed.lib = parsed.lib || [...DEFAULT_LIBRARY];
      if (!parsed.templates || parsed.templates.length === 0) {
        parsed.templates = [...DEFAULT_TEMPLATES];
      }
      const defaultByName = new Map(DEFAULT_LIBRARY.map((d) => [d.n, d]));
      parsed.lib = parsed.lib.map((ex) => {
        const def = defaultByName.get(ex.n);
        if (!def) return ex;
        return {
          ...ex,
          ...(ex.methodOptions && ex.methodOptions.length > 0
            ? {}
            : def.methodOptions
            ? { methodOptions: def.methodOptions }
            : {}),
          ...(ex.defaultMethod
            ? {}
            : def.defaultMethod
            ? { defaultMethod: def.defaultMethod }
            : {}),
        };
      });
      const existingNames = new Set(parsed.lib.map((ex) => ex.n));
      DEFAULT_LIBRARY.forEach((defEx) => {
        if (!existingNames.has(defEx.n)) {
          parsed.lib.push(defEx);
          existingNames.add(defEx.n);
        }
      });
      parsed.students.forEach((s) => {
        s.user = s.user || s.name.split(' ')[0].toLowerCase();
        s.ph = s.ph || hashPassword('1234');
        s.ps = s.ps || iso(new Date());
        s.comps = s.comps || [];
        s.bwLogs = s.bwLogs || [];
        s.goals = s.goals || [];
        if (s.goals.length === 0) {
          const now = new Date();
          const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
          const isPwr = s.mod === 'Powerlifting';
          const liftName = isPwr ? 'Supino' : 'Agachamento';
          const currentRm = s.rm[liftName] || (isPwr ? 80 : 70);
          s.goals = [
            {
              id: uid(),
              title: isPwr ? 'Bater recorde de 1RM no supino até o fim do mês' : `Superar 1RM no ${liftName} até o fim do mês`,
              term: 'curto',
              type: '1rm',
              targetLift: liftName,
              startVal: currentRm,
              currentVal: currentRm,
              targetVal: currentRm + 5,
              unit: 'kg',
              deadline: endOfMonth,
              createdAt: iso(now),
              status: 'em_andamento',
              notes: isPwr ? 'Foco em pausa no peito de 2s e overshooting controlado na semana 4.' : 'Trabalho de aceleração e consistência técnica na base.',
            },
            {
              id: uid(),
              title: isPwr ? 'Alcançar Total de 400kg no Powerlifting (SBD)' : 'Consolidar evolução e peso corporal estável',
              term: 'longo',
              type: isPwr ? 'outro' : 'peso_corporal',
              startVal: isPwr ? 340 : (s.bw || 65),
              currentVal: isPwr ? 365 : (s.bw || 65),
              targetVal: isPwr ? 400 : ((s.bw || 65) + 3),
              unit: 'kg',
              deadline: new Date(now.getTime() + 150 * 864e5).toISOString().slice(0, 10),
              createdAt: iso(now),
              status: 'em_andamento',
              notes: isPwr ? 'Preparação direcionada para o Campeonato Estadual do clã.' : 'Foco em hipertrofia de membros inferiores e retenção de força.',
            },
          ];
        }
        if (s.bwLogs.length === 0 && s.bw) {
          s.bwLogs.push({ d: s.ps || iso(new Date()), bw: s.bw });
        }

        s.rmTargets = s.rmTargets || {};
        s.rmGoals = s.rmGoals || {};
        const LIFTS_LIST = ['Agachamento', 'Supino', 'Terra'];
        LIFTS_LIST.forEach((L) => {
          if (!s.rmTargets![L]) {
            const cur = s.rm[L] || (L === 'Agachamento' ? 100 : L === 'Supino' ? 70 : 120);
            s.rmTargets![L] = Math.round((cur * 1.1) / 2.5) * 2.5;
          }
          if (!s.rmGoals![L]) {
            s.rmGoals![L] = {
              target: s.rmTargets![L],
              deadline: new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10),
              notes: 'Progresso focado em sobrecarga progressiva e técnica sólida',
            };
          }
        });

        if (!s.lastWorkoutTime) {
          const isRagnar = s.name.toLowerCase().includes('ragnar');
          s.lastWorkoutTime = isRagnar
            ? new Date(Date.now() - 2 * 3600 * 1000).toISOString()
            : new Date(Date.now() - 5 * 864e5).toISOString();
          s.lastWorkoutDate = s.lastWorkoutTime.slice(0, 10);
        }
        s.pay = s.pay || {
          plan: 'Mensal',
          val: 200,
          due: iso(new Date()),
          start: iso(new Date()),
          hist: [],
        };

        if (!s.activityDates) {
          s.activityDates = s.name.toLowerCase().includes('ragnar')
            ? Array.from({ length: 7 }).map((_, idx) =>
                new Date(Date.now() - (6 - idx) * 864e5).toISOString().slice(0, 10)
              )
            : s.lastWorkoutDate
            ? [s.lastWorkoutDate]
            : [];
        }
        s.badges = s.badges || [];

        if (!s.techniqueNotes) {
          s.techniqueNotes =
            s.name.includes('Ragnar') || s.name.includes('Freya')
              ? {
                  Agachamento: 'Foco em profundidade abaixo da paralela e bracing abdominal forte.',
                  Supino: 'Travar escápulas no banco, peito alto e leg drive firme.',
                  Terra: 'Dorsais travadas antes de tirar a barra do chão; manter barra rente à canela.',
                  'Tríceps corda': 'Cotovelos fixos ao lado do tronco e extensão completa no final.',
                }
              : {};
        }

        let hasAnyRpe = false;
        let hasAnyMethod = false;
        let hasTricepsExample = false;
        s.weeks.forEach((w) => {
          w.tr = w.tr || ['A', 'B', 'C'];
          w.ex.forEach((x) => {
            if (x.wu == null) x.wu = isPowerliftingExercise(x.n) ? 1 : 0;
            if (x.rpe && Object.keys(x.rpe).length > 0) hasAnyRpe = true;
            if (x.method && x.method !== 'Tradicional') hasAnyMethod = true;
            if (x.n === 'Tríceps corda') hasTricepsExample = true;
          });
        });

        // Upgrade untouched legacy demo weeks so example includes Tríceps corda + Drop Set / Cluster / Bi-Set
        if (
          !hasAnyMethod &&
          !hasTricepsExample &&
          s.weeks.length > 0 &&
          (s.name.includes('Ragnar') || s.name.includes('Freya'))
        ) {
          s.weeks.forEach((w) => {
            w.ex.forEach((x) => {
              if (x.n === 'Remada curvada' && !x.method) {
                x.k = x.k || 60;
                x.r = x.r || 8;
                x.method = 'Cluster Set';
                x.methodDetail = 'Blocos de 4+3+3 reps com 15s de pausa intra-série.';
              }
            });
            if (w.tr.includes('A') && !w.ex.some((x) => x.d === 'A' && x.n === 'Tríceps corda')) {
              w.ex.push({
                d: 'A',
                n: 'Tríceps corda',
                sr: '3x12',
                p: 0,
                k: 25,
                r: 8.5,
                wu: 0,
                method: 'Drop Set',
                methodDetail: 'Última série com 2 reduções de -20% na carga até a falha sem descanso.',
              });
            }
            if (w.tr.includes('C') && !w.ex.some((x) => x.d === 'C' && x.n === 'Tríceps corda')) {
              w.ex.push(
                {
                  d: 'C',
                  n: 'Rosca direta',
                  sr: '3x12',
                  p: 0,
                  k: 25,
                  r: 8,
                  wu: 0,
                  method: 'Bi-Set / Super-Set',
                  methodPair: 'Tríceps corda',
                  methodDetail: 'Executar em sequência direta com Tríceps corda sem descanso entre eles.',
                },
                {
                  d: 'C',
                  n: 'Tríceps corda',
                  sr: '3x12',
                  p: 0,
                  k: 25,
                  r: 8.5,
                  wu: 0,
                  method: 'Bi-Set / Super-Set',
                  methodPair: 'Rosca direta',
                  methodDetail: 'Super-set antagonista imediatamente após Rosca direta; descansar 90s ao fim.',
                }
              );
            }
          });
        }

        // If student has no RPE logged, populate demo RPE on first 2 weeks
        if (!hasAnyRpe && s.weeks.length > 0) {
          s.weeks.slice(0, 2).forEach((w, wIdx) => {
            w.ex.forEach((x, exIdx) => {
              const numSets = parseInt(x.sr) || 3;
              x.dn = x.dn || {};
              x.rpe = x.rpe || {};
              for (let st = 0; st < numSets; st++) {
                x.dn[`s${st}`] = true;
                const rpeVal = Math.min(10, Math.max(6.5, (x.r || 8) + (st * 0.5) - (exIdx % 2 === 0 ? 0 : 0.5)));
                x.rpe[`s${st}`] = Math.round(rpeVal * 2) / 2;
              }
              if (!x.ku) {
                x.ku = new Date(Date.now() - (2 - wIdx) * 864e5 * 7 + (exIdx % 3) * 864e5).toISOString().slice(0, 10);
              }
            });
          });
        }
      });
      return parsed;
    }
  } catch (e) {
    console.error('Failed loading store from localStorage:', e);
  }
  return createSeedData();
};



export const syncStoreToFirebase = async (store: TeamStore) => {
  try {
    const sanitized = JSON.parse(JSON.stringify(store));
    await setDoc(doc(db, 'team_config', 'main_store'), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'team_config/main_store');
  }
};

export const subscribeToFirebaseStore = (onUpdate: (store: TeamStore) => void) => {
  return onSnapshot(
    doc(db, 'team_config', 'main_store'),
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as TeamStore;
        // Save local copy
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        } catch (e) {}
        onUpdate(data);
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, 'team_config/main_store');
    }
  );
};

export const saveStore = (store: TeamStore) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch (e) {
    console.error('Failed saving store to localStorage:', e);
  }
  // Sync asynchronously to Firebase
  syncStoreToFirebase(store).catch((err) => console.error('Firebase sync failed:', err));
};

export const loadSession = (): UserSession | null => {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return null;
};

export const saveSession = (sess: UserSession | null) => {
  try {
    if (sess) {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(sess));
    } else {
      sessionStorage.removeItem(SESSION_KEY);
    }
  } catch (e) {}
};

export const loadSidebarCollapsed = (): boolean => {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch (e) {
    return false;
  }
};

export const saveSidebarCollapsed = (col: boolean) => {
  try {
    localStorage.setItem(COLLAPSED_KEY, col ? '1' : '0');
  } catch (e) {}
};

// IndexedDB Helper for Local Video Blobs
const openIDB = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('tj_videos_db', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('videos');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

export const saveVideoBlob = async (key: string, blob: Blob): Promise<void> => {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('videos', 'readwrite');
    tx.objectStore('videos').put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
};

export const getVideoBlob = async (key: string): Promise<Blob | null> => {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('videos', 'readonly');
    const req = tx.objectStore('videos').get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
};

export const removeVideoBlob = async (key: string): Promise<void> => {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('videos', 'readwrite');
    tx.objectStore('videos').delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
};

// JSON Data Backup & Restore Helpers
export const exportBackupJSON = (store: TeamStore) => {
  const dataStr = JSON.stringify(store, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const dateStr = iso(new Date());
  const a = document.createElement('a');
  a.href = url;
  a.download = `backup_team_john_${dateStr}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

export const importBackupJSON = (file: File): Promise<TeamStore> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        const parsed: TeamStore = JSON.parse(text);

        if (!parsed || !Array.isArray(parsed.students)) {
          throw new Error('Formato de arquivo JSON inválido. O arquivo não contém a estrutura de dados da plataforma.');
        }

        // Apply defaults & migrations
        parsed.name = parsed.name || 'Team John Consultorias';
        parsed.pending = parsed.pending || [];
        parsed.lib = parsed.lib || DEFAULT_LIBRARY;
        if (!parsed.templates || parsed.templates.length === 0) {
          parsed.templates = [...DEFAULT_TEMPLATES];
        }

        saveStore(parsed);
        resolve(parsed);
      } catch (err: any) {
        reject(err.message || 'Erro ao processar o arquivo de backup.');
      }
    };
    reader.onerror = () => reject('Erro ao ler o arquivo.');
    reader.readAsText(file);
  });
};

