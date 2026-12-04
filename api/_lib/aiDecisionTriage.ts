import { GoogleGenAI } from '@google/genai';

export interface AthleteTriageSnapshotInput {
  id: string;
  name: string;
  modality?: string;
  daysSinceLastWorkout: number | null;
  recentLogs14d: number;
  avgRpe14d: number | null;
  completedWeeks: number;
  totalPublishedWeeks: number;
  paymentStatus: 'ok' | 'ven' | 'atr' | 'sem';
  anamnesisStatus?: string;
  dietPublished: boolean;
  mealLogs7d: number;
  daysToNextComp: number | null;
  recentNotes: string[];
  recentWeekPhases: string[];
}

export interface AthleteTriageDecisionResult {
  studentId: string;
  studentName: string;
  needsUrgentAttention: {
    probability: number;
    confidence: number;
    flagged: boolean;
  };
  injuryFatigueRisk: {
    probability: number;
    confidence: number;
    flagged: boolean;
  };
  readyForProgression: {
    probability: number;
    confidence: number;
    flagged: boolean;
  };
  recommendedAction: {
    choice: string;
    label: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  churnRisk: {
    score: number;
    normalizedPct: number;
    topLevelLabel: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  adherenceQuality: {
    score: number;
    normalizedPct: number;
    topLevelLabel: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  priorityIndex: number;
}

export interface ChatTriageInput {
  studentId?: string;
  studentName?: string;
  modality?: string;
  messages: { senderRole: 'a' | 'c'; text: string; createdAt?: string; hasMedia?: boolean }[];
}

export interface ChatTriageDecisionResult {
  isPainOrInjury: {
    probability: number;
    confidence: number;
    flagged: boolean;
  };
  needsSameDayReply: {
    probability: number;
    confidence: number;
    flagged: boolean;
  };
  category: {
    choice: string;
    label: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  urgency: {
    score: number;
    normalizedPct: number;
    topLevelLabel: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
}

export interface DecisionTriageRequest {
  mode: 'athlete_triage' | 'chat_triage';
  athletes?: AthleteTriageSnapshotInput[];
  chat?: ChatTriageInput;
}

const ACTION_LABELS: Record<string, string> = {
  schedule_deload: 'Aplicar Deload / Reduzir Fadiga',
  reactivate_checkin: 'Reengajar Aluno (Check-in)',
  progress_load: 'Progredir Cargas / Avançar Fase',
  adjust_nutrition: 'Revisar Dieta & Macros',
  billing_followup: 'Alinhar Mensalidade / Plano',
  maintain_plan: 'Manter Planejamento Atual',
};

const CHAT_CATEGORY_LABELS: Record<string, string> = {
  pain_recovery: 'Dor / Recuperação / Lesão',
  technique_video: 'Técnica / Análise de Vídeo',
  workout_load: 'Cargas / Ajuste de Treino',
  nutrition_diet: 'Dieta / Nutrição / Macros',
  billing_schedule: 'Financeiro / Agenda',
  general_checkin: 'Check-in / Rotina Geral',
};

const CHURN_RISK_CRITERIA = [
  'Muito baixo: aluno engajado, frequente nos treinos recentes e mensalidade em dia.',
  'Baixo: rotina estável com pequenas oscilações normais.',
  'Moderado: queda de frequência, poucos registros recentes ou atraso leve.',
  'Alto: vários dias sem treinar, baixa adesão ou pendência financeira relevante.',
  'Crítico: risco iminente de abandono sem intervenção rápida do treinador.',
];

const ADHERENCE_QUALITY_CRITERIA = [
  'Crítica: sem execução recente de treinos ou registros de rotina.',
  'Baixa: execução esporádica e bem abaixo do planejado.',
  'Regular: cumpre parte dos treinos com lacunas importantes.',
  'Boa: consistente na maioria dos treinos e acompanhamento.',
  'Excelente: alta disciplina em treinos, RPE controlado e rotina alimentar.',
];

const CHAT_URGENCY_CRITERIA = [
  'Rotina / informativo: pode aguardar resposta normal sem pressa.',
  'Dúvida comum de treino ou dieta: responder dentro do fluxo regular do dia.',
  'Ajuste importante para o treino atual ou competição próxima: responder hoje.',
  'Urgente: relato de dor, desconforto articular, possível lesão ou bloqueio imediato.',
];

function createDecisionsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'GEMINI_API_KEY não configurada no servidor. Configure a chave no painel Settings > Secrets.'
    ) as Error & { status?: number };
    err.status = 500;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  });
  await Promise.all(runners);
  return results;
}

function roundPct(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, Math.round(val * 100)));
}

