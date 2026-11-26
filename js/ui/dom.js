/**
 * dom.js — utilitários mínimos de DOM para a interface.
 */

/**
 * Cria um elemento. Atributos especiais: class, text, html (proibido),
 * on<Evento> (listeners), propriedades booleanas/valor (checked, value, ...).
 */
export function h(tag, atributos = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(atributos ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value' || k === 'checked' || k === 'selected' || k === 'disabled' || k === 'hidden') e[k] = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const f of filhos.flat(Infinity)) {
    if (f === null || f === undefined || f === false) continue;
    e.appendChild(f instanceof Node ? f : document.createTextNode(String(f)));
  }
  return e;
}

/** Campo com rótulo: <label><span>Rótulo</span>controle<small>ajuda</small></label> */
export function campo(rotulo, controle, { ajuda, classe = '' } = {}) {
  return h('label', { class: `campo ${classe}`.trim() },
    h('span', { class: 'campo-rotulo', text: rotulo }),
    controle,
    ajuda ? h('small', { class: 'campo-ajuda', text: ajuda }) : null);
}

/** <select> a partir de um mapa valor → rótulo. */
export function seletor(bind, opcoes, valorAtual, extras = {}) {
  return h('select', { 'data-bind': bind, ...extras },
    Object.entries(opcoes).map(([valor, rotulo]) => h('option', { value: valor, selected: String(valorAtual) === String(valor), text: rotulo })));
}

export function debounce(fn, ms) {
  let t;
  const wrapper = (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
  wrapper.agora = (...args) => { clearTimeout(t); fn(...args); };
  return wrapper;
}

export function limpar(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

/** Ícone SVG inline simples (traço). */
const ICONES = {
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  cima: 'M6 15l6-6 6 6',
  baixo: 'M6 9l6 6 6-6',
  lixo: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  mais: 'M12 5v14M5 12h14',
  salvar: 'M5 4h11l3 3v13H5zM8 4v5h8V4M8 20v-6h8v6',
};
export function icone(nome) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icone');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', ICONES[nome] ?? '');
  svg.appendChild(p);
  return svg;
}
