/**
 * Client-side helper to record or upload audio and transcribe it via
 * server-side /api/ai-transcribe (powered by gemini-3.5-transcribe).
 */

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de áudio.'));
    reader.readAsDataURL(blob);
  });
}

export function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore unsupported check
    }
  }
  return '';
}

export async function transcribeAudioBlob(
  blob: Blob,
  options?: { context?: string; language?: string }
): Promise<string> {
  if (!blob || blob.size < 250) {
    throw new Error('Áudio muito curto. Grave por pelo menos 1 segundo ou selecione um arquivo válido.');
  }

  const audioBase64 = await blobToBase64(blob);
  const audioMimeType = blob.type || 'audio/webm';

  const res = await fetch('/api/ai-transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      audioBase64,
      audioMimeType,
      language: options?.language || 'Brazilian Portuguese',
      context: options?.context || '',
    }),
  });

  const rawText = await res.text();
  let data: { ok?: boolean; transcript?: string; error?: string } = {};
  try {
    data = JSON.parse(rawText);
  } catch {
    // Non-JSON response
  }

  if (!res.ok || !data.ok || !data.transcript) {
    throw new Error(data.error || `Falha ao transcrever áudio (${res.status}).`);
  }

  return data.transcript.trim();
}

export async function transcribeAudioUrl(
  url: string,
  options?: { context?: string; language?: string }
): Promise<string> {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error('Não foi possível baixar este áudio para transcrição.');
  }
  const blob = await resp.blob();
  return transcribeAudioBlob(blob, options);
}
