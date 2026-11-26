import { describe, it, expect } from 'vitest';
import { gerarDocumento, gerarTitulo, documentoParaTexto, generoOrgao, VERSOES } from '../js/services/TemplateEngine.js';
import { TIPOS_ATA, STATUS_ATA, PAPEIS_MESA } from '../js/models/AtaModel.js';
import { ataExemplo } from './fixtures.js';

const texto = (doc) => doc.paragrafos.map((p) => p.map((r) => r.texto).join('')).join('\n');

describe('TemplateEngine — caminho feliz', () => {
  it('redige a abertura com data, hora, local, finalidade e base legal por extenso', () => {
    // Arrange
    const ata = ataExemplo();
    // Act
    const doc = gerarDocumento(ata);
    // Assert
    expect(texto(doc)).toMatch(/^Aos vinte e três dias do mês de setembro do ano de dois mil e vinte e seis, às dezoito horas e nove minutos, no auditório da Pinacoteca Fórum das Artes, localizado na Rua General Telles, 1040, realizou-se a segunda audiência pública para tratar sobre o processo de elaboração da Lei Orçamentária Anual \(LOA\) para o exercício de 2027, conforme preceitua o artigo 48 da Lei de Responsabilidade Fiscal\./);
  });

  it('gera o título no padrão oficial', () => {
    const doc = gerarDocumento(ataExemplo());
    expect(doc.titulo).toBe('ATA DA SEGUNDA AUDIÊNCIA PÚBLICA – LEI ORÇAMENTÁRIA ANUAL (LOA) – EXERCÍCIO DE 2027');
    expect(gerarTitulo({ tipo: TIPOS_ATA.AUDIENCIA_LDO, exercicio: 2027 })).toBe('ATA DE AUDIÊNCIA PÚBLICA – LEI DE DIRETRIZES ORÇAMENTÁRIAS 2027');
  });

  it('lista a equipe, a condução, as manifestações e o encaminhamento à Secretaria', () => {
    // Arrange
    const ata = ataExemplo();
    // Act
    const t = texto(gerarDocumento(ata));
    // Assert
    expect(t).toContain('A audiência foi promovida pela Secretaria Municipal de Fazenda, representada por: Tácita Mendonça, Secretária Adjunta; Leonardo Gêa Amaral,');
    expect(t).toContain('Estavam presentes também representantes da Secretaria Municipal de Trânsito.');
    expect(t).toContain('Os trabalhos foram conduzidos pela Secretária Adjunta, Sra. Tácita Mendonça.');
    expect(t).toContain('montante bruto: R$ 1.074.570.286,69; e montante líquido: R$ 996.263.686,69.');
    expect(t).toContain('O sr. Laudo Gomes questionou se, na previsão da SEMUTRAN, já foi projetado o valor referente à arrecadação das multas.');
    expect(t).toContain('Em resposta, a Secretária Adjunta, Sra. Tácita Mendonça, respondeu que já existe uma projeção');
    expect(t).toContain('A questão será encaminhada à Secretaria Municipal de Trânsito para análise e resposta.');
    expect(t).toContain('(1) Realizar a audiência de tramitação da LOA, tendo como responsável Secretaria Municipal de Fazenda e com prazo até 30 de outubro de 2026.');
    expect(t).not.toContain('Laudo Gomes, Munícipe'); // ouvintes não integram a mesa
  });

  it('encerra com a lavratura e ordena as assinaturas (quem lavra assina por último)', () => {
    // Arrange
    const ata = ataExemplo();
    // Act
    const doc = gerarDocumento(ata);
    // Assert
    expect(texto(doc)).toMatch(/Nada mais havendo a tratar, às dezoito horas e quarenta e um minutos, a Secretária Adjunta, Sra\. Tácita Mendonça, agradeceu a presença de todos e encerrou a audiência\. Eu, Ana Maria Peixoto Fontes Vicensotto, Supervisora de Orçamento, lavrei a presente ata, que assino juntamente com a Secretária Adjunta, Sra\. Tácita Mendonça e o Diretor .*Sr\. Leonardo Gêa Amaral\.$/);
    expect(doc.assinaturas.map((a) => a.nome)).toEqual(['Tácita Mendonça', 'Leonardo Gêa Amaral', 'Ana Maria Peixoto Fontes Vicensotto']);
  });

  it('preserva a formatação rica do relato em runs', () => {
    const doc = gerarDocumento(ataExemplo());
    const negritos = doc.paragrafos[0].filter((r) => r.negrito).map((r) => r.texto);
    expect(negritos).toEqual(['fundamentação legal']);
  });

  it('gera parágrafo único por padrão e vários parágrafos quando configurado', () => {
    expect(gerarDocumento(ataExemplo()).paragrafos).toHaveLength(1);
    expect(gerarDocumento(ataExemplo(), { config: { paragrafoUnico: false } }).paragrafos.length).toBeGreaterThan(3);
  });
});