function extractTopLevel(
  probabilities: Record<string, number> | undefined,
  legend: Record<string, string> | undefined,
  fallbackCriteria: string[]
): string {
  if (!probabilities || Object.keys(probabilities).length === 0) {
    return fallbackCriteria[0] || '';
  }
  const topKey = Object.entries(probabilities).sort(([, a], [, b]) => b - a)[0]?.[0];
  if (!topKey) return fallbackCriteria[0] || '';
  if (legend && legend[topKey]) return legend[topKey];
  const idx = Number(topKey);
  if (Number.isInteger(idx) && fallbackCriteria[idx]) return fallbackCriteria[idx];
  return fallbackCriteria[0] || '';
}

function sanitizeAthleteSnapshot(raw: AthleteTriageSnapshotInput): AthleteTriageSnapshotInput {
  return {
    id: String(raw.id || '').trim().slice(0, 80),
    name: String(raw.name || 'Atleta').trim().slice(0, 80),
    modality: String(raw.modality || 'Treino').trim().slice(0, 40),
    daysSinceLastWorkout:
      raw.daysSinceLastWorkout === null || raw.daysSinceLastWorkout === undefined
        ? null
        : Math.max(0, Math.min(365, Math.round(Number(raw.daysSinceLastWorkout) || 0))),
    recentLogs14d: Math.max(0, Math.min(500, Math.round(Number(raw.recentLogs14d) || 0))),
    avgRpe14d:
      raw.avgRpe14d === null || raw.avgRpe14d === undefined
        ? null
        : Math.max(1, Math.min(10, Math.round(Number(raw.avgRpe14d) * 10) / 10)),
    completedWeeks: Math.max(0, Math.min(200, Math.round(Number(raw.completedWeeks) || 0))),
    totalPublishedWeeks: Math.max(0, Math.min(200, Math.round(Number(raw.totalPublishedWeeks) || 0))),
    paymentStatus:
      raw.paymentStatus === 'ok' ||
      raw.paymentStatus === 'ven' ||
      raw.paymentStatus === 'atr' ||
      raw.paymentStatus === 'sem'
        ? raw.paymentStatus
        : 'sem',
    anamnesisStatus: String(raw.anamnesisStatus || 'pendente').trim().slice(0, 40),
    dietPublished: Boolean(raw.dietPublished),
    mealLogs7d: Math.max(0, Math.min(100, Math.round(Number(raw.mealLogs7d) || 0))),
    daysToNextComp:
      raw.daysToNextComp === null || raw.daysToNextComp === undefined
        ? null
        : Math.max(-30, Math.min(365, Math.round(Number(raw.daysToNextComp) || 0))),
    recentNotes: Array.isArray(raw.recentNotes)
      ? raw.recentNotes
          .map((n) => String(n || '').trim().slice(0, 220))
          .filter(Boolean)
          .slice(0, 5)
      : [],
    recentWeekPhases: Array.isArray(raw.recentWeekPhases)
      ? raw.recentWeekPhases
          .map((p) => String(p || '').trim().slice(0, 32))
          .filter(Boolean)
          .slice(0, 4)
      : [],
  };
}

