import { describe, it, expect } from 'vitest';
import { planejarSegmentos, paraMono, rms, TAXA_WHISPER } from '../js/services/transcricao/AudioSegmenter.js';

const TAXA = TAXA_WHISPER;

/** Tom de 220 Hz com amplitude `amp` e, opcionalmente, pausas (silêncio) em [inicioS, fimS). */
function sinal(duracaoS, { amp = 0.3, pausas = [] } = {}) {
  const a = new Float32Array(Math.round(duracaoS * TAXA));
  for (let i = 0; i < a.length; i++) a[i] = amp * Math.sin((2 * Math.PI * 220 * i) / TAXA);
  for (const [ini, fim] of pausas) a.fill(0, Math.round(ini * TAXA), Math.round(fim * TAXA));
  return a;
}

describe('AudioSegmenter — caminho feliz', () => {
  it('mantém um áudio curto em uma única janela', () => {
    // Arrange
    const audio = sinal(10);
    // Act
    const segs = planejarSegmentos(audio, TAXA);
    // Assert
    expect(segs).toHaveLength(1);
    expect(segs[0]).toMatchObject({ inicio: 0, fim: audio.length, inicioS: 0, silencio: false });
  });

  it('corta a janela na pausa mais próxima do limite de 30 s', () => {
    // Arrange: fala contínua com uma pausa entre 26,5 s e 27,5 s
    const audio = sinal(70, { pausas: [[26.5, 27.5]] });
    // Act
    const segs = planejarSegmentos(audio, TAXA);
    // Assert
    expect(segs[0].fimS).toBeGreaterThan(26.4);
    expect(segs[0].fimS).toBeLessThan(27.6);
    expect(segs[1].inicio).toBe(segs[0].fim);           // janelas contíguas, sem perda de áudio
    expect(segs[segs.length - 1].fim).toBe(audio.length);
    segs.forEach((s) => expect(s.fimS - s.inicioS).toBeLessThan(30.0001));
  });

  it('mistura canais estéreo em mono pela média', () => {
    // Arrange
    const esquerdo = new Float32Array([1, 0.5, -1]);
    const direito = new Float32Array([0, 0.5, 1]);
    // Act
    const mono = paraMono([esquerdo, direito]);
    // Assert
    expect(Array.from(mono)).toEqual([0.5, 0.5, 0]);
  });
});

describe('AudioSegmenter — casos de exceção', () => {
  it('devolve lista vazia para áudio vazio', () => {
    expect(planejarSegmentos(new Float32Array(0), TAXA)).toEqual([]);
    expect(paraMono([])).toHaveLength(0);
  });

  it('rejeita taxa de amostragem inválida e opções incoerentes', () => {
    expect(() => planejarSegmentos(sinal(1), 0)).toThrow(RangeError);
    expect(() => planejarSegmentos(sinal(1), Number.NaN)).toThrow(RangeError);
    expect(() => planejarSegmentos(sinal(1), TAXA, { maxS: 10, buscaS: 10 })).toThrow(RangeError);
  });

  it('marca janelas silenciosas para serem puladas', () => {
    // Arrange: 40 s de silêncio absoluto
    const audio = new Float32Array(40 * TAXA);
    // Act
    const segs = planejarSegmentos(audio, TAXA);
    // Assert
    expect(segs.length).toBeGreaterThan(1);
    segs.forEach((s) => expect(s.silencio).toBe(true));
  });

  it('não descarta uma fala curta em meio ao silêncio (gravação baixa)', () => {
    // Arrange: 20 s de silêncio com 1 s de fala baixa (amplitude 0,02)
    const audio = new Float32Array(20 * TAXA);
    audio.set(sinal(1, { amp: 0.02 }), 10 * TAXA);
    // Act
    const [seg] = planejarSegmentos(audio, TAXA);
    // Assert
    expect(rms(audio)).toBeLessThan(0.005); // a média geral sozinha marcaria silêncio
    expect(seg.silencio).toBe(false);
  });

  it('calcula RMS zero para intervalo vazio ou fora dos limites', () => {
    const audio = sinal(1);
    expect(rms(audio, 10, 10)).toBe(0);
    expect(rms(audio, audio.length + 5, audio.length + 10)).toBe(0);
  });
});
