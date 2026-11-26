/**
 * whisper.worker.js — executa o Whisper fora da thread da interface.
 *
 * Mensagens recebidas:
 *   {tipo:'carregar', id, perfil, preferirWebGpu}
 *   {tipo:'transcrever', id, amostras: Float32Array (16 kHz, mono, até 30 s)}
 * Mensagens enviadas:
 *   {tipo:'progresso-modelo', arquivo, carregado, total}
 *   {tipo:'pronto', id, dispositivo, modelo}
 *   {tipo:'resultado', id, text, chunks}
 *   {tipo:'erro', id, mensagem}
 */
import { URL_TRANSFORMERS, configuracaoPerfil } from '../services/transcricao/PerfisWhisper.js';

let biblioteca = null;
let transcritor = null;
let chaveCarregada = null;

async function temWebGpu() {
  try {
    if (!self.navigator?.gpu) return false;
    return Boolean(await self.navigator.gpu.requestAdapter());
  } catch {
    return false;
  }
}

async function carregar(perfil, preferirWebGpu) {
  biblioteca ??= await import(URL_TRANSFORMERS);
  const { pipeline, env } = biblioteca;
  env.allowLocalModels = false;
  env.useBrowserCache = true;

  const gpu = preferirWebGpu && await temWebGpu();
  const tentativas = gpu ? [true, false] : [false];
  let ultimoErro;
  for (const usarGpu of tentativas) {
    let cfg;
    try {
      cfg = configuracaoPerfil(perfil, usarGpu);
    } catch (e) {
      ultimoErro = e;
      continue;
    }
    const chave = `${cfg.modelo}|${cfg.dispositivo}`;
    if (transcritor && chaveCarregada === chave) return cfg;
    try {
      await transcritor?.dispose?.();
      transcritor = await pipeline('automatic-speech-recognition', cfg.modelo, {
        device: cfg.dispositivo,
        dtype: cfg.dtype,
        progress_callback: (p) => {
          if (p.status === 'progress') {
            self.postMessage({ tipo: 'progresso-modelo', arquivo: p.file, carregado: p.loaded, total: p.total });
          }
        },
      });
      chaveCarregada = chave;
      return cfg;
    } catch (e) {
      transcritor = null;
      chaveCarregada = null;
      ultimoErro = e;
    }
  }
  throw ultimoErro ?? new Error('Não foi possível carregar o modelo de reconhecimento.');
}

self.onmessage = async ({ data }) => {
  const { tipo, id } = data ?? {};
  try {
    if (tipo === 'carregar') {
      const cfg = await carregar(data.perfil, data.preferirWebGpu !== false);
      self.postMessage({ tipo: 'pronto', id, dispositivo: cfg.dispositivo, modelo: cfg.modelo });
    } else if (tipo === 'transcrever') {
      if (!transcritor) throw new Error('Modelo não carregado.');
      const saida = await transcritor(data.amostras, {
        language: 'portuguese',
        task: 'transcribe',
        return_timestamps: true,
      });
      self.postMessage({ tipo: 'resultado', id, text: saida?.text ?? '', chunks: saida?.chunks ?? [] });
    }
  } catch (e) {
    self.postMessage({ tipo: 'erro', id, mensagem: e?.message ?? String(e) });
  }
};