async function evaluateSingleAthlete(
  decisionsAi: GoogleGenAI,
  rawAthlete: AthleteTriageSnapshotInput
): Promise<AthleteTriageDecisionResult> {
  const athlete = sanitizeAthleteSnapshot(rawAthlete);

  const result = await decisionsAi.decisions.create({
    model: 'gemini-decision-1',
    input: [
      {
        type: 'text',
        text: `Dados de acompanhamento do atleta de consultoria esportiva:\n${JSON.stringify(athlete)}`,
      },
    ],
    questions: {
      needs_urgent_attention: {
        type: 'noul',
        instructions:
          'Este atleta precisa de atenção urgente do treinador hoje (por inatividade prolongada, sinais de dor/fadiga extrema, risco de abandono, atraso financeiro com queda de treino ou competição muito próxima)?',
        criteria: {
          true_description:
            'Há sinais claros de risco (inatividade >= 5 dias, dor/fadiga alta, RPE médio >= 9.2, atraso financeiro com baixa frequência ou falta de preparo perto de competição).',
          false_description:
            'Atleta treinando normalmente, em dia ou com oscilações leves sem urgência imediata.',
        },
      },
      injury_fatigue_flag: {
        type: 'noul',
        instructions:
          'Os registros recentes de RPE, notas do atleta ou histórico indicam acúmulo excessivo de fadiga, sobrecarga ou possível dor/lesão que justifique revisão técnica ou deload?',
        criteria: {
          true_description:
            'Notas mencionam dor, incômodo, lesão, cansaço extremo, ou RPE médio recente está muito elevado (>= 9.0) em fase desgastante.',
          false_description:
            'Sem relatos de dor/lesão e percepção de esforço dentro do esperado.',
        },
      },
      ready_for_progression: {
        type: 'noul',
        instructions:
          'Este atleta demonstra consistência recente e margem de recuperação suficientes para progredir cargas ou avançar de fase no planejamento?',
        criteria: {
          true_description:
            'Treinos recentes ativos, boa regularidade, sem sinais de dor/fadiga crítica e RPE sob controle.',
          false_description:
            'Baixa frequência, inatividade, sinais de fadiga/dor ou dados insuficientes para aumentar carga.',
        },
      },
      recommended_action: {
        type: 'choice',
        instructions:
          'Qual deve ser a principal ação recomendada ao treinador para este atleta agora, considerando treinos, RPE, dieta, notas e financeiro?',
        criteria: {
          adjust_nutrition:
            'Revisar dieta, calorias ou adesão alimentar (dieta publicada com baixíssimo registro ou desalinhamento nutricional).',
          billing_followup:
            'Regularizar mensalidade vencida/atrasada antes ou junto ao acompanhamento.',
          maintain_plan:
            'Manter o plano atual sem mudanças drásticas; aluno seguindo bem a rotina.',
          progress_load:
            'Aumentar cargas, volume ou avançar fase de periodização devido à boa consistência e recuperação.',
          reactivate_checkin:
            'Enviar mensagem de check-in e reengajamento para aluno inativo ou com queda de frequência.',
          schedule_deload:
            'Reduzir volume/intensidade, revisar técnica ou aplicar deload por fadiga excessiva ou dor.',
        },
      },
      churn_risk_score: {
        type: 'score',
        instructions:
          'Qual o nível de risco de abandono/evasão deste atleta se o treinador não agir agora?',
        criteria: CHURN_RISK_CRITERIA,
      },
      adherence_quality_score: {
        type: 'score',
        instructions:
          'Qual a qualidade geral da adesão recente deste atleta ao programa de treino e rotina?',
        criteria: ADHERENCE_QUALITY_CRITERIA,
      },
    },
  });

  if (!result.answers) {
    const reason = (result as any)?.prompt_feedback?.block_reason || 'blocked_or_empty';
    const err = new Error(`A API de Decisões não retornou respostas para ${athlete.name} (${reason}).`) as Error & {
      status?: number;
    };
    err.status = 400;
    throw err;
  }

  const urgentAns = result.answers.needs_urgent_attention;
  const fatigueAns = result.answers.injury_fatigue_flag;
  const progAns = result.answers.ready_for_progression;
  const actionAns = result.answers.recommended_action;
  const churnAns = result.answers.churn_risk_score;
  const adhAns = result.answers.adherence_quality_score;

  const urgentProb = urgentAns?.type === 'noul' ? urgentAns.noul : 0.5;
  const urgentConf = urgentAns?.type === 'noul' ? urgentAns.confidence : 0.5;

  const fatigueProb = fatigueAns?.type === 'noul' ? fatigueAns.noul : 0.5;
  const fatigueConf = fatigueAns?.type === 'noul' ? fatigueAns.confidence : 0.5;

  const progProb = progAns?.type === 'noul' ? progAns.noul : 0.5;
  const progConf = progAns?.type === 'noul' ? progAns.confidence : 0.5;

  const actionChoice = actionAns?.type === 'choice' ? actionAns.choice : 'maintain_plan';
  const actionConf = actionAns?.type === 'choice' ? actionAns.confidence : 0.5;
  const actionProbs = actionAns?.type === 'choice' ? actionAns.probabilities : {};

  const churnRaw = churnAns?.type === 'score' ? churnAns.score : 0;
  const churnNorm = churnRaw / (CHURN_RISK_CRITERIA.length - 1);
  const churnConf = churnAns?.type === 'score' ? churnAns.confidence : 0.5;
  const churnProbs = churnAns?.type === 'score' ? churnAns.probabilities : {};
  const churnTopLabel =
    churnAns?.type === 'score'
      ? extractTopLevel(churnAns.probabilities, churnAns.legend, CHURN_RISK_CRITERIA)
      : CHURN_RISK_CRITERIA[0];

  const adhRaw = adhAns?.type === 'score' ? adhAns.score : 0;
  const adhNorm = adhRaw / (ADHERENCE_QUALITY_CRITERIA.length - 1);
  const adhConf = adhAns?.type === 'score' ? adhAns.confidence : 0.5;
  const adhProbs = adhAns?.type === 'score' ? adhAns.probabilities : {};
  const adhTopLabel =
    adhAns?.type === 'score'
      ? extractTopLevel(adhAns.probabilities, adhAns.legend, ADHERENCE_QUALITY_CRITERIA)
      : ADHERENCE_QUALITY_CRITERIA[0];

  // Calibrated priority index (0–100) for sorting the coach's triage queue
  const priorityIndex = Math.round(
    Math.min(100, Math.max(0, (urgentProb * 0.45 + churnNorm * 0.35 + fatigueProb * 0.2) * 100))
  );

  return {
    studentId: athlete.id,
    studentName: athlete.name,
    needsUrgentAttention: {
      probability: urgentProb,
      confidence: urgentConf,
      flagged: urgentProb >= 0.65,
    },
    injuryFatigueRisk: {
      probability: fatigueProb,
      confidence: fatigueConf,
      flagged: fatigueProb >= 0.6,
    },
    readyForProgression: {
      probability: progProb,
      confidence: progConf,
      flagged: progProb >= 0.65,
    },
    recommendedAction: {
      choice: actionChoice,
      label: ACTION_LABELS[actionChoice] || ACTION_LABELS.maintain_plan,
      confidence: actionConf,
      probabilities: actionProbs,
    },
    churnRisk: {
      score: Math.round(churnRaw * 100) / 100,
      normalizedPct: roundPct(churnNorm),
      topLevelLabel: churnTopLabel,
      confidence: churnConf,
      probabilities: churnProbs,
    },
    adherenceQuality: {
      score: Math.round(adhRaw * 100) / 100,
      normalizedPct: roundPct(adhNorm),
      topLevelLabel: adhTopLabel,
      confidence: adhConf,
      probabilities: adhProbs,
    },
    priorityIndex,
  };
}

