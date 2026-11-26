// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderizarDocumento } from '../js/services/export/HtmlRenderer.js';
import { gerarDocumento, VERSOES } from '../js/services/TemplateEngine.js';
import { STATUS_ATA } from '../js/models/AtaModel.js';
import { ataExemplo } from './fixtures.js';

describe('HtmlRenderer — caminho feliz', () => {
  it('renderiza cabeçalho com brasão, título, corpo, assinaturas e lista de presença', () => {
    // Arrange
    const doc = gerarDocumento(ataExemplo());
    // Act
    const el = renderizarDocumento(doc, { document, urlBrasao: 'assets/brasao-botucatu.png' });
    // Assert
    expect(el.querySelector('thead .doc-brasao').getAttribute('alt')).toBe('Brasão do Município de Botucatu');
    expect(el.querySelector('.doc-cabecalho-orgao').textContent).toBe('PREFEITURA MUNICIPAL DE BOTUCATU');
    expect(el.querySelector('.doc-titulo').textContent).toContain('LEI ORÇAMENTÁRIA ANUAL');
    expect(el.querySelector('.doc-paragrafo strong').textContent).toBe('fundamentação legal');
    expect(el.querySelectorAll('.doc-assinatura')).toHaveLength(3);
    expect(el.querySelectorAll('.doc-tabela-presenca tbody tr')).toHaveLength(4);
    expect(el.classList.contains('doc-rascunho')).toBe(true);
  });

  it('remove a marca d\'água de rascunho em atas finalizadas', () => {
    const doc = gerarDocumento({ ...ataExemplo(), status: STATUS_ATA.FINALIZADA, hashSha256: 'c'.repeat(64) });
    const el = renderizarDocumento(doc, { document });
    expect(el.classList.contains('doc-rascunho')).toBe(false);
    expect(el.querySelector('.doc-rodape').textContent).toContain('c'.repeat(64));
  });
});

describe('HtmlRenderer — exceções e casos de borda', () => {
  it('trata o conteúdo como texto, nunca como HTML executável', () => {
    // Arrange
    const ata = ataExemplo();
    ata.participantes[0].nomeCompleto = '<img src=x onerror=alert(1)>';
    // Act
    const el = renderizarDocumento(gerarDocumento(ata), { document });
    // Assert
    expect(el.querySelector('img[onerror]')).toBeNull();
    expect(el.querySelector('.doc-assinatura-nome').textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('omite o brasão quando desativado e a lista quando não há participantes', () => {
    const ata = ataExemplo();
    ata.participantes = [];
    const doc = gerarDocumento(ata, { config: { exibirBrasao: false }, versao: VERSOES.TRANSPARENCIA });
    const el = renderizarDocumento(doc, { document });
    expect(el.querySelector('.doc-brasao')).toBeNull();
    expect(el.querySelector('.doc-lista-presenca')).toBeNull();
    expect(el.querySelector('.doc-assinaturas')).toBeNull();
  });
});
