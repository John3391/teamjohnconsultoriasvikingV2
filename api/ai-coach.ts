import { GoogleGenAI } from '@google/genai';
import {
  ApiRequest,
  ApiResponse,
  handlePreflight,
  readJsonBody,
  sendJson,
} from './_lib/dbSync.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Método não permitido.' });
  }

  try {
    const body = await readJsonBody(req);
    const { prompt, studentData } = body || {};
    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return sendJson(res, 400, {
        error: 'Envie uma pergunta ou solicitação válida para o Mimir.',
      });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return sendJson(res, 500, {
        error: 'GEMINI_API_KEY não configurada no servidor.',
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const systemInstruction = `Você é o "Mimir - O Sábio Viking", assistente técnico da Team John Consultorias.
Você é um mestre em periodização de força (Powerlifting Raw Joelheira, Raw com Faixa e Equipado, Hipertrofia e Preparação Física) com tom encorajador, sábio e Viking (usando metáforas de força, clã, batalha e sabedoria sem exagerar a ponto de prejudicar a clareza).
Forneça análises práticas de e1RM, cálculo de progressão, sugestões de RPE, estratégias de deload, ajuste de equipamentos (faixas, macaquinho, camisa de supino) e conselhos de execução técnica.
Responda sempre em Português do Brasil com formatação limpa, objetiva e direta ao ponto.

Dados do Aluno (se aplicável):
${studentData ? JSON.stringify(studentData, null, 2) : 'Nenhum perfil específico fornecido.'}`;

    const maxAttempts = 3;
    let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
    let lastErr: any = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt.trim(),
          config: {
            systemInstruction,
          },
        });
        break;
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

    if (!response) {
      throw lastErr || new Error('Falha ao obter resposta da IA.');
    }

    const text = response.text?.trim();
    if (!text) {
      return sendJson(res, 502, {
        error: 'A IA retornou uma resposta vazia. Tente reformular sua pergunta.',
      });
    }

    return sendJson(res, 200, { text });
  } catch (err: any) {
    const rawMessage = err?.message || 'Erro ao comunicar com a IA.';
    let friendlyMessage = rawMessage;
    try {
      const parsed = JSON.parse(rawMessage);
      if (parsed?.error?.message) {
        friendlyMessage = parsed.error.message;
      }
    } catch {}
    const status = typeof err?.status === 'number' && err.status >= 400 ? err.status : 500;
    return sendJson(res, status, { error: friendlyMessage });
  }
}
