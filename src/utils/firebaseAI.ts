import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  Schema,
  type AI,
  type GenerativeModel,
  type ModelParams,
  type Part,
} from 'firebase/ai';
import { firebaseApp } from './firebase';
import type { MealPeriod } from '../types';

export const FIREBASE_AI_DEFAULT_MODEL = 'gemini-2.5-flash';

let aiInstance: AI | null = null;

/**
 * Returns the shared Firebase AI Logic client bound to the project's FirebaseApp.
 */
export function getFirebaseAI(): AI {
  if (!aiInstance) {
    aiInstance = getAI(firebaseApp, { backend: new GoogleAIBackend() });
  }
  return aiInstance;
}

/**
 * Creates a Firebase AI Logic GenerativeModel instance (defaults to gemini-2.5-flash).
 */
export function getFirebaseAIModel(
  params?: Partial<Omit<ModelParams, 'model'>> & { model?: string }
): GenerativeModel {
  const ai = getFirebaseAI();
  return getGenerativeModel(ai, {
    model: params?.model || FIREBASE_AI_DEFAULT_MODEL,
    ...params,
  });
}

/**
 * Normalizes Firebase AI Logic SDK errors into actionable Portuguese messages.
 */
export function formatFirebaseAIError(err: unknown, fallback = 'Erro ao consultar o Firebase AI Logic.'): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();

  if (
    lower.includes('api-not-enabled') ||
    lower.includes('firebaseai.googleapis.com') ||
    lower.includes('generative language api has not been used') ||
    lower.includes('service_disabled')
  ) {
    return 'O Firebase AI Logic ainda não está ativado neste projeto Firebase. Ative o Firebase AI Logic (Gemini Developer API) no Console do Firebase para usar chamadas diretas pelo Firebase.';
  }

  if (lower.includes('403') || lower.includes('permission') || lower.includes('app-check')) {
    return 'Acesso bloqueado pelo Firebase AI Logic (verifique se o serviço e o App Check estão configurados no Console do Firebase).';
  }

  if (lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted')) {
    return 'Limite de cota do Firebase AI Logic atingido no momento. Aguarde alguns instantes e tente novamente.';
  }

  if (lower.includes('network') || lower.includes('failed to fetch') || lower.includes('offline')) {
    return 'Sem conexão com a internet para consultar o Firebase AI Logic.';
  }

  return raw.trim() || fallback;
}

/**
 * Streams a technical coaching answer from Mimir using Firebase AI Logic (firebase/ai).
 */
export async function askMimirViaFirebaseAI(
  prompt: string,
  studentData: Record<string, unknown> | null,
  onStreamChunk?: (accumulatedText: string) => void
): Promise<string> {
  const systemInstruction = `Você é o "Mimir - O Sábio Viking", assistente técnico da Team John Consultorias.
Você é um mestre em periodização de força (Powerlifting Raw Joelheira, Raw com Faixa e Equipado, Hipertrofia e Preparação Física) com tom encorajador, sábio e Viking (usando metáforas de força, clã, batalha e sabedoria sem exagerar a ponto de prejudicar a clareza).
Forneça análises práticas de e1RM, cálculo de progressão, sugestões de RPE, estratégias de deload, ajuste de equipamentos (faixas, macaquinho, camisa de supino) e conselhos de execução técnica.
Responda sempre em Português do Brasil com formatação limpa, objetiva e direta ao ponto.

Dados do Aluno (se aplicável):
${studentData ? JSON.stringify(studentData, null, 2) : 'Nenhum perfil específico fornecido.'}`;

  const model = getFirebaseAIModel({
    model: FIREBASE_AI_DEFAULT_MODEL,
    systemInstruction,
  });

  try {
    const streamResult = await model.generateContentStream(prompt.trim());
    let accumulated = '';
    for await (const chunk of streamResult.stream) {
      const piece = chunk.text();
      if (piece) {
        accumulated += piece;
        onStreamChunk?.(accumulated);
      }
    }

    const finalResponse = await streamResult.response;
    const finalText = (accumulated || finalResponse.text() || '').trim();
    if (!finalText) {
      throw new Error('O Firebase AI Logic retornou uma resposta vazia. Tente reformular sua pergunta.');
    }
    return finalText;
  } catch (err) {
    throw new Error(formatFirebaseAIError(err, 'Falha ao consultar Mimir via Firebase AI Logic.'));
  }
}

export interface FirebaseAIMealRequest {
  mode: 'parse' | 'suggest_goal';
  text?: string;
  audioBase64?: string;
  audioMimeType?: string;
  defaultPeriod: MealPeriod;
  currentTotals: {
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
  };
  macroGoal?: {
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fiberG?: number;
    objective?: string;
  } | null;
  studentName?: string;
  studentWeightKg?: number;
}

export interface FirebaseAIMealResponse {
  ok: true;
  transcript: string;
  detectedPeriod: MealPeriod;
  mealTitle: string;
  items: Array<{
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
  }>;
  goalAnalysis: {
    status: 'abaixo' | 'no_alvo' | 'acima' | 'sem_meta';
    summary: string;
    suggestions: Array<{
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
    }>;
  };
}

