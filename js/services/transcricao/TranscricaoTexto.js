/**
 * TranscricaoTexto.js — tratamento do texto devolvido pelo Whisper (funções puras).
 */
import { gerarId } from '../../utils/Ids.js';

/**
 * Frases que o Whisper costuma "inventar" em trechos de silêncio ou ruído
 * (vêm das legendas de vídeos usadas no treinamento). Só são descartadas
 * quando formam o trecho inteiro.
 */
const ALUCINACOES = [
  /^legendas? (pela comunidade|por) .*$/i,
  /amara\.org/i,
  /^(muito )?obrigad[oa] por (assistir|ouvir)[.!]*$/i,
  /^inscreva-se( no canal)?[.!]*$/i,
  /^(tchau[,!. ]*)+$/i,
  /^\[?(m[úu]sica|aplausos|risos|sil[êe]ncio)\]?[.!]*$/i,
  /^\.+$/,
];

/** Remove repetições em laço ("e aí, e aí, e aí, e aí") e espaços extras. */
export function limparTexto(texto) {
  let t = String(texto ?? '').replace(/\s+/g, ' ').trim();
  // Mesma expressão (1 a 6 palavras) repetida 4 vezes ou mais seguidas → uma vez.
  t = t.replace(/(?<=^|\s)((?:\S+\s+){0,5}?\S+?)(?:[\s,.;]+\1(?=[\s,.;!?]|$)){3,}/giu, '$1');
  if (ALUCINACOES.some((re) => re.test(t))) return '';
  return t;
}

/** Segundos → "h:mm:ss" (ou "mm:ss" abaixo de uma hora). */
export function formatarTempo(segundos) {
  const s = Math.max(0, Math.floor(Number(segundos) || 0));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const p = (n) => String(n).padStart(2, '0');
  return hh > 0 ? `${hh}:${p(mm)}:${p(ss)}` : `${p(mm)}:${p(ss)}`;
}

/** Duração aproximada por extenso para mensagens ("1 h 05 min", "3 min", "menos de 1 min"). */
export function duracaoAproximada(ms) {
  const min = Math.round((Number(ms) || 0) / 60000);
  if (min < 1) return 'menos de 1 min';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}

/**
 * Converte a saída do Whisper para uma janela em trechos com tempo absoluto.
 * @param {{text?:string, chunks?:{timestamp:[number,number|null], text:string}[]}} saida
 * @param {{inicioS:number, fimS:number}} segmento
 */
export function ajustarTrechos(saida, segmento, criarId = gerarId) {
  const { inicioS, fimS } = segmento;
  const duracao = fimS - inicioS;
  const brutos = Array.isArray(saida?.chunks) && saida.chunks.length
    ? saida.chunks
    : [{ timestamp: [0, duracao], text: saida?.text ?? '' }];

  return brutos
    .map((c) => {
      const [a, b] = Array.isArray(c.timestamp) ? c.timestamp : [0, duracao];
      const ini = Math.min(Math.max(0, Number(a) || 0), duracao);
      const fim = b === null || b === undefined || !Number.isFinite(Number(b)) ? duracao : Math.min(Math.max(ini, Number(b)), duracao);
      return { id: criarId(), inicio: inicioS + ini, fim: inicioS + fim, texto: limparTexto(c.text), usado: false };
    })
    .filter((t) => t.texto);
}

/** Junta o texto de vários trechos em um só parágrafo. */
export function unirTrechos(trechos) {
  return trechos.map((t) => limparTexto(t.texto)).filter(Boolean).join(' ');
}

/** Texto para download (.txt), com marcação de tempo. */
export function transcricaoParaTexto(transcricao) {
  const cab = [
    'TRANSCRIÇÃO AUTOMÁTICA (rascunho — revisar antes de usar na ata)',
    transcricao.arquivo?.nome ? `Arquivo: ${transcricao.arquivo.nome}` : null,
    transcricao.arquivo?.duracaoS ? `Duração: ${formatarTempo(transcricao.arquivo.duracaoS)}` : null,
    '',
  ].filter((l) => l !== null);
  const linhas = (transcricao.trechos ?? []).map((t) => `[${formatarTempo(t.inicio)}] ${t.texto}`);
  return [...cab, ...linhas].join('\r\n');
}

/** Registro vazio de transcrição de uma ata. */
export function criarTranscricao(ataId) {
  return { ataId, arquivo: null, perfil: 'rapido', processadoS: 0, concluida: false, trechos: [], atualizadaEm: null };
}
