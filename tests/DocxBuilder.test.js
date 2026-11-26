import { describe, it, expect } from 'vitest';
import { gerarDocx, escaparXml } from '../js/services/export/DocxBuilder.js';
import { ZipWriter, crc32 } from '../js/services/export/ZipWriter.js';
import { gerarDocumento } from '../js/services/TemplateEngine.js';
import { ataExemplo } from './fixtures.js';

/** Lê as entradas de um ZIP STORE (sem compressão) a partir do diretório central. */
function lerZip(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let fim = bytes.length - 22;
  while (fim >= 0 && dv.getUint32(fim, true) !== 0x06054b50) fim--;
  const total = dv.getUint16(fim + 10, true);
  let pos = dv.getUint32(fim + 16, true);
  const dec = new TextDecoder();
  const arquivos = {};
  for (let i = 0; i < total; i++) {
    const tamNome = dv.getUint16(pos + 28, true);
    const tamanho = dv.getUint32(pos + 24, true);
    const crc = dv.getUint32(pos + 16, true);
    const local = dv.getUint32(pos + 42, true);
    const nome = dec.decode(bytes.subarray(pos + 46, pos + 46 + tamNome));
    const inicio = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const dados = bytes.subarray(inicio, inicio + tamanho);
    arquivos[nome] = { dados, crc, texto: () => dec.decode(dados) };
    pos += 46 + tamNome;
  }
  return arquivos;
}

const PNG_1X1 = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137]);

describe('ZipWriter', () => {
  it('calcula CRC-32 conhecido', () => {
    expect(crc32(new TextEncoder().encode('hello'))).toBe(0x3610a686);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('gera ZIP legível com nomes UTF-8 e CRC correto', () => {
    // Arrange
    const zip = new ZipWriter(new Date('2026-11-26T14:00:00'));
    // Act
    const bytes = zip.adicionar('pasta/ação.txt', 'conteúdo').adicionar('b.bin', new Uint8Array([1, 2, 3])).gerar();
    const arquivos = lerZip(bytes);
    // Assert
    expect(bytes[0]).toBe(0x50); // "P"
    expect(bytes[1]).toBe(0x4b); // "K"
    expect(arquivos['pasta/ação.txt'].texto()).toBe('conteúdo');
    expect(arquivos['b.bin'].crc).toBe(crc32(new Uint8Array([1, 2, 3])));
  });

  it('rejeita caminhos inválidos, duplicados e conteúdo de tipo errado', () => {
    const zip = new ZipWriter();
    expect(() => zip.adicionar('', 'x')).toThrow(TypeError);
    expect(() => zip.adicionar('/absoluto.xml', 'x')).toThrow(TypeError);
    zip.adicionar('a.xml', 'x');
    expect(() => zip.adicionar('a.xml', 'y')).toThrow('duplicado');
    expect(() => zip.adicionar('c.xml', 123)).toThrow(TypeError);
  });
});

describe('DocxBuilder — caminho feliz', () => {
  it('gera pacote .docx com as partes obrigatórias do Word', () => {
    // Arrange
    const doc = gerarDocumento(ataExemplo());
    // Act
    const arquivos = lerZip(gerarDocx(doc, { imagem: { bytes: PNG_1X1, largura: 229, altura: 250 } }));
    // Assert
    expect(Object.keys(arquivos)).toEqual(expect.arrayContaining([
      '[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml',
      'word/header1.xml', 'word/footer1.xml', 'word/_rels/document.xml.rels', 'word/media/brasao.png',
    ]));
    expect(arquivos['word/media/brasao.png'].dados).toEqual(PNG_1X1);
  });

  it('inclui texto justificado, título em negrito, margens ABNT e numeração de páginas', () => {
    // Arrange
    const doc = gerarDocumento(ataExemplo());
    // Act
    const arquivos = lerZip(gerarDocx(doc));
    const documento = arquivos['word/document.xml'].texto();
    const rodape = arquivos['word/footer1.xml'].texto();
    // Assert
    expect(documento).toContain('ATA DA SEGUNDA AUDIÊNCIA PÚBLICA');
    expect(documento).toContain('<w:jc w:val="both"/>');
    expect(documento).toContain('w:top="1701"'); // 3 cm
    expect(documento).toContain('w:left="1701"'); // 3 cm
    expect(documento).toContain('w:bottom="1134"'); // 2 cm
    expect(documento).toContain('w:right="1134"'); // 2 cm
    expect(documento).toContain('LISTA DE PRESENÇA');
    expect(rodape).toContain('> PAGE \\* MERGEFORMAT </w:instrText>');
    expect(rodape).toContain('> NUMPAGES \\* MERGEFORMAT </w:instrText>');
  });
});

describe('DocxBuilder — exceções e casos de borda', () => {
  it('escapa caracteres especiais e remove caracteres de controle', () => {
    expect(escaparXml('R&D <x> "a"\u0001')).toBe('R&amp;D &lt;x&gt; &quot;a&quot;');
  });

  it('gera documento sem imagem quando o brasão está desativado ou ausente', () => {
    const doc = gerarDocumento(ataExemplo(), { config: { exibirBrasao: false } });
    const arquivos = lerZip(gerarDocx(doc, { imagem: { bytes: PNG_1X1, largura: 1, altura: 1 } }));
    expect(arquivos['word/media/brasao.png']).toBeUndefined();
    expect(arquivos['word/header1.xml'].texto()).not.toContain('<w:drawing>');
  });

  it('ignora imagem com dimensões inválidas', () => {
    const doc = gerarDocumento(ataExemplo());
    const arquivos = lerZip(gerarDocx(doc, { imagem: { bytes: PNG_1X1, largura: 0, altura: 0 } }));
    expect(arquivos['word/media/brasao.png']).toBeUndefined();
  });

  it('rejeita documento inválido', () => {
    expect(() => gerarDocx(null)).toThrow(TypeError);
    expect(() => gerarDocx({ paragrafos: 'x' })).toThrow(TypeError);
  });

  it('não permite injeção de XML pelo conteúdo da ata', () => {
    // Arrange: campo de texto puro (não passa pelo sanitizador de HTML)
    const ata = ataExemplo();
    ata.cabecalho.tituloPersonalizado = 'ATA</w:t></w:r><w:r><w:t>INJETADA';
    // Act
    const xml = lerZip(gerarDocx(gerarDocumento(ata)))['word/document.xml'].texto();
    // Assert
    expect(xml).toContain('ATA&lt;/w:t&gt;&lt;/w:r&gt;&lt;w:r&gt;&lt;w:t&gt;INJETADA');
    expect(xml).not.toContain('<w:t>INJETADA');
  });
});
