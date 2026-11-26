import { describe, it, expect } from 'vitest';
import {
  limparTexto, formatarTempo, duracaoAproximada, ajustarTrechos, unirTrechos, transcricaoParaTexto, criarTranscricao,
} from '../js/services/transcricao/TranscricaoTexto.js';

let seq = 0;
const idFixo = () => `t${++seq}`;

describe('TranscricaoTexto — caminho feliz', () => {
  it('formata tempos curtos e longos', () => {
    expect(formatarTempo(0)).toBe('00:00');
    expect(formatarTempo(75.9)).toBe('01:15');
    expect(formatarTempo(3725)).toBe('1:02:05');
  });

  it('converte a saída do Whisper em trechos com tempo absoluto', () => {
    // Arrange: janela que começa em 60 s e termina em 88 s
    const saida = {
      text: 'Boa noite a todos. Vamos iniciar.',
      chunks: [
        { timestamp: [0.5, 2.4], text: ' Boa noite a todos.' },
        { timestamp: [2.4, null], text: ' Vamos iniciar.' },
      ],
    };
    // Act
    const trechos = ajustarTrechos(saida, { inicioS: 60, fimS: 88 }, idFixo);
    // Assert
    expect(trechos).toHaveLength(2);
    expect(trechos[0]).toMatchObject({ inicio: 60.5, fim: 62.4, texto: 'Boa noite a todos.', usado: false });
    expect(trechos[1]).toMatchObject({ inicio: 62.4, fim: 88, texto: 'Vamos iniciar.' }); // fim nulo → fim da janela
  });

  it('une trechos e gera o .txt com marcação de tempo', () => {
    // Arrange
    const t = { ...criarTranscricao('ata-1'), arquivo: { nome: 'audiencia.m4a', duracaoS: 3600 } };
    t.trechos = [{ inicio: 30, texto: 'Primeira fala.' }, { inicio: 95, texto: 'Segunda fala.' }];
    // Act
    const unido = unirTrechos(t.trechos);
    const txt = transcricaoParaTexto(t);
    // Assert
    expect(unido).toBe('Primeira fala. Segunda fala.');
    expect(txt).toContain('Arquivo: audiencia.m4a');
    expect(txt).toContain('[00:30] Primeira fala.');
    expect(txt).toContain('[01:35] Segunda fala.');
  });

  it('descreve durações aproximadas', () => {
    expect(duracaoAproximada(20_000)).toBe('menos de 1 min');
    expect(duracaoAproximada(5 * 60_000)).toBe('5 min');
    expect(duracaoAproximada(65 * 60_000)).toBe('1 h 05 min');
  });
});

describe('TranscricaoTexto — casos de exceção', () => {
  it('descarta frases típicas de alucinação do Whisper em silêncio', () => {
    expect(limparTexto(' Legendas pela comunidade Amara.org ')).toBe('');
    expect(limparTexto('Obrigado por assistir!')).toBe('');
    expect(limparTexto('[Música]')).toBe('');
    expect(limparTexto('...')).toBe('');
  });

  it('não descarta falas legítimas que contêm palavras parecidas', () => {
    expect(limparTexto('Obrigado por assistir à audiência e pelas sugestões.')).toBe('Obrigado por assistir à audiência e pelas sugestões.');
  });

  it('colapsa repetições em laço, mas preserva repetições naturais', () => {
    expect(limparTexto('e aí, e aí, e aí, e aí, e aí')).toBe('e aí');
    expect(limparTexto('muito muito bom')).toBe('muito muito bom');
  });

  it('trata entradas ausentes, tempos inválidos e trechos vazios', () => {
    // Arrange
    const saida = { chunks: [{ timestamp: [-3, 999], text: '  ' }, { timestamp: [5, 2], text: 'ok' }] };
    // Act
    const trechos = ajustarTrechos(saida, { inicioS: 0, fimS: 10 }, idFixo);
    // Assert
    expect(limparTexto(undefined)).toBe('');
    expect(formatarTempo(Number.NaN)).toBe('00:00');
    expect(formatarTempo(-10)).toBe('00:00');
    expect(trechos).toHaveLength(1);                 // trecho só com espaços é removido
    expect(trechos[0]).toMatchObject({ inicio: 5, fim: 5 }); // fim antes do início é corrigido
    expect(ajustarTrechos(null, { inicioS: 0, fimS: 10 }, idFixo)).toEqual([]);
  });

  it('usa o texto inteiro quando o modelo não devolve marcações de tempo', () => {
    const trechos = ajustarTrechos({ text: ' Texto sem tempos. ' }, { inicioS: 30, fimS: 60 }, idFixo);
    expect(trechos).toHaveLength(1);
    expect(trechos[0]).toMatchObject({ inicio: 30, fim: 60, texto: 'Texto sem tempos.' });
  });
});
