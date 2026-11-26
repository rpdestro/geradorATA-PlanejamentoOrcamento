import { describe, it, expect } from 'vitest';
import {
  numeroPorExtenso, ordinalPorExtenso, dataPorExtenso, horaPorExtenso, dataLonga, dataCurta,
  moeda, mascararDocumento, formatarCPF, listaPorExtenso, parseData, finalizarFrase,
} from '../js/utils/Formatters.js';

describe('Formatters — caminho feliz', () => {
  it('converte data e hora do exemplo oficial por extenso', () => {
    // Arrange
    const data = '2026-11-26';
    const hora = '14:00';
    // Act
    const texto = `${dataPorExtenso(data)}, ${horaPorExtenso(hora)}`;
    // Assert
    expect(texto).toBe('Aos vinte e seis dias do mês de novembro do ano de dois mil e vinte e seis, às quatorze horas');
  });

  it('usa o estilo ordinal quando solicitado (modelo da ata da LOA)', () => {
    // Arrange / Act
    const texto = dataPorExtenso('2026-09-23', { estilo: 'ordinal' });
    // Assert
    expect(texto).toBe('Ao vigésimo terceiro dia do mês de setembro do ano de dois mil e vinte e seis');
  });

  it('escreve horas com minutos e concordância feminina', () => {
    // Arrange / Act / Assert
    expect(horaPorExtenso('18:09')).toBe('às dezoito horas e nove minutos');
    expect(horaPorExtenso('21:01')).toBe('às vinte e uma horas e um minuto');
    expect(horaPorExtenso('22:30')).toBe('às vinte e duas horas e trinta minutos');
  });

  it('formata moeda brasileira', () => {
    // Arrange
    const valor = 1074570286.69;
    // Act
    const texto = moeda(valor);
    // Assert
    expect(texto).toBe('R$ 1.074.570.286,69');
  });

  it('mascara CPF no padrão de transparência (LGPD)', () => {
    // Arrange
    const cpf = '123.456.789-09';
    // Act
    const mascarado = mascararDocumento(cpf);
    // Assert
    expect(mascarado).toBe('***.456.789-**');
    expect(mascarado).not.toContain('123');
  });

  it('formata CPF e une listas por extenso', () => {
    expect(formatarCPF('12345678909')).toBe('123.456.789-09');
    expect(listaPorExtenso(['Saúde', 'Educação', 'Cultura'])).toBe('Saúde, Educação e Cultura');
    expect(dataLonga('2026-10-30')).toBe('30 de outubro de 2026');
    expect(dataCurta('2026-01-05')).toBe('05/01/2026');
  });
});

describe('Formatters — casos de borda', () => {
  it('trata o primeiro dia do mês no singular', () => {
    expect(dataPorExtenso('2027-01-01')).toBe('Ao primeiro dia do mês de janeiro do ano de dois mil e vinte e sete');
  });

  it('trata meia-noite e uma hora no singular', () => {
    expect(horaPorExtenso('00:00')).toBe('à zero hora');
    expect(horaPorExtenso('01:00')).toBe('à uma hora');
  });

  it('converte valores extremos e regras do conectivo "e"', () => {
    // Arrange / Act / Assert
    expect(numeroPorExtenso(0)).toBe('zero');
    expect(numeroPorExtenso(100)).toBe('cem');
    expect(numeroPorExtenso(1000)).toBe('mil');
    expect(numeroPorExtenso(1550)).toBe('mil quinhentos e cinquenta');
    expect(numeroPorExtenso(2000000)).toBe('dois milhões');
    expect(numeroPorExtenso(2100000)).toBe('dois milhões e cem mil');
    expect(numeroPorExtenso(999_999_999_999)).toMatch(/^novecentos e noventa e nove bilhões/);
  });

  it('rejeita datas inexistentes ou mal formatadas', () => {
    // Arrange
    const invalidas = ['2026-02-30', '26/11/2026', '', null, '2026-13-01'];
    // Act / Assert
    for (const d of invalidas) expect(() => parseData(d)).toThrow(TypeError);
  });

  it('rejeita horas inválidas', () => {
    expect(() => horaPorExtenso('24:00')).toThrow(TypeError);
    expect(() => horaPorExtenso('9:5')).toThrow(TypeError);
  });

  it('rejeita números fora do intervalo e valores monetários não finitos', () => {
    expect(() => numeroPorExtenso(-1)).toThrow(RangeError);
    expect(() => numeroPorExtenso(1.5)).toThrow(RangeError);
    expect(() => numeroPorExtenso(1e12)).toThrow(RangeError);
    expect(() => ordinalPorExtenso(100)).toThrow(RangeError);
    expect(() => moeda(Number.NaN)).toThrow(TypeError);
    expect(() => moeda('10')).toThrow(TypeError);
  });

  it('mascara matrículas curtas e valores vazios sem quebrar', () => {
    expect(mascararDocumento('7301-6')).toBe('****-6');
    expect(mascararDocumento('')).toBe('');
    expect(mascararDocumento(null)).toBe('');
    expect(mascararDocumento('12')).toBe('**');
  });

  it('finaliza frases sem duplicar pontuação', () => {
    expect(finalizarFrase('Texto')).toBe('Texto.');
    expect(finalizarFrase('Texto?')).toBe('Texto?');
    expect(finalizarFrase('   ')).toBe('');
  });
});