describe('TemplateEngine — LGPD (versão interna × transparência)', () => {
  it('exibe CPF completo na versão interna', () => {
    const doc = gerarDocumento(ataExemplo(), { versao: VERSOES.INTERNA });
    expect(doc.listaPresenca.linhas[0][4]).toBe('123.456.789-09');
  });

  it('mascara CPF e matrícula na versão transparência', () => {
    // Arrange
    const ata = ataExemplo();
    // Act
    const doc = gerarDocumento(ata, { versao: VERSOES.TRANSPARENCIA });
    const serializado = JSON.stringify(doc);
    // Assert
    expect(doc.listaPresenca.linhas[0][4]).toBe('***.456.789-**');
    expect(doc.listaPresenca.linhas[1][4]).toBe('****-6');
    expect(serializado).not.toContain('12345678909');
    expect(serializado).not.toContain('98765432100');
    expect(doc.rodape.linhas.join(' ')).toContain('LGPD');
  });
});

describe('TemplateEngine — exceções e casos de borda', () => {
  it('rejeita ata sem cabeçalho e versão desconhecida', () => {
    expect(() => gerarDocumento(null)).toThrow(TypeError);
    expect(() => gerarDocumento({})).toThrow('cabeçalho ausente');
    expect(() => gerarDocumento(ataExemplo(), { versao: 'PUBLICA' })).toThrow(RangeError);
  });

  it('propaga erro de data inválida em vez de redigir texto incorreto', () => {
    const ata = ataExemplo();
    ata.cabecalho.data = '2026-02-31';
    expect(() => gerarDocumento(ata)).toThrow(/Data inexistente/);
  });

  it('redige ata mínima (sem participantes nem pauta) sem quebrar', () => {
    // Arrange
    const ata = ataExemplo();
    ata.participantes = [];
    ata.pauta = [];
    ata.deliberacoes = [];
    ata.cabecalho.secretariasPresentes = [];
    // Act
    const doc = gerarDocumento(ata);
    // Assert
    expect(texto(doc)).toContain('Nada mais havendo a tratar, às dezoito horas e quarenta e um minutos, foi encerrada a audiência.');
    expect(doc.assinaturas).toEqual([]);
    expect(doc.listaPresenca).toBeNull();
  });

  it('não interpreta HTML malicioso inserido nos relatos', () => {
    const ata = ataExemplo();
    ata.pauta[0].relato = 'Texto <script>alert(1)</script><img src=x onerror=alert(2)>final';
    const t = documentoParaTexto(gerarDocumento(ata));
    expect(t).toContain('Texto final.');
    expect(t).not.toMatch(/alert|<script|onerror/);
  });

  it('marca rascunhos e inclui o código de autenticidade em atas finalizadas', () => {
    const rascunho = gerarDocumento(ataExemplo());
    expect(rascunho.rodape.linhas[0]).toMatch(/^RASCUNHO/);

    const final = { ...ataExemplo(), status: STATUS_ATA.FINALIZADA, hashSha256: 'f'.repeat(64) };
    const doc = gerarDocumento(final);
    expect(doc.rodape.linhas[0]).toBe(`Código de autenticidade (SHA-256): ${'f'.repeat(64)}`);
  });

  it('usa título de reunião e exibe títulos dos itens de pauta em reuniões internas', () => {
    const ata = ataExemplo();
    ata.cabecalho.tipo = TIPOS_ATA.REUNIAO_INTERNA;
    ata.cabecalho.ordinal = null;
    ata.participantes[2].papelNaMesa = PAPEIS_MESA.SECRETARIO_ATA;
    const doc = gerarDocumento(ata);
    expect(doc.titulo).toBe('ATA DE REUNIÃO – SECRETARIA MUNICIPAL DE FAZENDA');
    expect(texto(doc)).toContain('Passou-se ao primeiro item da pauta: Apresentação da LOA 2027.');
    expect(texto(doc)).toContain('encerrou a reunião');
  });

  it('aplica a concordância de gênero dos órgãos', () => {
    expect(generoOrgao('Secretaria Municipal de Saúde')).toBe('F');
    expect(generoOrgao('Conselho Municipal de Cultura')).toBe('M');
    expect(generoOrgao('Câmara Municipal')).toBe('F');
  });
});
