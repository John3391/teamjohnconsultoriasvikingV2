import { Type } from '@google/genai';
import {
  GEMINI_FALLBACK_MODELS,
  GEMINI_TRANSCRIBE_MODEL,
  isGeminiAuthOrConfigError,
  runWithGeminiClientFallback,
  runWithGeminiModelFallback,
} from './geminiClient.ts';

export type MealPeriodKey = 'cafe' | 'almoco' | 'lanches' | 'jantar' | 'extra';

export interface AiMealMacroTotals {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export interface AiMealGoalInput {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number | null;
  objective?: string;
}

export interface AiMealRequestInput {
  mode?: 'parse' | 'suggest_goal';
  text?: string;
  audioBase64?: string;
  audioMimeType?: string;
  defaultPeriod?: MealPeriodKey;
  currentTotals?: Partial<AiMealMacroTotals>;
  macroGoal?: AiMealGoalInput | null;
  studentName?: string;
  studentWeightKg?: number;
}

export interface AiParsedMealItem {
  foodName: string;
  quantity: number;
  unitLabel: string;
  gramsEquivalent: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  confidenceNote?: string;
}

export interface AiGoalSuggestionItem {
  foodName: string;
  quantity: number;
  unitLabel: string;
  gramsEquivalent: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  reason: string;
}

export interface AiMealResponsePayload {
  transcript: string;
  detectedPeriod: MealPeriodKey;
  mealTitle: string;
  modelUsed?: string;
  items: AiParsedMealItem[];
  mealTotals: AiMealMacroTotals;
  goalAnalysis: {
    status: 'abaixo' | 'no_alvo' | 'acima' | 'sem_meta';
    summary: string;
    suggestions: AiGoalSuggestionItem[];
  };
}

const VALID_PERIODS: MealPeriodKey[] = ['cafe', 'almoco', 'lanches', 'jantar', 'extra'];

function round1(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 10) / 10;
}

function round0(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n);
}

function normalizeAudioMimeType(raw?: string): string {
  const clean = String(raw || '').split(';')[0].trim().toLowerCase();
  if (clean === 'video/webm') return 'audio/webm';
  if (clean === 'audio/x-wav') return 'audio/wav';
  if (clean === 'audio/m4a' || clean === 'audio/x-m4a') return 'audio/mp4';
  if (clean === 'audio/opus') return 'audio/ogg';
  if (
    clean === 'audio/webm' ||
    clean === 'audio/mp4' ||
    clean === 'audio/mpeg' ||
    clean === 'audio/mp3' ||
    clean === 'audio/ogg' ||
    clean === 'audio/wav' ||
    clean === 'audio/aac' ||
    clean === 'audio/flac'
  ) {
    return clean;
  }
  return 'audio/webm';
}

function extractResponseText(response: any): string {
  if (!response) return '';
  try {
    const direct = typeof response.text === 'string' ? response.text.trim() : '';
    if (direct) return direct;
  } catch {
    // Some SDK responses throw on .text getter when parts are empty
  }
  const parts = response?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    const joined = parts
      .map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
      .join(' ')
      .trim();
    if (joined) return joined;
  }
  return '';
}

function isNonSpeechPlaceholder(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return true;
  return /^[\[\(\s\-–—]*(sil[eê]ncio|silence|inaud[ií]vel|inaudible|sem[_\s]+fala|sem\s+[aá]udio|no\s+speech|nenhuma\s+fala|ru[ií]do|noise|empty|blank_audio)[\]\)\s\.!\-–—]*$/i.test(
    cleaned
  );
}

async function withTransientRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastErr = err;
      const status = err?.status;
      const msg = String(err?.message || '');
      const isTransient =
        status === 503 ||
        status === 429 ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('high demand');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 700 * attempt));
    }
  }
  throw lastErr || new Error('Falha temporária ao consultar a IA.');
}

function periodDefaultLabel(period: MealPeriodKey): string {
  switch (period) {
    case 'cafe':
      return 'Café da Manhã';
    case 'almoco':
      return 'Almoço';
    case 'lanches':
      return 'Lanches';
    case 'jantar':
      return 'Jantar';
    default:
      return 'Refeição Extra';
  }
}

