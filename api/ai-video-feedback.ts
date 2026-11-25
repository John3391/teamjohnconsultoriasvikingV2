import { GoogleGenAI, Type } from '@google/genai';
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
    const {
      exerciseName,
      muscleGroup,
      libraryDescription,
      method,
      methodDetail,
      studentDivision,
      studentNote,
      athleteMessage,
      frameBase64,
      frameMimeType,
    } = body || {};

    if (!exerciseName || typeof exerciseName !== 'string' || !exerciseName.trim()) {
      return sendJson(res, 400, {
        error: 'Selecione ou informe o exercício do vídeo para gerar sugestões técnicas.',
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

    const cleanFrameBase64 =
      typeof frameBase64 === 'string' && frameBase64.trim().length > 50
        ? frameBase64.replace(/^data:[^;]+;base64,/, '').trim()
        : null;

    const systemInstruction = `Você é o treinador técnico de biomecânica e força da Team John Consultorias.
Sua missão é sugerir correções técnicas básicas e práticas (Postura, Profundidade e Trajetória) para a visualização do vídeo de um aluno, tomando como BASE OBRIGATÓRIA a descrição técnica padrão da nossa biblioteca para o exercício selecionado.

Regras:
1. Baseie suas recomendações diretamente nos critérios da biblioteca fornecidos e no contexto do atleta (divisão: Raw Joelheira, Raw de Faixa ou Equipado; metodologia e anotações do treinador).
2. Se um frame (imagem capturada do vídeo) for enviado junto com o pedido, observe apenas o que está visível no frame (alinhamento de tronco/coluna, posição do quadril/joelhos, posição da barra/cotovelos) sem inventar detalhes que o ângulo não mostra. Caso não haja frame ou o ângulo limite alguma leitura, seja honesto e indique o que checar no vídeo.
3. Mantenha cada tópico objetivo, didático e acionável (2 a 3 frases curtas em Português do Brasil) para que treinador e aluno identifiquem erros comuns rapidamente.
4. Gere também um checklist com 3 pontos rápidos de verificação e uma mensagem curta e encorajadora ("resumoChat") pronta para enviar ao aluno no chat.`;

    const textPrompt = `Analise tecnicamente o vídeo do exercício abaixo com base no padrão da nossa biblioteca:

- Exercício: ${exerciseName.trim()}
- Grupo Muscular: ${muscleGroup || 'Não especificado'}
- Descrição Padrão da Biblioteca (Postura / Profundidade / Trajetória): ${
      libraryDescription || 'Execução controlada com alinhamento neutro e amplitude completa.'
    }
${method ? `- Metodologia Prescrita: ${method}${methodDetail ? ` (${methodDetail})` : ''}` : ''}
${studentDivision ? `- Divisão / Equipamento do Atleta: ${studentDivision}` : ''}
${studentNote ? `- Observação Técnica Fixa do Treinador para este Atleta: ${studentNote}` : ''}
${athleteMessage ? `- Comentário do Aluno ao Enviar o Vídeo: "${athleteMessage}"` : ''}
${
  cleanFrameBase64
    ? '- Frame capturado do vídeo anexado nesta requisição: considere o posicionamento visível no frame comparado ao padrão da biblioteca.'
    : '- Nenhum frame visual anexado (vídeo externo ou sem pausa): forneça os ajustes prioritários de postura, profundidade e trajetória conforme o padrão da biblioteca e o contexto acima.'
}`;

    const contents: any = cleanFrameBase64
      ? [
          {
            inlineData: {
              mimeType:
                typeof frameMimeType === 'string' && frameMimeType.startsWith('image/')
                  ? frameMimeType
                  : 'image/jpeg',
              data: cleanFrameBase64,
            },
          },
          textPrompt,
        ]
      : textPrompt;

    const maxAttempts = 3;
    let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
    let lastErr: any = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                postura: {
                  type: Type.STRING,
                  description: 'Correções básicas de postura, setup, bracing e alinhamento.',
                },
                profundidade: {
                  type: Type.STRING,
                  description:
                    'Correções básicas de profundidade, amplitude e controle no ponto inferior.',
                },
                trajetoria: {
                  type: Type.STRING,
                  description:
                    'Correções básicas de trajetória da barra/carga e simetria de movimento.',
                },
                checklist: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: 'Lista com 3 pontos rápidos de atenção durante a revisão do vídeo.',
                },
                resumoChat: {
                  type: Type.STRING,
                  description:
                    'Mensagem curta e clara em Português pronta para responder ao aluno no chat.',
                },
              },
              required: ['postura', 'profundidade', 'trajetoria', 'checklist', 'resumoChat'],
            },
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
      throw lastErr || new Error('Falha ao obter análise técnica da IA.');
    }

    const rawText = response.text?.trim();
    if (!rawText) {
      return sendJson(res, 502, {
        error: 'A IA retornou uma resposta vazia. Tente novamente.',
      });
    }

    let parsed: any;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return sendJson(res, 502, {
        error: 'Não foi possível estruturar a resposta técnica da IA.',
      });
    }

    return sendJson(res, 200, {
      postura: String(parsed.postura || ''),
      profundidade: String(parsed.profundidade || ''),
      trajetoria: String(parsed.trajetoria || ''),
      checklist: Array.isArray(parsed.checklist)
        ? parsed.checklist.map((item: any) => String(item)).slice(0, 5)
        : [],
      resumoChat: String(parsed.resumoChat || ''),
      usedFrame: Boolean(cleanFrameBase64),
    });
  } catch (err: any) {
    const rawMessage = err?.message || 'Erro ao analisar vídeo com IA.';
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
