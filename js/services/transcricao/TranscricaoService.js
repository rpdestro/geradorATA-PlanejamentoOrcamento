/**
 * TranscricaoService.js — transcreve gravações (áudio ou vídeo) no próprio
 * navegador com o Whisper, sem enviar o áudio a servidores.
 *
 * Fluxo: arquivo → decodificação e conversão para 16 kHz mono (OfflineAudioContext)
 * → janelas de até 30 s cortadas nas pausas → Web Worker (Whisper) → trechos com tempo.
 * O worker e a decodificação são injetáveis para permitir testes com mocks.
 */
import { proximoSegmento, temFala, paraMono, TAXA_WHISPER } from './AudioSegmenter.js';
import { ajustarTrechos } from './TranscricaoTexto.js';

/** Fala não transcrita maior que isto no fim da janela é reprocessada na janela seguinte. */
export const LACUNA_MAXIMA_S = 1.5;

/** Maior tempo final (válido) entre os trechos devolvidos pelo Whisper, relativo à janela. */
export function ultimoTempoConcluido(saida) {
  let maior = null;
  for (const c of saida?.chunks ?? []) {
    const fim = Array.isArray(c.timestamp) ? c.timestamp[1] : null;
    if (fim !== null && fim !== undefined && Number.isFinite(Number(fim)) && (maior === null || Number(fim) > maior)) maior = Number(fim);
  }
  return maior;
}

export const TAMANHO_MAXIMO_ARQUIVO = 1024 * 1024 * 1024; // 1 GB
export const EXTENSOES_ACEITAS = ['.mp3', '.m4a', '.mp4', '.wav', '.ogg', '.oga', '.opus', '.webm', '.aac', '.flac', '.3gp', '.mov'];

export class ErroCancelado extends Error {
  constructor() { super('Transcrição cancelada.'); this.name = 'AbortError'; }
}

/** Confere tamanho e tipo do arquivo antes de decodificar. Retorna lista de problemas. */
export function validarArquivo(arquivo) {
  if (!arquivo) return ['Selecione um arquivo de áudio ou vídeo.'];
  const erros = [];
  const nome = String(arquivo.name ?? '').toLowerCase();
  const tipoOk = /^(audio|video)\//.test(arquivo.type ?? '') || EXTENSOES_ACEITAS.some((ext) => nome.endsWith(ext));
  if (!tipoOk) erros.push('Formato não reconhecido. Use MP3, M4A, MP4, WAV, OGG ou WEBM.');
  if (!(arquivo.size > 0)) erros.push('O arquivo está vazio.');
  else if (arquivo.size > TAMANHO_MAXIMO_ARQUIVO) erros.push('Arquivo maior que 1 GB. Grave somente o áudio ou divida a gravação em partes.');
  return erros;
}

/**
 * Decodifica o arquivo e devolve o áudio mono a 16 kHz.
 * @param {Blob} arquivo
 * @param {{OfflineAudioContext?: Function}} [deps]
 * @returns {Promise<Float32Array>}
 */
export async function decodificarArquivo(arquivo, { OfflineAudioContext: Ctx = globalThis.OfflineAudioContext } = {}) {
  if (!Ctx) throw new Error('Este navegador não consegue decodificar áudio. Use o Google Chrome ou o Microsoft Edge atualizados.');
  const bytes = await arquivo.arrayBuffer();
  const ctx = new Ctx(1, 1, TAXA_WHISPER);
  let buffer;
  try {
    buffer = await ctx.decodeAudioData(bytes);
  } catch {
    throw new Error('Não foi possível ler o áudio deste arquivo. Verifique se não está corrompido ou converta-o para MP3/M4A.');
  }
  const canais = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) canais.push(buffer.getChannelData(c));
  return paraMono(canais);
}

export class TranscricaoService {
  /**
   * @param {{criarWorker?: () => Worker, agora?: () => number}} [deps]
   */
  constructor({ criarWorker, agora = () => Date.now() } = {}) {
    this.criarWorker = criarWorker ?? (() => new Worker(new URL('../../workers/whisper.worker.js', import.meta.url), { type: 'module' }));
    this.agora = agora;
    this.worker = null;
    this.pendentes = new Map();
    this.proximoId = 1;
    this.aoProgressoModelo = null;
    this.perfilCarregado = null;
    this.ativo = false;
  }

  _garantirWorker() {
    if (this.worker) return this.worker;
    const w = this.criarWorker();
    w.onmessage = (ev) => this._aoMensagem(ev.data);
    w.onerror = (ev) => {
      ev?.preventDefault?.();
      this._falharTodos(new Error(`Falha no processamento da transcrição: ${ev?.message ?? 'erro desconhecido'}`));
      this._descartarWorker();
    };
    this.worker = w;
    return w;
  }