const mealResponseSchema = Schema.object({
  properties: {
    transcript: Schema.string({
      description: 'Transcrição limpa em português do que o atleta disse ou escreveu.',
    }),
    detectedPeriod: Schema.enumString({
      enum: ['cafe', 'almoco', 'lanches', 'jantar', 'extra'],
      description: 'Período da refeição detectado ou defaultPeriod.',
    }),
    mealTitle: Schema.string({
      description: 'Título curto da refeição em português.',
    }),
    items: Schema.array({
      items: Schema.object({
        properties: {
          foodName: Schema.string(),
          quantity: Schema.number(),
          unitLabel: Schema.string(),
          gramsEquivalent: Schema.number(),
          kcal: Schema.number(),
          protein: Schema.number(),
          carbs: Schema.number(),
          fat: Schema.number(),
          fiber: Schema.number(),
          confidenceNote: Schema.string(),
        },
        optionalProperties: ['confidenceNote'],
      }),
    }),
    goalAnalysis: Schema.object({
      properties: {
        status: Schema.enumString({
          enum: ['abaixo', 'no_alvo', 'acima', 'sem_meta'],
        }),
        summary: Schema.string(),
        suggestions: Schema.array({
          items: Schema.object({
            properties: {
              foodName: Schema.string(),
              quantity: Schema.number(),
              unitLabel: Schema.string(),
              gramsEquivalent: Schema.number(),
              kcal: Schema.number(),
              protein: Schema.number(),
              carbs: Schema.number(),
              fat: Schema.number(),
              fiber: Schema.number(),
              reason: Schema.string(),
            },
          }),
        }),
      },
    }),
  },
});

/**
 * Parses a meal from text or recorded audio and calculates macro goal gaps via Firebase AI Logic.
 */
export async function analyzeMealViaFirebaseAI(
  req: FirebaseAIMealRequest
): Promise<FirebaseAIMealResponse> {
  const model = getFirebaseAIModel({
    model: FIREBASE_AI_DEFAULT_MODEL,
    systemInstruction: `Você é um nutricionista esportivo da Team John Consultorias especialista em tabelas nutricionais brasileiras (TACO / TBCA).
Converta relatos de refeições em português (texto ou áudio) em alimentos com quantidades realistas, calorias, proteína, carboidrato, gordura e fibras.
Responda estritamente no JSON estruturado definido pelo schema.`,
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: mealResponseSchema,
    },
  });

  const goalText = req.macroGoal
    ? `Meta diária: ${req.macroGoal.calories} kcal | P: ${req.macroGoal.proteinG}g | C: ${req.macroGoal.carbsG}g | G: ${req.macroGoal.fatG}g | Fibra: ${req.macroGoal.fiberG ?? 28}g (Objetivo: ${req.macroGoal.objective || 'geral'}).`
    : 'Nenhuma meta diária definida (use status "sem_meta").';

  const promptText = `Modo: ${req.mode === 'suggest_goal' ? 'Sugerir alimentos para bater a meta restante do dia' : 'Analisar e calcular os macros da refeição relatada'}
Atleta: ${req.studentName || 'Atleta'}${req.studentWeightKg ? ` (${req.studentWeightKg} kg)` : ''}
Período padrão: ${req.defaultPeriod}
Já consumido hoje: ${req.currentTotals.kcal} kcal | P: ${req.currentTotals.protein}g | C: ${req.currentTotals.carbs}g | G: ${req.currentTotals.fat}g | Fibra: ${req.currentTotals.fiber}g.
${goalText}
Relato do atleta: ${req.text?.trim() || (req.audioBase64 ? '(Ver áudio anexado)' : '(Sem relato textual — sugira 2 a 4 alimentos práticos para fechar a meta restante)')}

Regras:
- Se o modo for "suggest_goal" e não houver alimentos relatados, deixe "items" vazio e preencha "goalAnalysis.suggestions" com 2 a 4 alimentos práticos e balanceados para fechar a meta.
- Se houver alimentos relatados (por texto ou áudio), preencha "items" com todos os alimentos identificados e forneça um "goalAnalysis.summary" objetivo e até 3 sugestões se ainda faltar macros para bater a meta.`;

  const parts: Part[] = [];
  if (req.audioBase64) {
    parts.push({
      type: 'inlineData',
      inlineData: {
        mimeType: (req.audioMimeType || 'audio/webm').split(';')[0].trim(),
        data: req.audioBase64,
      },
    });
  }
  parts.push({ type: 'text', text: promptText });

  try {
    const result = await model.generateContent(parts);
    const rawText = result.response.text()?.trim();
    if (!rawText) {
      throw new Error('O Firebase AI Logic não retornou dados nutricionais.');
    }
    const parsed = JSON.parse(rawText);
    const allowedPeriods: MealPeriod[] = ['cafe', 'almoco', 'lanches', 'jantar', 'extra'];
    const detectedPeriod: MealPeriod = allowedPeriods.includes(parsed.detectedPeriod)
      ? parsed.detectedPeriod
      : req.defaultPeriod;

    return {
      ok: true,
      transcript: String(parsed.transcript || req.text || '').trim(),
      detectedPeriod,
      mealTitle: String(parsed.mealTitle || 'Refeição'),
      items: Array.isArray(parsed.items) ? parsed.items : [],
      goalAnalysis: {
        status: parsed.goalAnalysis?.status || (req.macroGoal ? 'abaixo' : 'sem_meta'),
        summary: String(parsed.goalAnalysis?.summary || ''),
        suggestions: Array.isArray(parsed.goalAnalysis?.suggestions)
          ? parsed.goalAnalysis.suggestions
          : [],
      },
    };
  } catch (err) {
    throw new Error(formatFirebaseAIError(err, 'Não foi possível analisar a refeição via Firebase AI Logic.'));
  }
}
