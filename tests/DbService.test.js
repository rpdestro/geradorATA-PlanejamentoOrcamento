import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { DbService, ErroAtaFinalizada } from '../js/storage/DbService.js';
import { STATUS_ATA } from '../js/models/AtaModel.js';
import { ataExemplo } from './fixtures.js';

let contador = 0;
let db;

beforeEach(() => {
  // Arrange (comum): banco isolado em memória para cada teste
  contador += 1;
  db = new DbService({ indexedDB: new IDBFactory(), nomeBanco: `teste-atas-${Date.now()}-${contador}`, timeoutMs: 2000 });
});

afterEach(() => {
  db.fechar();
});

describe('DbService — caminho feliz', () => {
  it('salva, obtém e lista atas', async () => {
    // Arrange
    const ata = ataExemplo();
    // Act
    await db.salvarAta(ata);
    const lida = await db.obterAta(ata.id);
    const lista = await db.listarAtas();
    // Assert
    expect(lida.cabecalho).toEqual(ata.cabecalho);
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ id: ata.id, status: STATUS_ATA.RASCUNHO, exercicio: 2027 });
  });

  it('exporta e importa o backup .json (continuidade entre computadores)', async () => {
    // Arrange
    const ata = ataExemplo();
    const json = db.exportarJSON(ata);
    // Act
    const importada = await db.importarJSON(json);
    // Assert
    expect(importada.id).toBe(ata.id);
    expect(importada.pauta[0].manifestacoes[0].nome).toBe('Laudo Gomes');
    expect(await db.obterAta(ata.id)).not.toBeNull();
  });

  it('mantém o cadastro de participantes em ordem alfabética', async () => {
    await db.salvarPessoa({ id: 'p2', nomeCompleto: 'Tácita Mendonça' });
    await db.salvarPessoa({ id: 'p1', nomeCompleto: 'Ana Maria' });
    const pessoas = await db.listarPessoas();
    expect(pessoas.map((p) => p.nomeCompleto)).toEqual(['Ana Maria', 'Tácita Mendonça']);
    await db.excluirPessoa('p1');
    expect(await db.listarPessoas()).toHaveLength(1);
  });
});

describe('DbService — exceções e casos de borda', () => {
  it('bloqueia alteração e exclusão de ata finalizada', async () => {
    // Arrange
    const ata = { ...ataExemplo(), status: STATUS_ATA.FINALIZADA, hashSha256: 'a'.repeat(64) };
    await db.salvarAta(ata, { permitirFinalizacao: true });
    // Act / Assert
    await expect(db.salvarAta({ ...ata, status: STATUS_ATA.RASCUNHO })).rejects.toBeInstanceOf(ErroAtaFinalizada);
    await expect(db.excluirAta(ata.id)).rejects.toBeInstanceOf(ErroAtaFinalizada);
  });

  it('recusa importar backup que sobrescreveria ata finalizada com conteúdo diferente', async () => {
    const ata = { ...ataExemplo(), status: STATUS_ATA.FINALIZADA, hashSha256: 'a'.repeat(64) };
    await db.salvarAta(ata, { permitirFinalizacao: true });
    const adulterada = { ...ata, hashSha256: 'b'.repeat(64) };
    await expect(db.importarJSON(JSON.stringify(adulterada))).rejects.toBeInstanceOf(ErroAtaFinalizada);
  });

  it('rejeita JSON malformado e objetos que não são atas', async () => {
    await expect(db.importarJSON('{ isto não é json')).rejects.toThrow('não é um JSON válido');
    await expect(db.importarJSON('{"versaoSchema":1}')).rejects.toThrow('não é uma ata válida');
  });

  it('rejeita registros sem identificador', async () => {
    await expect(db.salvarAta({})).rejects.toThrow(TypeError);
    await expect(db.salvarPessoa({ id: 'x', nomeCompleto: '  ' })).rejects.toThrow(TypeError);
  });

  it('retorna null para ata inexistente', async () => {
    expect(await db.obterAta('nao-existe')).toBeNull();
  });

  it('expira (timeout) quando o IndexedDB não responde', async () => {
    // Arrange: mock de IndexedDB que nunca dispara eventos
    const idbTravado = { open: vi.fn(() => ({})) };
    const lento = new DbService({ indexedDB: idbTravado, timeoutMs: 30 });
    // Act / Assert
    await expect(lento.abrir()).rejects.toThrow('Tempo esgotado');
    expect(idbTravado.open).toHaveBeenCalledTimes(1);
  });

  it('falha com mensagem clara quando o IndexedDB não existe', async () => {
    const semIdb = new DbService({ indexedDB: null });
    await expect(semIdb.abrir()).rejects.toThrow('IndexedDB não está disponível');
  });
});

describe('DbService — transcrições (v2)', () => {
  it('salva, obtém e exclui a transcrição de uma ata', async () => {
    // Arrange
    const registro = { ataId: 'ata-1', perfil: 'rapido', processadoS: 30, concluida: false, trechos: [{ id: 'x', inicio: 0, fim: 3, texto: 'Bom dia.' }] };
    // Act
    await db.salvarTranscricao(registro);
    const lida = await db.obterTranscricao('ata-1');
    await db.excluirTranscricao('ata-1');
    // Assert
    expect(lida.trechos[0].texto).toBe('Bom dia.');
    expect(typeof lida.atualizadaEm).toBe('string');
    expect(await db.obterTranscricao('ata-1')).toBeNull();
  });

  it('apaga a transcrição junto com o rascunho da ata', async () => {
    // Arrange
    const ata = ataExemplo();
    await db.salvarAta(ata);
    await db.salvarTranscricao({ ataId: ata.id, trechos: [] });
    // Act
    await db.excluirAta(ata.id);
    // Assert
    expect(await db.obterTranscricao(ata.id)).toBeNull();
  });

  it('recusa transcrição sem ata associada', async () => {
    await expect(db.salvarTranscricao({ trechos: [] })).rejects.toThrow('sem ata');
    await expect(db.salvarTranscricao(null)).rejects.toThrow(TypeError);
  });
});
