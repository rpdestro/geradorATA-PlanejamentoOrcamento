/**
 * AudioSegmenter.js — preparação do áudio para o Whisper (funções puras).
 *
 * O Whisper processa janelas de até 30 segundos. Para não cortar palavras ao
 * meio, cada corte é feito no ponto de menor energia (pausa) dentro dos
 * últimos segundos da janela. Trechos de silêncio são marcados para serem
 * pulados: economizam tempo e evitam "alucinações" do modelo.
 */

export const TAXA_WHISPER = 16000;

export const OPCOES_SEGMENTACAO = Object.freeze({
  maxS: 30,          // duração máxima de cada janela
  buscaS: 6,         // procura a pausa nos últimos N segundos da janela
  quadroS: 0.1,      // tamanho do quadro de análise de energia
  limiarSilencio: 0.005, // RMS abaixo disso (~ -46 dBFS) é considerado silêncio
});

/** Energia RMS de amostras[inicio, fim). */
export function rms(amostras, inicio = 0, fim = amostras.length) {
  const a = Math.max(0, inicio);
  const b = Math.min(amostras.length, fim);
  if (b <= a) return 0;
  let soma = 0;
  for (let i = a; i < b; i++) soma += amostras[i] * amostras[i];
  return Math.sqrt(soma / (b - a));
}

/**
 * Mistura os canais em um único canal (média).
 * @param {Float32Array[]} canais
 * @returns {Float32Array}
 */
export function paraMono(canais) {
  if (!Array.isArray(canais) || canais.length === 0) return new Float32Array(0);
  if (canais.length === 1) return canais[0];
  const n = Math.min(...canais.map((c) => c.length));
  const saida = new Float32Array(n);
  for (const c of canais) {
    for (let i = 0; i < n; i++) saida[i] += c[i];
  }
  for (let i = 0; i < n; i++) saida[i] /= canais.length;
  return saida;
}

/**
 * Divide o áudio em janelas de até `maxS` segundos, cortando nas pausas.
 * @param {Float32Array} amostras  áudio mono
 * @param {number} taxa            amostras por segundo
 * @returns {{inicio:number, fim:number, inicioS:number, fimS:number, silencio:boolean}[]}
 */
export function planejarSegmentos(amostras, taxa = TAXA_WHISPER, opcoes = {}) {
  const segmentos = [];
  const n = amostras?.length ?? 0;
  let inicio = 0;
  validarOpcoes(taxa, opcoes);
  while (inicio < n) {
    const s = proximoSegmento(amostras, taxa, inicio, opcoes);
    segmentos.push(s);
    inicio = s.fim;
  }
  return segmentos;
}

function validarOpcoes(taxa, opcoes) {
  if (!Number.isFinite(taxa) || taxa <= 0) throw new RangeError('Taxa de amostragem inválida.');
  const o = { ...OPCOES_SEGMENTACAO, ...opcoes };
  if (!(o.maxS > 0) || !(o.buscaS >= 0) || o.buscaS >= o.maxS) throw new RangeError('Opções de segmentação inválidas.');
  return o;
}

/**
 * Calcula a janela que começa em `inicio` (índice de amostra).
 * Usado em laço pela transcrição, que pode recuar o início da janela seguinte
 * quando o modelo para antes do fim da janela.
 */
export function proximoSegmento(amostras, taxa, inicio, opcoes = {}) {
  const o = validarOpcoes(taxa, opcoes);
  const n = amostras.length;
  const max = Math.round(o.maxS * taxa);
  const busca = Math.round(o.buscaS * taxa);
  const quadro = Math.max(1, Math.round(o.quadroS * taxa));
  const fimMax = Math.min(inicio + max, n);
  let fim = fimMax;
  if (fimMax < n && busca > 0) {
    let menor = Infinity;
    for (let q = fimMax - quadro; q >= fimMax - busca && q > inicio; q -= quadro) {
      const e = rms(amostras, q, q + quadro);
      if (e < menor) { menor = e; fim = q + Math.floor(quadro / 2); }
    }
  }
  return {
    inicio,
    fim,
    inicioS: inicio / taxa,
    fimS: fim / taxa,
    silencio: energiaMaxima(amostras, inicio, fim, quadro) < o.limiarSilencio,
  };
}

/** Há fala (energia acima do limiar de silêncio) em amostras[inicio, fim)? */
export function temFala(amostras, taxa, inicio, fim, opcoes = {}) {
  const o = { ...OPCOES_SEGMENTACAO, ...opcoes };
  const quadro = Math.max(1, Math.round(o.quadroS * taxa));
  return energiaMaxima(amostras, inicio, fim, quadro) >= o.limiarSilencio;
}

/** Maior energia RMS entre os quadros do intervalo: uma única fala curta já marca o trecho como não silencioso. */
export function energiaMaxima(amostras, inicio, fim, quadro) {
  let maior = 0;
  for (let q = inicio; q < fim; q += quadro) {
    const e = rms(amostras, q, Math.min(q + quadro, fim));
    if (e > maior) maior = e;
  }
  return maior;
}