  _aoMensagem(msg) {
    if (!msg) return;
    if (msg.tipo === 'progresso-modelo') { this.aoProgressoModelo?.(msg); return; }
    const p = this.pendentes.get(msg.id);
    if (!p) return;
    this.pendentes.delete(msg.id);
    if (msg.tipo === 'erro') p.reject(new Error(msg.mensagem));
    else p.resolve(msg);
  }

  _pedir(mensagem, transferir = []) {
    const w = this._garantirWorker();
    const id = this.proximoId++;
    return new Promise((resolve, reject) => {
      this.pendentes.set(id, { resolve, reject });
      w.postMessage({ ...mensagem, id }, transferir);
    });
  }

  _falharTodos(erro) {
    for (const p of this.pendentes.values()) p.reject(erro);
    this.pendentes.clear();
  }

  _descartarWorker() {
    this.worker?.terminate?.();
    this.worker = null;
    this.perfilCarregado = null;
  }

  /** Carrega (ou reaproveita) o modelo do perfil. */
  async carregarModelo(perfil, { aoProgressoModelo } = {}) {
    this.aoProgressoModelo = aoProgressoModelo ?? null;
    if (this.perfilCarregado?.perfil === perfil) return this.perfilCarregado;
    const r = await this._pedir({ tipo: 'carregar', perfil });
    this.perfilCarregado = { perfil, dispositivo: r.dispositivo, modelo: r.modelo };
    return this.perfilCarregado;
  }

  /**
   * Transcreve o áudio inteiro, entregando os trechos à medida que ficam prontos.
   * @param {Float32Array} amostras  mono, 16 kHz
   * @param {{perfil:string, inicioS?:number, aoTrechos?:Function, aoProgresso?:Function, aoProgressoModelo?:Function}} opcoes
   *   inicioS: retoma a partir deste ponto (segmentos já processados são pulados).
   * @returns {Promise<{dispositivo:string, processadoS:number, totalS:number}>}
   */
  async transcrever(amostras, { perfil, inicioS = 0, aoTrechos, aoProgresso, aoProgressoModelo } = {}) {
    if (this.ativo) throw new Error('Já existe uma transcrição em andamento.');
    if (!(amostras?.length > 0)) throw new Error('O arquivo não contém áudio.');
    this.ativo = true;
    this.cancelado = false;
    try {
      const totalS = amostras.length / TAXA_WHISPER;
      aoProgresso?.({ fase: 'modelo', processadoS: inicioS, totalS });
      const { dispositivo } = await this.carregarModelo(perfil, { aoProgressoModelo });

      const n = amostras.length;
      const t0 = this.agora();
      const audioInicial = inicioS;
      let processadoS = inicioS;
      let pos = Math.min(n, Math.max(0, Math.round(inicioS * TAXA_WHISPER)));
      aoProgresso?.({ fase: 'transcrevendo', processadoS, totalS, decorridoMs: 0, restanteMs: null, dispositivo });

      while (pos < n) {
        if (this.cancelado) throw new ErroCancelado();
        const s = proximoSegmento(amostras, TAXA_WHISPER, pos);
        let proximo = s.fim;
        if (!s.silencio) {
          const fatia = amostras.slice(s.inicio, s.fim);
          const r = await this._pedir({ tipo: 'transcrever', amostras: fatia }, [fatia.buffer]);
          if (this.cancelado) throw new ErroCancelado();
          let trechos = ajustarTrechos(r, s);
          // O Whisper às vezes para antes do fim da janela. Se ainda houver fala depois
          // do último tempo transcrito, a próxima janela começa nesse ponto (como no Whisper original).
          const ultimo = ultimoTempoConcluido(r);
          if (ultimo !== null && ultimo >= 1 && s.fimS - s.inicioS - ultimo > LACUNA_MAXIMA_S) {
            const corte = s.inicio + Math.round(ultimo * TAXA_WHISPER);
            if (temFala(amostras, TAXA_WHISPER, corte, s.fim)) {
              proximo = corte;
              trechos = trechos.filter((t) => t.inicio < s.inicioS + ultimo - 0.01);
            }
          }
          if (trechos.length) await aoTrechos?.(trechos, proximo / TAXA_WHISPER);
        }
        pos = proximo;
        processadoS = pos / TAXA_WHISPER;
        const decorridoMs = this.agora() - t0;
        const feito = processadoS - audioInicial;
        const restanteMs = feito > 0 ? Math.round((decorridoMs / feito) * (totalS - processadoS)) : null;
        aoProgresso?.({ fase: 'transcrevendo', processadoS, totalS, decorridoMs, restanteMs, dispositivo });
      }
      return { dispositivo, processadoS: totalS, totalS };
    } finally {
      this.ativo = false;
    }
  }

  /** Interrompe imediatamente: encerra o worker (o modelo continua no cache do navegador). */
  cancelar() {
    if (!this.ativo) return;
    this.cancelado = true;
    this._falharTodos(new ErroCancelado());
    this._descartarWorker();
  }
}