export async function processAiMealLog(input: AiMealRequestInput): Promise<AiMealResponsePayload> {
  const mode = input.mode === 'suggest_goal' ? 'suggest_goal' : 'parse';
  const defaultPeriod: MealPeriodKey = VALID_PERIODS.includes(input.defaultPeriod as MealPeriodKey)
    ? (input.defaultPeriod as MealPeriodKey)
    : 'almoco';

  let transcript = String(input.text || '').trim();

  // 1. Transcribe recorded voice clip using gemini-3.5-transcribe on v1beta (SDK 3.x defaults to v1),
  //    automatically falling back to multimodal gemini-4-hydrogen if transcribe returns empty or is unsupported.
  //    Fatal auth/key/permission errors are propagated immediately instead of masked as empty audio.
  if (input.audioBase64 && typeof input.audioBase64 === 'string' && input.audioBase64.trim()) {
    const cleanBase64 = input.audioBase64.replace(/^data:[^;]+;base64,/, '').trim();
    if (cleanBase64.length < 300) {
      if (!transcript) {
        const err = new Error(
          'O áudio gravado ficou muito curto. Fale por pelo menos 1 segundo ou digite o que comeu.'
        ) as Error & { status?: number };
        err.status = 400;
        throw err;
      }
    } else if (cleanBase64.length > 16_000_000) {
      const err = new Error('Áudio muito longo. Grave mensagens de até 60 segundos.') as Error & {
        status?: number;
      };
      err.status = 400;
      throw err;
    } else {
      const mimeType = normalizeAudioMimeType(input.audioMimeType);
      const audioPart = {
        inlineData: {
          mimeType,
          data: cleanBase64,
        },
      };

      let heard = '';
      let lastAudioErr: any = null;

      // Primary: dedicated transcription model (gemini-3.5-transcribe on v1beta)
      try {
        const transcribeRes = await withTransientRetry(() =>
          runWithGeminiClientFallback('v1beta', (betaAi) =>
            betaAi.models.generateContent({
              model: GEMINI_TRANSCRIBE_MODEL,
              contents: {
                parts: [
                  audioPart,
                  {
                    text: 'Transcreva em português brasileiro, preservando exatamente os alimentos, quantidades, unidades, preparo e período de refeição mencionados. Não invente nem complete trechos inaudíveis. Retorne somente a transcrição; se não houver fala compreensível, retorne SEM_FALA.',
                  },
                ],
              },
            })
          )
        );
        const candidateText = extractResponseText(transcribeRes);
        if (!isNonSpeechPlaceholder(candidateText)) {
          heard = candidateText;
        }
      } catch (transcribeErr: any) {
        if (isGeminiAuthOrConfigError(transcribeErr)) {
          throw transcribeErr;
        }
        lastAudioErr = transcribeErr;
        console.warn(
          '[aiMealParser] gemini-3.5-transcribe unavailable or failed, falling back to multimodal Gemini Flash:',
          transcribeErr?.message || transcribeErr
        );
      }

      // Fallback: multimodal Gemini 3.8 Flash handles noisy/short/browser-encoded clips reliably
      if (!heard) {
        try {
          const { result: fallbackRes } = await withTransientRetry(() =>
            runWithGeminiModelFallback(GEMINI_FALLBACK_MODELS, undefined, (ai, model) =>
              ai.models.generateContent({
                model,
                contents: {
                  parts: [
                    audioPart,
                    {
                      text: 'Ouça o áudio em Português do Brasil e transcreva exatamente o que a pessoa disse ter comido ou bebido (alimentos, quantidades, medidas e refeição). Retorne APENAS a transcrição falada. Se não houver nenhuma fala audível no áudio, responda apenas: SEM_FALA',
                    },
                  ],
                },
              })
            )
          );
          const fallbackText = extractResponseText(fallbackRes);
          if (
            fallbackText &&
            !/^SEM_FALA\.?$/i.test(fallbackText.trim()) &&
            !isNonSpeechPlaceholder(fallbackText)
          ) {
            heard = fallbackText;
          }
          lastAudioErr = null;
        } catch (fallbackErr: any) {
          if (isGeminiAuthOrConfigError(fallbackErr)) {
            throw fallbackErr;
          }
          lastAudioErr = fallbackErr;
          console.warn(
            '[aiMealParser] multimodal Gemini audio fallback failed:',
            fallbackErr?.message || fallbackErr
          );
        }
      }

      if (!heard && !transcript) {
        if (lastAudioErr) {
          throw lastAudioErr;
        }
        const err = new Error(
          'Não foi possível identificar fala no áudio. Verifique se o microfone não está mudo, fale mais perto por 2 a 3 segundos ou digite o que comeu.'
        ) as Error & { status?: number };
        err.status = 400;
        throw err;
      }

      if (heard) {
        transcript = transcript ? `${transcript}. ${heard}` : heard;
      }
    }
  }

  if (mode === 'parse' && !transcript) {
    const err = new Error('Fale no microfone ou escreva o que você comeu para a IA calcular.') as Error & {
      status?: number;
    };
    err.status = 400;
    throw err;
  }

  const currentTotals: AiMealMacroTotals = {
    kcal: round0(input.currentTotals?.kcal),
    protein: round1(input.currentTotals?.protein),
    carbs: round1(input.currentTotals?.carbs),
    fat: round1(input.currentTotals?.fat),
    fiber: round1(input.currentTotals?.fiber),
  };

  const goal =
    input.macroGoal && Number(input.macroGoal.calories) > 0
      ? {
          calories: round0(input.macroGoal.calories),
          proteinG: round1(input.macroGoal.proteinG),
          carbsG: round1(input.macroGoal.carbsG),
          fatG: round1(input.macroGoal.fatG),
          fiberG: input.macroGoal.fiberG ? round1(input.macroGoal.fiberG) : 28,
          objective: input.macroGoal.objective || 'manutencao',
        }
      : null;

  const systemInstruction = `Você é o nutricionista esportivo de IA da Team John Consultorias (especialista em Powerlifting, Hipertrofia e Nutrição Brasileira baseada nas tabelas TACO e TBCA).

Regras obrigatórias:
1. Interprete relatos naturais em Português do Brasil (ex: "3 ovos mexidos", "2 colheres de arroz", "1 prato feito de frango com macarrão", "um whey com banana e aveia", "pão francês com requeijão e café com leite").
2. Converta medidas caseiras brasileiras em gramas equivalentes realistas (ex: 1 colher de sopa de arroz cozido = 25g, 1 concha média de feijão = 80g, 1 ovo inteiro médio = 50g, 1 pão francês = 50g, 1 scoop de whey = 30g, 1 filé médio de frango grelhado = 130g, 1 banana prata média = 70g).
3. Calcule kcal, protein (g), carbs (g), fat (g) e fiber (g) de forma fiel à tabela TACO/TBCA, garantindo coerência calórica aproximada (kcal ≈ 4*P + 4*C + 9*G).
4. Se o aluno mencionou café da manhã, almoço, lanche, jantar, pré-treino ou ceia, defina "detectedPeriod" corretamente entre: "cafe", "almoco", "lanches", "jantar" ou "extra". Se não mencionou, use "${defaultPeriod}".
5. No bloco "goalAnalysis":
   - Considere o que o aluno JÁ consumiu hoje + o que está registrando agora (no modo "parse") em comparação à meta diária.
   - Escreva um "summary" curto, direto e motivador em 1-2 frases explicando exatamente quanto falta (ou passou) de calorias, proteína e carboidrato para bater a meta do dia.
   - Em "suggestions", liste de 2 a 3 alimentos brasileiros práticos com porção exata (quantidade, unidade e gramas) calculados para ajudar o aluno a FECHAR a meta restante sem estourar calorias/gorduras. Se a meta já foi batida ou ultrapassada, dê no máximo 1 sugestão leve de ajuste/hidratação ou lista vazia.
6. No modo "suggest_goal": retorne "items" vazio e foque 100% em "goalAnalysis.suggestions" com 2 a 4 alimentos combinados que fechem com precisão os macros restantes de hoje.`;

  const promptText =
    mode === 'suggest_goal'
      ? `MODO: SUGESTÃO PARA BATER A META DE HOJE.
Aluno: ${input.studentName || 'Atleta'}${input.studentWeightKg ? ` (${input.studentWeightKg} kg)` : ''}.
Já consumido hoje: ${currentTotals.kcal} kcal | Proteína: ${currentTotals.protein}g | Carboidrato: ${currentTotals.carbs}g | Gordura: ${currentTotals.fat}g | Fibras: ${currentTotals.fiber}g.
${
  goal
    ? `Meta diária (${goal.objective}): ${goal.calories} kcal | Proteína: ${goal.proteinG}g | Carboidrato: ${goal.carbsG}g | Gordura: ${goal.fatG}g | Fibras: ${goal.fiberG}g.
Saldo restante atual: ${Math.round(goal.calories - currentTotals.kcal)} kcal | Proteína: ${round1(
        goal.proteinG - currentTotals.protein
      )}g | Carboidrato: ${round1(goal.carbsG - currentTotals.carbs)}g | Gordura: ${round1(
        goal.fatG - currentTotals.fat
      )}g.`
    : 'O aluno ainda não definiu uma meta diária. Sugira uma refeição equilibrada de alta proteína para atleta.'
}
${transcript ? `Preferência/observação do aluno: "${transcript}"` : ''}
Monte sugestões exatas em gramas/unidades para fechar os macros restantes do dia.`
      : `MODO: REGISTRAR REFEIÇÃO E CALCULAR META.
Relato do aluno: "${transcript}"
Período padrão sugerido (se não citado no relato): ${defaultPeriod}.
Aluno: ${input.studentName || 'Atleta'}${input.studentWeightKg ? ` (${input.studentWeightKg} kg)` : ''}.
Já consumido hoje ANTES desta refeição: ${currentTotals.kcal} kcal | Proteína: ${currentTotals.protein}g | Carboidrato: ${currentTotals.carbs}g | Gordura: ${currentTotals.fat}g | Fibras: ${currentTotals.fiber}g.
${
  goal
    ? `Meta diária (${goal.objective}): ${goal.calories} kcal | Proteína: ${goal.proteinG}g | Carboidrato: ${goal.carbsG}g | Gordura: ${goal.fatG}g | Fibras: ${goal.fiberG}g.`
    : 'Sem meta diária definida.'
}
Extraia cada alimento consumido com seus macros reais e calcule quanto faltará (após esta refeição) para bater a meta, com sugestões práticas para completar o dia.`;

  const foodItemSchema = {
    type: Type.OBJECT,
    properties: {
      foodName: { type: Type.STRING, description: 'Nome claro do alimento em português' },
      quantity: { type: Type.NUMBER, description: 'Quantidade numérica (ex: 150, 2, 1.5)' },
      unitLabel: {
        type: Type.STRING,
        description: 'Unidade curta (ex: g, ml, unidade, fatia, colher sopa, concha, scoop)',
      },
      gramsEquivalent: { type: Type.NUMBER, description: 'Peso equivalente total em gramas/ml' },
      kcal: { type: Type.NUMBER, description: 'Calorias totais da porção' },
      protein: { type: Type.NUMBER, description: 'Proteínas em gramas' },
      carbs: { type: Type.NUMBER, description: 'Carboidratos em gramas' },
      fat: { type: Type.NUMBER, description: 'Gorduras totais em gramas' },
      fiber: { type: Type.NUMBER, description: 'Fibras em gramas' },
      confidenceNote: {
        type: Type.STRING,
        description: 'Nota curta opcional sobre a estimativa de porção (máx 60 caracteres)',
      },
    },
    required: ['foodName', 'quantity', 'unitLabel', 'gramsEquivalent', 'kcal', 'protein', 'carbs', 'fat', 'fiber'],
  };

  const suggestionSchema = {
    type: Type.OBJECT,
    properties: {
      foodName: { type: Type.STRING },
      quantity: { type: Type.NUMBER },
      unitLabel: { type: Type.STRING },
      gramsEquivalent: { type: Type.NUMBER },
      kcal: { type: Type.NUMBER },
      protein: { type: Type.NUMBER },
      carbs: { type: Type.NUMBER },
      fat: { type: Type.NUMBER },
      fiber: { type: Type.NUMBER },
      reason: { type: Type.STRING, description: 'Motivo curto (ex: Fecha +32g de proteína com pouca gordura)' },
    },
    required: [
      'foodName',
      'quantity',
      'unitLabel',
      'gramsEquivalent',
      'kcal',
      'protein',
      'carbs',
      'fat',
      'fiber',
      'reason',
    ],
  };

  const { result: response, model: modelUsed } = await withTransientRetry(() =>
    runWithGeminiModelFallback(GEMINI_FALLBACK_MODELS, undefined, (ai, model) =>
      ai.models.generateContent({
        model,
        contents: promptText,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedPeriod: {
                type: Type.STRING,
                description: 'Um entre: cafe, almoco, lanches, jantar, extra',
              },
              mealTitle: {
                type: Type.STRING,
                description: 'Nome amigável da refeição (ex: Almoço, Café da Manhã, Pós-treino)',
              },
              items: {
                type: Type.ARRAY,
                items: foodItemSchema,
              },
              goalAnalysis: {
                type: Type.OBJECT,
                properties: {
                  status: {
                    type: Type.STRING,
                    description: 'Um entre: abaixo, no_alvo, acima, sem_meta',
                  },
                  summary: {
                    type: Type.STRING,
                    description: 'Resumo curto em 1-2 frases sobre o progresso até a meta diária',
                  },
                  suggestions: {
                    type: Type.ARRAY,
                    items: suggestionSchema,
                  },
                },
                required: ['status', 'summary', 'suggestions'],
              },
            },
            required: ['detectedPeriod', 'mealTitle', 'items', 'goalAnalysis'],
          },
        },
      })
    )
  );

  const rawText = (response.text || '').trim();
  if (!rawText) {
    throw new Error('A IA retornou uma resposta vazia. Tente descrever sua refeição novamente.');
  }

  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    parsed = JSON.parse(cleaned);
  }

  const detectedPeriod: MealPeriodKey = VALID_PERIODS.includes(parsed?.detectedPeriod)
    ? parsed.detectedPeriod
    : defaultPeriod;

  const mealTitle = String(parsed?.mealTitle || '').trim() || periodDefaultLabel(detectedPeriod);

  const rawItems: any[] = Array.isArray(parsed?.items) ? parsed.items : [];
  const items: AiParsedMealItem[] = rawItems
    .filter((item) => item && String(item.foodName || '').trim().length > 0)
    .slice(0, 20)
    .map((item) => ({
      foodName: String(item.foodName).trim().slice(0, 100),
      quantity: Math.max(0.1, round1(item.quantity || 1)),
      unitLabel: String(item.unitLabel || 'g').trim().slice(0, 30),
      gramsEquivalent: Math.max(1, round0(item.gramsEquivalent || item.quantity || 100)),
      kcal: round0(item.kcal),
      protein: round1(item.protein),
      carbs: round1(item.carbs),
      fat: round1(item.fat),
      fiber: round1(item.fiber),
      confidenceNote: item.confidenceNote ? String(item.confidenceNote).trim().slice(0, 80) : undefined,
    }));

  const mealTotals: AiMealMacroTotals = items.reduce(
    (acc, item) => ({
      kcal: acc.kcal + item.kcal,
      protein: round1(acc.protein + item.protein),
      carbs: round1(acc.carbs + item.carbs),
      fat: round1(acc.fat + item.fat),
      fiber: round1(acc.fiber + item.fiber),
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
  );

  const rawSuggestions: any[] = Array.isArray(parsed?.goalAnalysis?.suggestions)
    ? parsed.goalAnalysis.suggestions
    : [];
  const suggestions: AiGoalSuggestionItem[] = rawSuggestions
    .filter((s) => s && String(s.foodName || '').trim().length > 0)
    .slice(0, 5)
    .map((s) => ({
      foodName: String(s.foodName).trim().slice(0, 100),
      quantity: Math.max(0.1, round1(s.quantity || 1)),
      unitLabel: String(s.unitLabel || 'g').trim().slice(0, 30),
      gramsEquivalent: Math.max(1, round0(s.gramsEquivalent || s.quantity || 100)),
      kcal: round0(s.kcal),
      protein: round1(s.protein),
      carbs: round1(s.carbs),
      fat: round1(s.fat),
      fiber: round1(s.fiber),
      reason: String(s.reason || 'Ajuda a equilibrar seus macros do dia.').trim().slice(0, 140),
    }));

  // Compute authoritative goal status based on exact arithmetic
  let status: 'abaixo' | 'no_alvo' | 'acima' | 'sem_meta' = 'sem_meta';
  if (goal) {
    const projectedKcal = currentTotals.kcal + mealTotals.kcal;
    const ratio = projectedKcal / goal.calories;
    if (ratio >= 0.92 && ratio <= 1.08) {
      status = 'no_alvo';
    } else if (ratio > 1.08) {
      status = 'acima';
    } else {
      status = 'abaixo';
    }
  }

  const summary =
    String(parsed?.goalAnalysis?.summary || '').trim() ||
    (goal
      ? `Com esta refeição você chega a ${currentTotals.kcal + mealTotals.kcal} de ${goal.calories} kcal.`
      : `Refeição calculada com ${mealTotals.kcal} kcal (${mealTotals.protein}g P · ${mealTotals.carbs}g C · ${mealTotals.fat}g G).`);

  return {
    transcript,
    detectedPeriod,
    mealTitle,
    modelUsed,
    items,
    mealTotals,
    goalAnalysis: {
      status,
      summary,
      suggestions,
    },
  };
}
