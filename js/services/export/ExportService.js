/**
 * ExportService.js
 * Saídas do documento oficial no navegador: PDF (window.print com CSS de
 * impressão), DOCX (gerador próprio), HTML autocontido (Diário Oficial) e
 * backup .json.
 */
import { gerarDocx } from './DocxBuilder.js';
import { renderizarDocumento } from './HtmlRenderer.js';
import { escaparHtml } from '../../utils/RichText.js';

export const URL_BRASAO = 'assets/brasao-botucatu.png';
const URL_CSS_DOCUMENTO = 'css/documento.css';

const SIGLAS_TIPO = {
  AUDIENCIA_LDO: 'LDO', AUDIENCIA_LOA: 'LOA', AUDIENCIA_PPA: 'PPA',
  AUDIENCIA_METAS_FISCAIS: 'METAS-FISCAIS', OUTRA_AUDIENCIA: 'AUDIENCIA', REUNIAO_INTERNA: 'REUNIAO',
};

/** Nome de arquivo padronizado: ata_LDO-2027_2026-04-22_transparencia.docx */
export function nomeArquivo(ata, extensao, versao = '') {
  const c = ata.cabecalho;
  const partes = ['ata', `${SIGLAS_TIPO[c.tipo] ?? 'ATA'}-${c.exercicio}`, c.data];
  if (versao) partes.push(versao.toLowerCase());
  return `${partes.join('_')}.${extensao}`;
}

/** Texto de string CSS seguro para a propriedade content. */
export function stringCss(texto) {
  return `"${String(texto).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\A ')}"`;
}

export class ExportService {
  constructor({ window: w = globalThis.window, document: d = globalThis.document, fetch: f = globalThis.fetch?.bind(globalThis) } = {}) {
    this.window = w;
    this.document = d;
    this.fetch = f;
    this._brasao = null;
  }

  baixar(nome, conteudo, mime) {
    const blob = conteudo instanceof Blob ? conteudo : new Blob([conteudo], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = this.document.createElement('a');
    a.href = url;
    a.download = nome;
    a.rel = 'noopener';
    this.document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  /** Carrega o brasão (bytes, dimensões e data URL), com cache. */
  async carregarBrasao() {
    if (this._brasao) return this._brasao;
    const resp = await this.fetch(URL_BRASAO);
    if (!resp.ok) throw new Error('Não foi possível carregar o brasão.');
    const blob = await resp.blob();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const dataUrl = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => reject(fr.error);
      fr.readAsDataURL(blob);
    });
    const { largura, altura } = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ largura: img.naturalWidth, altura: img.naturalHeight });
      img.onerror = () => resolve({ largura: 229, altura: 250 });
      img.src = dataUrl;
    });
    this._brasao = { bytes, dataUrl, largura, altura };
    return this._brasao;
  }

  async exportarDocx(documento, ata, config) {
    let imagem = null;
    if (documento.cabecalho.exibirBrasao) {
      try { imagem = await this.carregarBrasao(); } catch { imagem = null; }
    }
    const bytes = gerarDocx(documento, { imagem, fonte: config.fonte, tamanhoFonte: config.tamanhoFonte });
    this.baixar(
      nomeArquivo(ata, 'docx', documento.metadados.versao),
      bytes,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
  }

  /** Gera um .html autocontido (CSS e brasão embutidos) para publicação. */
  async gerarHtmlAutocontido(documento, config) {
    let css = '';
    try { css = await (await this.fetch(URL_CSS_DOCUMENTO)).text(); } catch { css = ''; }
    let urlBrasao = '';
    if (documento.cabecalho.exibirBrasao) {
      try { urlBrasao = (await this.carregarBrasao()).dataUrl; } catch { urlBrasao = ''; }
    }
    const artigo = renderizarDocumento(documento, { document: this.document, urlBrasao });
    const fonte = escaparHtml(config.fonte ?? 'Arial');
    return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Gerador de Atas — Secretaria Municipal da Fazenda de Botucatu">
${documento.metadados.hash ? `<meta name="sha256-conteudo" content="${escaparHtml(documento.metadados.hash)}">` : ''}
<title>${escaparHtml(documento.titulo)}</title>
<style>
:root { --doc-fonte: ${fonte}, Helvetica, sans-serif; --doc-tamanho: ${Number(config.tamanhoFonte) || 12}pt; }
body { margin: 0; background: #fff; }
${css}
@page { size: A4; margin: 3cm 2cm 2cm 3cm; }
</style>
</head>
<body>
${artigo.outerHTML}
</body>
</html>`;
  }

  async exportarHtml(documento, ata, config) {
    const html = await this.gerarHtmlAutocontido(documento, config);
    this.baixar(nomeArquivo(ata, 'html', documento.metadados.versao), html, 'text/html;charset=utf-8');
  }

  exportarJson(ata, textoJson) {
    this.baixar(nomeArquivo(ata, 'json'), textoJson, 'application/json;charset=utf-8');
  }

  /**
   * Prepara as margens da página (rodapé com autenticidade e "Página X de Y")
   * e abre o diálogo de impressão — o usuário escolhe "Salvar como PDF".
   */
  imprimir(documento) {
    const id = 'estilo-impressao-dinamico';
    this.document.getElementById(id)?.remove();
    const estilo = this.document.createElement('style');
    estilo.id = id;
    estilo.textContent = `@page {
  @bottom-left { content: ${stringCss(documento.rodape.linhas.join('\n'))}; font-size: 7pt; white-space: pre-wrap; vertical-align: top; padding-top: 4mm; }
  @bottom-right { content: "Página " counter(page) " de " counter(pages); font-size: 9pt; vertical-align: top; padding-top: 4mm; }
}`;
    this.document.head.appendChild(estilo);
    const tituloAnterior = this.document.title;
    this.document.title = documento.titulo.slice(0, 120);
    this.window.print();
    this.document.title = tituloAnterior;
  }
}
