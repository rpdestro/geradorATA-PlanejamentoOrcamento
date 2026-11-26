import { describe, it, expect } from 'vitest';
import {
  criarAta, validarAta, validarParaFinalizacao, normalizarImportacao, criarNovaVersao, renumerarPauta,
  textosPadrao, criarItemPauta, TIPOS_ATA, STATUS_ATA, PAPEIS_MESA, BASE_LEGAL_METAS,
} from '../js/models/AtaModel.js';
import { ataExemplo } from './fixtures.js';

describe('AtaModel — caminho feliz', () => {
  it('cria uma ata nova válida segundo o JSON Schema', () => {
    // Arrange
    const config = { localPadrao: 'na sala de reuniões da Secretaria', orgaoOrganizador: 'Secretaria Municipal da Fazenda' };
    // Act
    const ata = criarAta({ config, agora: new Date('2026-04-22T18:00:00') });
    const { valido, erros } = validarAta(ata);
    // Assert
    expect(erros).toEqual([]);
    expect(valido).toBe(true);
    expect(ata.status).toBe(STATUS_ATA.RASCUNHO);
    expect(ata.cabecalho.exercicio).toBe(2027);
    expect(ata.cabecalho.data).toBe('2026-04-22');
    expect(ata.cabecalho.local).toBe('na sala de reuniões da Secretaria');
  });

  it('aceita a ata de exemplo completa para finalização', () => {
    // Arrange
    const ata = ataExemplo();
    // Act
    const pendencias = validarParaFinalizacao(ata);
    // Assert
    expect(pendencias).toEqual([]);
  });

  it('sugere textos conforme o tipo (Metas Fiscais usa LRF art. 9º, § 4º)', () => {
    const t = textosPadrao({ tipo: TIPOS_ATA.AUDIENCIA_METAS_FISCAIS, exercicio: 2026, quadrimestre: 2 });
    expect(t.baseLegal).toBe(BASE_LEGAL_METAS);
    expect(t.finalidade).toContain('segundo quadrimestre de 2026');
  });

  it('cria nova versão editável preservando o conteúdo', () => {
    // Arrange
    const original = { ...ataExemplo(), status: STATUS_ATA.FINALIZADA, hashSha256: 'a'.repeat(64), finalizadaEm: '2026-09-23T21:00:00.000Z' };
    // Act
    const copia = criarNovaVersao(original);
    // Assert
    expect(copia.id).not.toBe(original.id);
    expect(copia.status).toBe(STATUS_ATA.RASCUNHO);
    expect(copia.hashSha256).toBeNull();
    expect(copia.cabecalho).toEqual(original.cabecalho);
  });

  it('renumera a pauta após reordenação', () => {
    const ata = ataExemplo();
    ata.pauta.unshift(criarItemPauta({ ordem: 99 }));
    renumerarPauta(ata);
    expect(ata.pauta.map((p) => p.ordem)).toEqual([1, 2]);
  });
});

describe('AtaModel — exceções e casos de borda', () => {
  it('aponta campos inválidos com o caminho exato', () => {
    // Arrange
    const ata = ataExemplo();
    ata.cabecalho.data = '2026-02-30';
    ata.cabecalho.tipo = 'AUDIENCIA_INEXISTENTE';
    ata.participantes[0].nomeCompleto = '   ';
    // Act
    const { valido, erros } = validarAta(ata);
    // Assert
    expect(valido).toBe(false);
    const caminhos = erros.map((e) => e.caminho);
    expect(caminhos).toContain('$.cabecalho.data');
    expect(caminhos).toContain('$.cabecalho.tipo');
    expect(caminhos).toContain('$.participantes[0].nomeCompleto');
  });

  it('impede finalizar sem encerramento, presidente ou secretário da ata', () => {
    // Arrange
    const ata = ataExemplo();
    ata.cabecalho.horaEncerramento = '';
    ata.participantes = ata.participantes.filter((p) => p.papelNaMesa === PAPEIS_MESA.OUVINTE);
    // Act
    const pendencias = validarParaFinalizacao(ata);
    // Assert
    expect(pendencias).toEqual(expect.arrayContaining([
      'Informe a hora de encerramento.',
      expect.stringContaining('Presidente'),
      expect.stringContaining('Secretário(a) da ata'),
    ]));
  });

  it('rejeita encerramento anterior ao início', () => {
    const ata = ataExemplo();
    ata.cabecalho.horaEncerramento = '18:00';
    expect(validarParaFinalizacao(ata)).toContain('A hora de encerramento deve ser posterior à hora de início.');
  });

  it('exige conteúdo em itens de pauta e manifestações', () => {
    const ata = ataExemplo();
    ata.pauta[0].relato = '<b> </b>';
    ata.pauta[0].manifestacoes[0].texto = '';
    const pendencias = validarParaFinalizacao(ata);
    expect(pendencias.some((p) => p.includes('manifestação 1'))).toBe(true);
  });

  it('rejeita importação de arquivo que não é ata', () => {
    expect(() => normalizarImportacao(null)).toThrow('Arquivo não contém um objeto de ata.');
    expect(() => normalizarImportacao([])).toThrow();
    expect(() => normalizarImportacao({ versaoSchema: 99 })).toThrow('Versão de esquema não suportada: 99.');
  });

  it('rejeita importação com valores extremos fora do esquema', () => {
    // Arrange
    const dados = JSON.parse(JSON.stringify(ataExemplo()));
    dados.cabecalho.exercicio = 3000;
    dados.pauta[0].dadosFinanceirosAnexos[0].valor = 1e15;
    // Act / Assert
    expect(() => normalizarImportacao(dados)).toThrow(/exercicio[\s\S]*valor|valor[\s\S]*exercicio/);
  });

  it('completa campos opcionais ausentes em backups antigos', () => {
    // Arrange
    const dados = JSON.parse(JSON.stringify(ataExemplo()));
    delete dados.opcoes;
    delete dados.encerramento;
    delete dados.pauta[0].dadosFinanceirosAnexos;
    // Act
    const ata = normalizarImportacao(dados);
    // Assert
    expect(ata.opcoes.incluirListaPresenca).toBe(true);
    expect(ata.encerramento.textoComplementar).toBe('');
    expect(ata.pauta[0].dadosFinanceirosAnexos).toEqual([]);
  });
});
