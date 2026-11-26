/**
 * HtmlRenderer.js
 * Renderiza o Documento Oficial (IR) em DOM. Usado no preview em tempo real,
 * na impressão (PDF) e na exportação .html. Todo texto é inserido via
 * textContent — nunca innerHTML — eliminando risco de injeção de código.
 *
 * Estrutura em <table> com <thead>: o navegador repete o cabeçalho oficial
 * (brasão) no topo de cada página impressa.
 */

function el(doc, tag, classe, texto) {
  const e = doc.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

function renderizarRuns(doc, runs, destino) {
  for (const r of runs) {
    let no = doc.createTextNode(r.texto);
    if (r.sublinhado) { const u = doc.createElement('u'); u.appendChild(no); no = u; }
    if (r.italico) { const i = doc.createElement('em'); i.appendChild(no); no = i; }
    if (r.negrito) { const b = doc.createElement('strong'); b.appendChild(no); no = b; }
    destino.appendChild(no);
  }
}

/**
 * @param {import('../TemplateEngine.js').DocumentoOficial} documento
 * @param {{document?: Document, urlBrasao?: string}} [opcoes]
 * @returns {HTMLElement}
 */
export function renderizarDocumento(documento, { document: d = globalThis.document, urlBrasao = 'assets/brasao-botucatu.png' } = {}) {
  const raiz = el(d, 'article', 'doc-oficial');
  raiz.setAttribute('lang', 'pt-BR');
  if (documento.metadados?.status !== 'FINALIZADA') raiz.classList.add('doc-rascunho');

  const tabela = el(d, 'table', 'doc-layout');
  tabela.setAttribute('role', 'presentation');

  // Cabeçalho oficial (repete em cada página impressa)
  const thead = el(d, 'thead');
  const trCab = el(d, 'tr');
  const tdCab = el(d, 'td');
  const cab = el(d, 'header', 'doc-cabecalho');
  if (documento.cabecalho.exibirBrasao && urlBrasao) {
    const img = el(d, 'img', 'doc-brasao');
    img.src = urlBrasao;
    img.alt = 'Brasão do Município de Botucatu';
    cab.appendChild(img);
  }
  const linhas = el(d, 'div', 'doc-cabecalho-linhas');
  documento.cabecalho.linhas.forEach((l, i) => linhas.appendChild(el(d, 'div', i === 0 ? 'doc-cabecalho-orgao' : 'doc-cabecalho-sub', l)));
  cab.appendChild(linhas);
  tdCab.appendChild(cab);
  trCab.appendChild(tdCab);
  thead.appendChild(trCab);
  tabela.appendChild(thead);

  // Corpo
  const tbody = el(d, 'tbody');
  const trCorpo = el(d, 'tr');
  const corpo = el(d, 'td', 'doc-corpo');

  if (documento.identificacao) corpo.appendChild(el(d, 'p', 'doc-identificacao', documento.identificacao));
  corpo.appendChild(el(d, 'h1', 'doc-titulo', documento.titulo));
  documento.paragrafos.forEach((runs) => {
    const p = el(d, 'p', 'doc-paragrafo');
    renderizarRuns(d, runs, p);
    corpo.appendChild(p);
  });

  if (documento.assinaturas.length) {
    const ass = el(d, 'section', 'doc-assinaturas');
    ass.setAttribute('aria-label', 'Assinaturas');
    documento.assinaturas.forEach((a) => {
      const bloco = el(d, 'div', 'doc-assinatura');
      bloco.appendChild(el(d, 'div', 'doc-assinatura-linha'));
      bloco.appendChild(el(d, 'div', 'doc-assinatura-nome', a.nome));
      if (a.cargo) bloco.appendChild(el(d, 'div', 'doc-assinatura-cargo', a.cargo));
      ass.appendChild(bloco);
    });
    corpo.appendChild(ass);
  }

  if (documento.listaPresenca) {
    const lp = documento.listaPresenca;
    const sec = el(d, 'section', 'doc-lista-presenca');
    sec.appendChild(el(d, 'h2', 'doc-lista-titulo', lp.titulo));
    const t = el(d, 'table', 'doc-tabela-presenca');
    const th = el(d, 'thead');
    const trh = el(d, 'tr');
    lp.colunas.forEach((c) => trh.appendChild(el(d, 'th', '', c)));
    th.appendChild(trh);
    t.appendChild(th);
    const tb = el(d, 'tbody');
    lp.linhas.forEach((linha) => {
      const tr = el(d, 'tr');
      linha.forEach((v) => tr.appendChild(el(d, 'td', '', v)));
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    sec.appendChild(t);
    corpo.appendChild(sec);
  }

  trCorpo.appendChild(corpo);
  tbody.appendChild(trCorpo);
  tabela.appendChild(tbody);
  raiz.appendChild(tabela);

  // Rodapé (na impressão é substituído pelas margens da página — ver ExportService)
  const rodape = el(d, 'footer', 'doc-rodape');
  documento.rodape.linhas.forEach((l) => rodape.appendChild(el(d, 'div', '', l)));
  raiz.appendChild(rodape);

  return raiz;
}