async function evaluateChatThread(
  decisionsAi: GoogleGenAI,
  chat: ChatTriageInput
): Promise<ChatTriageDecisionResult> {
  const cleanMessages = (Array.isArray(chat.messages) ? chat.messages : [])
    .slice(-10)
    .map((m) => ({
      senderRole: m.senderRole === 'c' ? 'treinador' : 'aluno',
      text: String(m.text || '').trim().slice(0, 600),
      createdAt: String(m.createdAt || '').slice(0, 32),
      hasMedia: Boolean(m.hasMedia),
    }))
    .filter((m) => m.text.length > 0 || m.hasMedia);

  if (cleanMessages.length === 0) {
    const err = new Error('Nenhuma mensagem disponível para classificar nesta conversa.') as Error & {
      status?: number;
    };
    err.status = 400;
    throw err;
  }

  const payload = {
    studentName: String(chat.studentName || 'Atleta').trim().slice(0, 80),
    modality: String(chat.modality || 'Treino').trim().slice(0, 40),
    recentMessages: cleanMessages,
  };

  const result = await decisionsAi.decisions.create({
    model: 'gemini-decision-1',
    input: [
      {
        type: 'text',
        text: `Histórico recente de chat entre aluno e treinador:\n${JSON.stringify(payload)}`,
      },
    ],
    questions: {
      is_pain_or_injury: {
        type: 'noul',
        instructions:
          'O aluno está relatando dor, desconforto físico, fisgada, inflamação ou possível lesão nas mensagens recentes?',
        criteria: {
          true_description:
            'Menção explícita ou implícita a dor muscular/articular, desconforto anormal, lesão ou incapacidade de executar um exercício.',
          false_description:
            'Dúvidas comuns de treino, vídeo de técnica sem relato de dor, dieta, agenda ou rotina.',
        },
      },
      needs_same_day_reply: {
        type: 'noul',
        instructions:
          'A última interação do aluno exige resposta do treinador ainda hoje para não prejudicar o treino atual, segurança ou retenção?',
        criteria: {
          true_description:
            'Relato de dor, dúvida antes/durante o treino de hoje, ajuste imediato de carga/substituição ou urgência financeira.',
          false_description:
            'Agradecimento, check-in informativo ou dúvida sem impacto imediato hoje.',
        },
      },
      message_category: {
        type: 'choice',
        instructions: 'Qual a categoria principal das mensagens recentes do aluno?',
        criteria: {
          billing_schedule: 'Mensalidade, pagamento, renovação ou agendamento de horários.',
          general_checkin: 'Check-in de rotina, agradecimentos ou atualizações gerais.',
          nutrition_diet: 'Dúvidas de dieta, calorias, macros, substituições alimentares ou água.',
          pain_recovery: 'Dor, desconforto, lesão, recuperação ou fadiga excessiva.',
          technique_video: 'Envio de vídeo ou dúvida de postura, execução e técnica de exercício.',
          workout_load: 'Ajuste de carga, RPE, séries, repetições ou substituição de exercício.',
        },
      },
      urgency_score: {
        type: 'score',
        instructions: 'Qual o grau de urgência desta conversa para o treinador?',
        criteria: CHAT_URGENCY_CRITERIA,
      },
    },
  });

  if (!result.answers) {
    const reason = (result as any)?.prompt_feedback?.block_reason || 'blocked_or_empty';
    const err = new Error(`A API de Decisões não retornou classificação (${reason}).`) as Error & {
      status?: number;
    };
    err.status = 400;
    throw err;
  }

  const painAns = result.answers.is_pain_or_injury;
  const replyAns = result.answers.needs_same_day_reply;
  const catAns = result.answers.message_category;
  const urgAns = result.answers.urgency_score;

  const painProb = painAns?.type === 'noul' ? painAns.noul : 0.5;
  const painConf = painAns?.type === 'noul' ? painAns.confidence : 0.5;
  const replyProb = replyAns?.type === 'noul' ? replyAns.noul : 0.5;
  const replyConf = replyAns?.type === 'noul' ? replyAns.confidence : 0.5;
  const catChoice = catAns?.type === 'choice' ? catAns.choice : 'general_checkin';
  const catConf = catAns?.type === 'choice' ? catAns.confidence : 0.5;
  const catProbs = catAns?.type === 'choice' ? catAns.probabilities : {};
  const urgRaw = urgAns?.type === 'score' ? urgAns.score : 0;
  const urgNorm = urgRaw / (CHAT_URGENCY_CRITERIA.length - 1);
  const urgConf = urgAns?.type === 'score' ? urgAns.confidence : 0.5;
  const urgProbs = urgAns?.type === 'score' ? urgAns.probabilities : {};
  const urgTopLabel =
    urgAns?.type === 'score'
      ? extractTopLevel(urgAns.probabilities, urgAns.legend, CHAT_URGENCY_CRITERIA)
      : CHAT_URGENCY_CRITERIA[0];

  return {
    isPainOrInjury: {
      probability: painProb,
      confidence: painConf,
      flagged: painProb >= 0.6,
    },
    needsSameDayReply: {
      probability: replyProb,
      confidence: replyConf,
      flagged: replyProb >= 0.65,
    },
    category: {
      choice: catChoice,
      label: CHAT_CATEGORY_LABELS[catChoice] || CHAT_CATEGORY_LABELS.general_checkin,
      confidence: catConf,
      probabilities: catProbs,
    },
    urgency: {
      score: Math.round(urgRaw * 100) / 100,
      normalizedPct: roundPct(urgNorm),
      topLevelLabel: urgTopLabel,
      confidence: urgConf,
      probabilities: urgProbs,
    },
  };
}

