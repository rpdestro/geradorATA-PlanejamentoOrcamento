/**
 * DocxBuilder.js
 * Gera um arquivo .docx (Office Open XML) real a partir do Documento Oficial
 * (IR do TemplateEngine), sem dependências externas:
 *  - folha A4, margens ABNT (3 cm sup./esq., 2 cm inf./dir.);
 *  - cabeçalho com brasão e identificação do órgão em todas as páginas;
 *  - rodapé com código de autenticidade e "Página X de Y";
 *  - texto justificado, entrelinha 1,5, blocos de assinatura e lista de presença.
 */
import { ZipWriter } from './ZipWriter.js';

const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const NS_PIC = 'http://schemas.openxmlformats.org/drawingml/2006/picture';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

// Medidas em twips (1 cm = 567 twips) e EMU (1 cm = 360000 EMU)
const A4 = { largura: 11906, altura: 16838 };
const MARGENS = { superior: 1701, esquerda: 1701, inferior: 1134, direita: 1134, cabecalho: 567, rodape: 567 };
const LARGURA_UTIL = A4.largura - MARGENS.esquerda - MARGENS.direita; // 9071
const ALTURA_BRASAO_EMU = 612000; // 1,7 cm

/** Escapa texto para XML, removendo caracteres de controle inválidos. */
export function escaparXml(texto) {
  return String(texto ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function run(texto, { negrito, italico, sublinhado, tamanho } = {}) {
  const props = [
    negrito ? '<w:b/>' : '',
    italico ? '<w:i/>' : '',
    sublinhado ? '<w:u w:val="single"/>' : '',
    tamanho ? `<w:sz w:val="${tamanho * 2}"/><w:szCs w:val="${tamanho * 2}"/>` : '',
  ].join('');
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${escaparXml(texto)}</w:t></w:r>`;
}

function paragrafo(conteudo, { alinhamento = 'both', antes = 0, depois = 0, entrelinha = 360, manterComProximo = false, quebraPaginaAntes = false, bordaInferior = false } = {}) {
  const pPr = [
    manterComProximo ? '<w:keepNext/><w:keepLines/>' : '',
    quebraPaginaAntes ? '<w:pageBreakBefore/>' : '',
    bordaInferior ? '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="000000"/></w:pBdr>' : '',
    `<w:spacing w:before="${antes}" w:after="${depois}" w:line="${entrelinha}" w:lineRule="auto"/>`,
    `<w:jc w:val="${alinhamento}"/>`,
  ].join('');
  return `<w:p><w:pPr>${pPr}</w:pPr>${conteudo}</w:p>`;
}

function imagemInline(relId, larguraEmu, alturaEmu) {
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">`
    + `<wp:extent cx="${larguraEmu}" cy="${alturaEmu}"/><wp:docPr id="1" name="Brasão"/>`
    + `<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>`
    + `<a:graphic><a:graphicData uri="${NS_PIC}"><pic:pic>`
    + `<pic:nvPicPr><pic:cNvPr id="1" name="brasao.png"/><pic:cNvPicPr/></pic:nvPicPr>`
    + `<pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
    + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${larguraEmu}" cy="${alturaEmu}"/></a:xfrm>`
    + `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`
    + `</wp:inline></w:drawing></w:r>`;
}

const SEM_BORDAS = '<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>';
const COM_BORDAS = '<w:tblBorders><w:top w:val="single" w:sz="4"/><w:left w:val="single" w:sz="4"/><w:bottom w:val="single" w:sz="4"/><w:right w:val="single" w:sz="4"/><w:insideH w:val="single" w:sz="4"/><w:insideV w:val="single" w:sz="4"/></w:tblBorders>';

function celula(largura, conteudo, { alinhamentoVertical = 'center' } = {}) {
  return `<w:tc><w:tcPr><w:tcW w:w="${largura}" w:type="dxa"/><w:vAlign w:val="${alinhamentoVertical}"/></w:tcPr>${conteudo}</w:tc>`;
}

function xmlCabecalho(doc, imagem) {
  const linhas = doc.cabecalho.linhas.map((l, i) => paragrafo(run(l, { negrito: i === 0, tamanho: i === 0 ? 12 : 11 }), {
    alinhamento: imagem ? 'left' : 'center', entrelinha: 240,
  })).join('') || paragrafo('', { entrelinha: 240 });

  let corpo;
  if (imagem) {
    const alturaEmu = ALTURA_BRASAO_EMU;
    const larguraEmu = Math.round(alturaEmu * (imagem.largura / imagem.altura));
    const colImagem = 1300;
    corpo = `<w:tbl><w:tblPr><w:tblW w:w="${LARGURA_UTIL}" w:type="dxa"/>${SEM_BORDAS}<w:tblLayout w:type="fixed"/></w:tblPr>`
      + `<w:tblGrid><w:gridCol w:w="${colImagem}"/><w:gridCol w:w="${LARGURA_UTIL - colImagem}"/></w:tblGrid>`
      + `<w:tr>${celula(colImagem, paragrafo(imagemInline('rIdBrasao', larguraEmu, alturaEmu), { alinhamento: 'left', entrelinha: 240 }))}`
      + `${celula(LARGURA_UTIL - colImagem, linhas)}</w:tr></w:tbl>`;
  } else {
    corpo = linhas;
  }
  const linha = paragrafo('', { entrelinha: 120, bordaInferior: true, depois: 120 });
  return `${XML_DECL}<w:hdr xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:wp="${NS_WP}" xmlns:a="${NS_A}" xmlns:pic="${NS_PIC}">${corpo}${linha}</w:hdr>`;
}

/** Campo do Word (PAGE, NUMPAGES) com a formatação preservada no resultado. */
function campoWord(instrucao, tamanho) {
  const rPr = `<w:rPr><w:sz w:val="${tamanho * 2}"/><w:szCs w:val="${tamanho * 2}"/></w:rPr>`;
  return `<w:r>${rPr}<w:fldChar w:fldCharType="begin"/></w:r>`
    + `<w:r>${rPr}<w:instrText xml:space="preserve"> ${instrucao} \\* MERGEFORMAT </w:instrText></w:r>`
    + `<w:r>${rPr}<w:fldChar w:fldCharType="separate"/></w:r>`
    + `<w:r>${rPr}<w:t>1</w:t></w:r>`
    + `<w:r>${rPr}<w:fldChar w:fldCharType="end"/></w:r>`;
}

function xmlRodape(doc) {
  const linhas = doc.rodape.linhas.map((l) => paragrafo(run(l, { tamanho: 8 }), { alinhamento: 'left', entrelinha: 240 })).join('');
  const paginacao = paragrafo(
    `${run('Página ', { tamanho: 9 })}${campoWord('PAGE', 9)}${run(' de ', { tamanho: 9 })}${campoWord('NUMPAGES', 9)}`,
    { alinhamento: 'right', entrelinha: 240 },
  );
  return `${XML_DECL}<w:ftr xmlns:w="${NS_W}" xmlns:r="${NS_R}">${linhas}${paginacao}</w:ftr>`;
}

function xmlListaPresenca(lista) {
  const larguras = [450, 2171, 1750, 1550, 1650, 1500]; // soma = largura útil (9071)
  const grid = larguras.map((w) => `<w:gridCol w:w="${w}"/>`).join('');
  const pCel = (texto, negrito = false) => paragrafo(run(texto, { negrito, tamanho: 9 }), { alinhamento: 'left', entrelinha: 240 });
  const cab = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${lista.colunas.map((c, i) => celula(larguras[i], pCel(c, true))).join('')}</w:tr>`;
  const linhas = lista.linhas.map((l) => `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="567" w:hRule="atLeast"/></w:trPr>${l.map((v, i) => celula(larguras[i], pCel(v))).join('')}</w:tr>`).join('');
  return paragrafo(run(lista.titulo, { negrito: true }), { alinhamento: 'center', quebraPaginaAntes: true, depois: 240 })
    + `<w:tbl><w:tblPr><w:tblW w:w="${LARGURA_UTIL}" w:type="dxa"/>${COM_BORDAS}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${cab}${linhas}</w:tbl>`
    + paragrafo('');
}

function xmlDocumento(doc) {
  const partes = [];
  if (doc.identificacao) partes.push(paragrafo(run(doc.identificacao, { negrito: true }), { alinhamento: 'right', depois: 120 }));
  partes.push(paragrafo(run(doc.titulo, { negrito: true }), { alinhamento: 'both', depois: 240 }));
  doc.paragrafos.forEach((p) => {
    partes.push(paragrafo(p.map((r) => run(r.texto, r)).join(''), { alinhamento: 'both', depois: 120 }));
  });
  doc.assinaturas.forEach((a) => {
    partes.push(paragrafo(run('_____________________________________________'), { alinhamento: 'center', antes: 960, entrelinha: 240, manterComProximo: true }));
    partes.push(paragrafo(run(a.nome), { alinhamento: 'center', entrelinha: 240, manterComProximo: !!a.cargo }));
    if (a.cargo) partes.push(paragrafo(run(a.cargo), { alinhamento: 'center', entrelinha: 240 }));
  });
  if (doc.listaPresenca) partes.push(xmlListaPresenca(doc.listaPresenca));

  const sect = `<w:sectPr><w:headerReference w:type="default" r:id="rIdHeader"/><w:footerReference w:type="default" r:id="rIdFooter"/>`
    + `<w:pgSz w:w="${A4.largura}" w:h="${A4.altura}"/>`
    + `<w:pgMar w:top="${MARGENS.superior}" w:right="${MARGENS.direita}" w:bottom="${MARGENS.inferior}" w:left="${MARGENS.esquerda}" w:header="${MARGENS.cabecalho}" w:footer="${MARGENS.rodape}" w:gutter="0"/></w:sectPr>`;
  return `${XML_DECL}<w:document xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:wp="${NS_WP}" xmlns:a="${NS_A}" xmlns:pic="${NS_PIC}"><w:body>${partes.join('')}${sect}</w:body></w:document>`;
}

function xmlEstilos(fonte, tamanho) {
  const f = escaparXml(fonte);
  return `${XML_DECL}<w:styles xmlns:w="${NS_W}"><w:docDefaults><w:rPrDefault><w:rPr>`
    + `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}" w:eastAsia="${f}"/><w:sz w:val="${tamanho * 2}"/><w:szCs w:val="${tamanho * 2}"/><w:lang w:val="pt-BR"/>`
    + `</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
    + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>`;
}

/**
 * @param {import('../TemplateEngine.js').DocumentoOficial} doc
 * @param {{imagem?: {bytes: Uint8Array, largura: number, altura: number}|null, fonte?: string, tamanhoFonte?: number, agora?: Date}} [opcoes]
 * @returns {Uint8Array}
 */
export function gerarDocx(doc, { imagem = null, fonte = 'Arial', tamanhoFonte = 12, agora = new Date() } = {}) {
  if (!doc || !Array.isArray(doc.paragrafos)) throw new TypeError('Documento oficial inválido para geração de DOCX.');
  const usarImagem = !!(doc.cabecalho?.exibirBrasao && imagem?.bytes?.length && imagem.largura > 0 && imagem.altura > 0);

  const zip = new ZipWriter(agora);
  zip.adicionar('[Content_Types].xml', `${XML_DECL}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + '<Default Extension="png" ContentType="image/png"/>'
    + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    + '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
    + '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>'
    + '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>'
    + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
    + '</Types>');
  zip.adicionar('_rels/.rels', `${XML_DECL}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/>`
    + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
    + '</Relationships>');
  zip.adicionar('docProps/core.xml', `${XML_DECL}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`
    + `<dc:title>${escaparXml(doc.titulo)}</dc:title><dc:creator>Secretaria Municipal da Fazenda de Botucatu</dc:creator>`
    + `<dcterms:created xsi:type="dcterms:W3CDTF">${agora.toISOString().replace(/\.\d{3}Z$/, 'Z')}</dcterms:created></cp:coreProperties>`);
  zip.adicionar('word/_rels/document.xml.rels', `${XML_DECL}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + `<Relationship Id="rIdStyles" Type="${REL}/styles" Target="styles.xml"/>`
    + `<Relationship Id="rIdHeader" Type="${REL}/header" Target="header1.xml"/>`
    + `<Relationship Id="rIdFooter" Type="${REL}/footer" Target="footer1.xml"/>`
    + '</Relationships>');
  zip.adicionar('word/document.xml', xmlDocumento(doc));
  zip.adicionar('word/styles.xml', xmlEstilos(fonte, tamanhoFonte));
  zip.adicionar('word/header1.xml', xmlCabecalho(doc, usarImagem ? imagem : null));
  zip.adicionar('word/footer1.xml', xmlRodape(doc));
  if (usarImagem) {
    zip.adicionar('word/_rels/header1.xml.rels', `${XML_DECL}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
      + `<Relationship Id="rIdBrasao" Type="${REL}/image" Target="media/brasao.png"/></Relationships>`);
    zip.adicionar('word/media/brasao.png', imagem.bytes);
  }
  return zip.gerar();
}
