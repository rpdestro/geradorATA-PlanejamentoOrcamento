/**
 * RichText.js
 * Sanitização de "texto rico" dos relatos. Converte HTML arbitrário em uma lista
 * de "runs" (trechos de texto com negrito/itálico/sublinhado), descartando todo
 * o resto (scripts, atributos, estilos, links, imagens).
 *
 * O documento oficial é sempre montado a partir dos runs usando textContent,
 * nunca innerHTML, o que elimina riscos de XSS. Não depende de DOM.
 */

/**
 * @typedef {Object} Run
 * @property {string} texto
 * @property {boolean} [negrito]
 * @property {boolean} [italico]
 * @property {boolean} [sublinhado]
 */

const ENTIDADES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
};

const TAGS_BLOCO = new Set(['br', 'p', 'div', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'tr', 'blockquote']);

export function decodificarEntidades(texto) {
  return texto.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (original, ent) => {
    if (ent[0] === '#') {
      const cod = ent[1].toLowerCase() === 'x' ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      if (Number.isFinite(cod) && cod > 0 && cod <= 0x10ffff) {
        const ch = String.fromCodePoint(cod);
        return ch === ' ' ? ' ' : ch;
      }
      return '';
    }
    const nome = ent.toLowerCase();
    return Object.prototype.hasOwnProperty.call(ENTIDADES, nome) ? ENTIDADES[nome] : original;
  });
}

export function escaparHtml(texto) {
  return String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function mesmoEstilo(a, b) {
  return !!a.negrito === !!b.negrito && !!a.italico === !!b.italico && !!a.sublinhado === !!b.sublinhado;
}

/**
 * Converte HTML (ou texto puro) em runs normalizados.
 * Quebras de bloco viram espaço, pois a ata é redigida em texto corrido.
 * @param {string} html
 * @returns {Run[]}
 */
export function htmlParaRuns(html) {
  if (html == null) return [];
  let fonte = String(html)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe|object|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(script|style|iframe|object|template|noscript)\b[^>]*>/gi, '');

  const estado = { b: 0, i: 0, u: 0 };
  const runs = [];
  const regexTag = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/g;
  let ultimo = 0;
  let m;

  const adicionarTexto = (bruto) => {
    if (!bruto) return;
    const texto = decodificarEntidades(bruto);
    if (!texto) return;
    const run = { texto, negrito: estado.b > 0, italico: estado.i > 0, sublinhado: estado.u > 0 };
    const anterior = runs[runs.length - 1];
    if (anterior && mesmoEstilo(anterior, run)) anterior.texto += texto;
    else runs.push(run);
  };

  while ((m = regexTag.exec(fonte)) !== null) {
    adicionarTexto(fonte.slice(ultimo, m.index));
    ultimo = regexTag.lastIndex;
    const tag = m[1].toLowerCase();
    const fechando = m[0][1] === '/';
    const delta = fechando ? -1 : 1;
    if (tag === 'b' || tag === 'strong') estado.b = Math.max(0, estado.b + delta);
    else if (tag === 'i' || tag === 'em') estado.i = Math.max(0, estado.i + delta);
    else if (tag === 'u') estado.u = Math.max(0, estado.u + delta);
    else if (TAGS_BLOCO.has(tag)) adicionarTexto(' ');
  }
  adicionarTexto(fonte.slice(ultimo));

  return normalizarEspacos(runs);
}

/** Colapsa espaços repetidos entre runs e remove bordas vazias. */
export function normalizarEspacos(runs) {
  const saida = [];
  let terminouComEspaco = true; // começo do texto conta como espaço (remove espaço inicial)
  for (const r of runs) {
    let t = r.texto.replace(/\s+/g, ' ');
    if (terminouComEspaco) t = t.replace(/^ /, '');
    if (!t) continue;
    terminouComEspaco = t.endsWith(' ');
    const novo = { ...r, texto: t };
    const anterior = saida[saida.length - 1];
    if (anterior && mesmoEstilo(anterior, novo)) anterior.texto += t;
    else saida.push(novo);
  }
  // Remove espaço final
  while (saida.length) {
    const ult = saida[saida.length - 1];
    ult.texto = ult.texto.replace(/ $/, '');
    if (ult.texto) break;
    saida.pop();
  }
  return saida;
}

/** Runs → HTML seguro, contendo apenas <b>, <i> e <u>. */
export function runsParaHtml(runs) {
  return (runs ?? [])
    .map((r) => {
      let h = escaparHtml(r.texto);
      if (r.sublinhado) h = `<u>${h}</u>`;
      if (r.italico) h = `<i>${h}</i>`;
      if (r.negrito) h = `<b>${h}</b>`;
      return h;
    })
    .join('');
}

/** Sanitiza HTML mantendo só negrito/itálico/sublinhado. */
export function sanitizarHtml(html) {
  return runsParaHtml(htmlParaRuns(html));
}

/** Texto puro (sem formatação). */
export function textoPlano(html) {
  return htmlParaRuns(html).map((r) => r.texto).join('');
}