export async function processAiDecisionTriage(input: DecisionTriageRequest) {
  const decisionsAi = createDecisionsClient();

  if (input.mode === 'chat_triage') {
    if (!input.chat || typeof input.chat !== 'object') {
      const err = new Error('Dados da conversa ausentes para triagem.') as Error & { status?: number };
      err.status = 400;
      throw err;
    }
    const chatResult = await evaluateChatThread(decisionsAi, input.chat);
    return {
      mode: 'chat_triage' as const,
      model: 'gemini-decision-1',
      evaluatedAt: new Date().toISOString(),
      chatResult,
    };
  }

  if (input.mode === 'athlete_triage') {
    const rawList = Array.isArray(input.athletes) ? input.athletes : [];
    if (rawList.length === 0) {
      const err = new Error('Selecione ao menos um aluno para avaliar.') as Error & { status?: number };
      err.status = 400;
      throw err;
    }
    const boundedList = rawList.slice(0, 15);
    const results = await runWithConcurrency(boundedList, 4, (athlete) =>
      evaluateSingleAthlete(decisionsAi, athlete)
    );
    results.sort((a, b) => b.priorityIndex - a.priorityIndex);
    return {
      mode: 'athlete_triage' as const,
      model: 'gemini-decision-1',
      evaluatedAt: new Date().toISOString(),
      results,
    };
  }

  const err = new Error('Modo de decisão inválido. Use "athlete_triage" ou "chat_triage".') as Error & {
    status?: number;
  };
  err.status = 400;
  throw err;
}
