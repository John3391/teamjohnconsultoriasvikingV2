import express from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

async function startServer() {
  const app = express();
  const port = process.env.PORT || 3000;

  app.use(express.json({ limit: '10mb' }));

  // AI Viking Coach Endpoint
  app.post('/api/ai-coach', async (req, res) => {
    try {
      const { prompt, studentData } = req.body;
      const apiKey = process.env.GEMINI_API_KEY;

      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        return res.status(500).json({
          error: 'GEMINI_API_KEY não configurada no servidor. Por favor configure no painel de Secrets.',
        });
      }

      const ai = new GoogleGenAI({ apiKey });

      const systemInstruction = `Você é o "Mimir - O Sábio Viking", assistente técnico da Team John Consultorias.
Você é um mestre em periodização de força (Powerlifting, Hipertrofia, Preparação Física) com tom encorajador, sábio e Viking (usando metáforas de força, clã, batalha e sabedoria).
Forneça análises práticas de e1RM, cálculo de progressão, sugestões de RPE, estratégias de deload e conselhos de execução técnica.
Responda sempre em Português do Brasil com formatação limpa (marcacões concisas, sem rodeios desnecessários).

Dados do Aluno (se aplicável):
${studentData ? JSON.stringify(studentData, null, 2) : 'Nenhum perfil específico fornecido.'}`;

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [
          { role: 'user', parts: [{ text: `${systemInstruction}\n\nPergunta/Solicitação: ${prompt}` }] },
        ],
      });

      const text = response.text || 'Não foi possível gerar uma resposta no momento.';
      res.json({ text });
    } catch (err: any) {
      console.error('Error in /api/ai-coach:', err);
      res.status(500).json({ error: err.message || 'Erro ao comunicar com a IA.' });
    }
  });

  // Serve Vite in development mode
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, port: 3000, host: '0.0.0.0' },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static('dist'));
    app.get('*', (_req, res) => {
      res.sendFile('dist/index.html', { root: '.' });
    });
  }

  app.listen(port, () => {
    console.log(`Server running on http://0.0.0.0:${port}`);
  });
}

startServer();
