import { describe, it, expect, vi } from 'vitest';
import { CryptoService, serializarCanonico, formatarHash } from '../js/services/CryptoService.js';
import { ataExemplo } from './fixtures.js';

describe('CryptoService — caminho feliz', () => {
  it('calcula o SHA-256 conhecido de "abc"', async () => {
    // Arrange
    const servico = new CryptoService();
    // Act
    const hash = await servico.sha256Hex('abc');
    // Assert
    expect(hash).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('gera o mesmo hash independentemente da ordem das chaves e dos metadados de controle', async () => {
    // Arrange
    const servico = new CryptoService();
    const a = ataExemplo();
    const b = JSON.parse(JSON.stringify(a));
    b.status = 'FINALIZADA';
    b.atualizadaEm = '2030-01-01T00:00:00.000Z';
    const reordenado = Object.fromEntries(Object.entries(b).reverse());
    // Act
    const [h1, h2] = await Promise.all([servico.gerarHash(a), servico.gerarHash(reordenado)]);
    // Assert
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    expect(h1).toBe(h2);
  });

  it('confirma a autenticidade de uma ata não alterada', async () => {
    const servico = new CryptoService();
    const ata = ataExemplo();
    ata.hashSha256 = await servico.gerarHash(ata);
    const r = await servico.verificar(ata);
    expect(r.autentica).toBe(true);
  });
});

describe('CryptoService — exceções e casos de borda', () => {
  it('detecta adulteração de uma única vírgula no relato', async () => {
    // Arrange
    const servico = new CryptoService();
    const ata = ataExemplo();
    ata.hashSha256 = await servico.gerarHash(ata);
    // Act
    ata.pauta[0].relato += ',';
    const r = await servico.verificar(ata);
    // Assert
    expect(r.autentica).toBe(false);
    expect(r.hashCalculado).not.toBe(r.hashRegistrado);
  });

  it('não considera autêntica uma ata sem hash registrado', async () => {
    const r = await new CryptoService().verificar(ataExemplo());
    expect(r.autentica).toBe(false);
    expect(r.hashRegistrado).toBeNull();
  });

  it('falha com mensagem clara quando a Web Crypto API não está disponível', async () => {
    const servico = new CryptoService(undefined);
    servico.subtle = undefined;
    await expect(servico.gerarHash(ataExemplo())).rejects.toThrow('Web Crypto API indisponível');
  });

  it('propaga falhas do provedor criptográfico (mock)', async () => {
    // Arrange
    const subtle = { digest: vi.fn().mockRejectedValue(new Error('falha de hardware')) };
    const servico = new CryptoService(subtle);
    // Act / Assert
    await expect(servico.sha256Hex('x')).rejects.toThrow('falha de hardware');
    expect(subtle.digest).toHaveBeenCalledTimes(1);
  });

  it('serializa valores especiais de forma determinística', () => {
    expect(serializarCanonico({ b: 1, a: [undefined, null, 'x'], c: undefined })).toBe('{"a":[null,null,"x"],"b":1}');
    expect(formatarHash('0123456789abcdef')).toBe('01234567 89abcdef');
  });
});
