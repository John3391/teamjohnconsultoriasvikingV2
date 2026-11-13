import express from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

dotenv.config();

const CHAT_UPLOADS_DIR = path.resolve(process.cwd(), 'uploads', 'chat');
fs.mkdirSync(CHAT_UPLOADS_DIR, { recursive: true });

async function startServer() {
  const app = express();
  const port = process.env.PORT || 3000;

  app.use('/api/chat/media', express.static(CHAT_UPLOADS_DIR, { maxAge: '7d' }));

  app.post(
    '/api/chat/upload',
    express.raw({
      type: ['video/*', 'image/*', 'audio/*', 'application/octet-stream'],
      limit: '60mb',
    }),
    (req, res) => {
      try {
        const buffer = req.body as Buffer;
        if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
          return res.status(400).json({ error: 'Arquivo vazio ou formato inválido.' });
        }

        const contentType = String(req.headers['content-type'] || 'application/octet-stream').toLowerCase();
        const rawName = String(req.query.name || req.headers['x-file-name'] || 'midia');
        const extFromName = path.extname(rawName).toLowerCase().replace(/[^.a-z0-9]/g, '');

        let mediaType: 'video' | 'image' | 'audio' = 'video';
        let defaultExt = '.mp4';
        if (contentType.startsWith('image/')) {
          mediaType = 'image';
          defaultExt = contentType.includes('png') ? '.png' : contentType.includes('webp') ? '.webp' : '.jpg';
        } else if (contentType.startsWith('audio/')) {
          mediaType = 'audio';
          defaultExt = contentType.includes('ogg') ? '.ogg' : contentType.includes('mp4') ? '.m4a' : '.webm';
        } else if (contentType.startsWith('video/')) {
          mediaType = 'video';
          defaultExt = contentType.includes('quicktime') ? '.mov' : contentType.includes('webm') ? '.webm' : '.mp4';
        } else if (['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(extFromName)) {
          mediaType = 'image';
          defaultExt = extFromName;
        } else if (['.mp3', '.wav', '.ogg', '.m4a', '.aac'].includes(extFromName)) {
          mediaType = 'audio';
          defaultExt = extFromName;
        } else if (['.mp4', '.mov', '.webm', '.m4v'].includes(extFromName)) {
          mediaType = 'video';
          defaultExt = extFromName;
        } else {
          return res.status(400).json({ error: 'Tipo de mídia não suportado. Envie vídeo, imagem ou áudio.' });
        }

        const safeExt = extFromName && extFromName.length <= 8 ? extFromName : defaultExt;
        const fileName = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${safeExt}`;
        const destPath = path.join(CHAT_UPLOADS_DIR, fileName);
        fs.writeFileSync(destPath, buffer);

        res.json({
          url: `/api/chat/media/${fileName}`,
          mediaType,
          name: path.basename(rawName).slice(0, 200),
          size: buffer.length,
        });
      } catch (err: any) {
        console.error('Error in /api/chat/upload:', err);
        res.status(500).json({ error: err?.message || 'Falha ao salvar mídia no servidor.' });
      }
    }
  );

  app.use(express.json({ limit: '10mb' }));

  // AI Viking Coach Endpoint
  app.post('/api/ai-coach', async (req, res) => {
    try {
      const { prompt, studentData } = req.body || {};
      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        return res.status(400).json({
          error: 'Envie uma pergunta ou solicitação válida para o Mimir.',
        });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        return res.status(500).json({
          error: 'GEMINI_API_KEY não configurada no servidor. Configure a chave no painel de Secrets.',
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
          await new Promise((resolve) => setTimeout(resolve, 800 * attempt));
        }
      }

      if (!response) {
        throw lastErr || new Error('Falha ao obter resposta da IA.');
      }

      const text = response.text?.trim();
      if (!text) {
        return res.status(502).json({
          error: 'A IA retornou uma resposta vazia. Tente reformular sua pergunta.',
        });
      }

      res.json({ text });
    } catch (err: any) {
      console.error('Error in /api/ai-coach:', err);
      const rawMessage = err?.message || 'Erro ao comunicar com a IA.';
      let friendlyMessage = rawMessage;
      try {
        const parsed = JSON.parse(rawMessage);
        if (parsed?.error?.message) {
          friendlyMessage = parsed.error.message;
        }
      } catch {
        // Keep rawMessage
      }
      const status = typeof err?.status === 'number' && err.status >= 400 ? err.status : 500;
      res.status(status).json({ error: friendlyMessage });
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
