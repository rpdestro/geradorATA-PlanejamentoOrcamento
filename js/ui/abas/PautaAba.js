/**
 * Aba 3 — Pauta & Relatos (relato com texto rico, dados financeiros e
 * manifestações do público, com ditado por voz).
 */
import { h, campo, seletor, icone } from '../dom.js';
import { ROTULOS_MANIFESTACAO, PAPEIS_MESA } from '../../models/AtaModel.js';
import { sanitizarHtml } from '../../utils/RichText.js';
import { botaoAcao } from './PresencaAba.js';

function botaoDitar(alvoId) {
  return h('button', {
    type: 'button', class: 'botao-ditar', 'data-ditar': alvoId, title: 'Ditar por voz', 'aria-label': 'Ditar por voz',
  }, icone('mic'), h('span', { text: 'Ditar' }));
}

function editorRico(caminho, html, id) {
  const editor = h('div', {
    id, class: 'editor-rico', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true',
    'data-bind-html': caminho, spellcheck: 'true',
  });
  // Conteúdo já sanitizado (apenas <b>, <i>, <u> e texto escapado).
  editor.innerHTML = sanitizarHtml(html);
  return h('div', { class: 'editor-container' },
    h('div', { class: 'editor-barra', role: 'toolbar', 'aria-label': 'Formatação' },
      h('button', { type: 'button', class: 'botao-formato', 'data-formato': 'bold', title: 'Negrito', 'aria-label': 'Negrito' }, h('b', { text: 'N' })),
      h('button', { type: 'button', class: 'botao-formato', 'data-formato': 'italic', title: 'Itálico', 'aria-label': 'Itálico' }, h('i', { text: 'I' })),
      h('button', { type: 'button', class: 'botao-formato', 'data-formato': 'underline', title: 'Sublinhado', 'aria-label': 'Sublinhado' }, h('u', { text: 'S' })),
      botaoDitar(id)),
    editor);
}

function cartaoManifestacao(m, i, j, respondentes, secretarias) {
  const base = `pauta.${i}.manifestacoes.${j}`;
  const idTexto = `manif-texto-${m.id}`;
  const idResposta = `manif-resp-${m.id}`;
  const opcoesResp = { '': '— selecione —' };
  respondentes.forEach((p) => { opcoesResp[p.id] = `${p.nomeCompleto}${p.cargoOuRepresentacao ? ` (${p.cargoOuRepresentacao})` : ''}`; });

  return h('fieldset', { class: 'cartao cartao-interno' },
    h('legend', { text: `Manifestação ${j + 1}${m.nome ? ` — ${m.nome}` : ''}` }),
    h('div', { class: 'cartao-acoes' },
      j > 0 ? botaoAcao('manifestacao-mover', 'Mover para cima', { i, j, nomeIcone: 'cima' }) : null,
      botaoAcao('manifestacao-remover', 'Remover manifestação', { i, j, nomeIcone: 'lixo' }),
    ),
    h('div', { class: 'grade' },
      campo('Tratamento', seletor(`${base}.genero`, { M: 'O sr.', F: 'A sra.' }, m.genero)),
      campo('Nome', h('input', { type: 'text', value: m.nome, required: true, 'data-bind': `${base}.nome`, list: 'lista-participantes' }), { classe: 'col-3' }),
    ),
    h('div', { class: 'grade' },
      campo('Representação (opcional)', h('input', { type: 'text', value: m.representacao, placeholder: 'ex.: presidente do Conselho Municipal de Cultura', 'data-bind': `${base}.representacao` }), { classe: 'col-2' }),
      campo('Tipo', seletor(`${base}.tipo`, ROTULOS_MANIFESTACAO, m.tipo)),
    ),
    campo('Conteúdo', h('div', { class: 'com-ditado' },
      h('textarea', { id: idTexto, rows: 3, 'data-bind': `${base}.texto`, value: m.texto, placeholder: 'Continua a frase "O sr. Fulano questionou ...", ex.: sobre o valor previsto do orçamento municipal para 2027' }),
      botaoDitar(idTexto))),
    h('div', { class: 'grade' },
      campo('Respondido por', seletor(`${base}.respondenteId`, opcoesResp, m.respondenteId ?? '', { 'data-tipo': 'texto-ou-nulo' }), { classe: 'col-2' }),
      campo('Encaminhar para (opcional)', h('input', { type: 'text', value: m.secretariaDestino, list: 'lista-secretarias', 'data-bind': `${base}.secretariaDestino` }), { classe: 'col-2' }),
    ),
    campo('Resposta', h('div', { class: 'com-ditado' },
      h('textarea', { id: idResposta, rows: 3, 'data-bind': `${base}.resposta`, value: m.resposta, placeholder: 'Continua "Em resposta, a Secretária Adjunta, Sra. Fulana, ...", ex.: esclareceu que ...' }),
      botaoDitar(idResposta))),
  );
}

function cartaoItem(item, i, total, ata) {
  const base = `pauta.${i}`;
  const respondentes = ata.participantes.filter((p) => p.papelNaMesa !== PAPEIS_MESA.OUVINTE && p.nomeCompleto.trim());
  const secretarias = ata.cabecalho.secretariasPresentes ?? [];

  return h('fieldset', { class: 'cartao' },
    h('legend', { text: `Item ${i + 1}${item.tituloTopico ? ` — ${item.tituloTopico}` : ''}` }),
    h('div', { class: 'cartao-acoes' },
      i > 0 ? botaoAcao('item-mover', 'Mover para cima', { i, j: -1, nomeIcone: 'cima' }) : null,
      i < total - 1 ? botaoAcao('item-mover', 'Mover para baixo', { i, j: 1, nomeIcone: 'baixo' }) : null,
      botaoAcao('item-remover', 'Remover item de pauta', { i, nomeIcone: 'lixo' }),
    ),
    campo('Título do tópico', h('input', { type: 'text', value: item.tituloTopico, 'data-bind': `${base}.tituloTopico` }), {
      ajuda: 'Em audiências com um único item, o título não aparece no texto.',
    }),
    h('div', { class: 'campo' },
      h('span', { class: 'campo-rotulo', text: 'Relato' }),
      editorRico(`${base}.relato`, item.relato, `relato-${item.id}`),
      h('small', { class: 'campo-ajuda', text: 'Exposição, apresentações e falas. Escreva em terceira pessoa, no passado: "A Secretária Adjunta apresentou..."' })),

    h('details', { class: 'secao-recolhivel', open: (item.dadosFinanceirosAnexos ?? []).length > 0 },
      h('summary', { text: `Valores citados (${(item.dadosFinanceirosAnexos ?? []).length})` }),
      (item.dadosFinanceirosAnexos ?? []).map((d, k) => h('div', { class: 'linha-financeira' },
        h('input', { type: 'text', value: d.descricao, placeholder: 'ex.: montante bruto do orçamento previsto', 'aria-label': 'Descrição do valor', 'data-bind': `${base}.dadosFinanceirosAnexos.${k}.descricao` }),
        h('input', { type: 'number', step: '0.01', value: d.valor, 'aria-label': 'Valor em reais', 'data-bind': `${base}.dadosFinanceirosAnexos.${k}.valor`, 'data-tipo': 'number' }),
        botaoAcao('financeiro-remover', 'Remover valor', { i, j: k, nomeIcone: 'lixo' }))),
      botaoAcao('financeiro-adicionar', 'Adicionar valor', { i, classe: 'botao botao-secundario', nomeIcone: 'mais' })),

    h('div', { class: 'subsecao' },
      h('h3', { text: `Manifestações do público (${item.manifestacoes.length})` }),
      item.manifestacoes.map((m, j) => cartaoManifestacao(m, i, j, respondentes, secretarias)),
      botaoAcao('manifestacao-adicionar', 'Registrar manifestação', { i, classe: 'botao botao-secundario', nomeIcone: 'mais' })),
  );
}

export function renderizarPauta(ata) {
  const nomes = new Set([...ata.participantes.map((p) => p.nomeCompleto)].filter(Boolean));
  return h('div', { class: 'aba-conteudo' },
    ata.pauta.map((item, i) => cartaoItem(item, i, ata.pauta.length, ata)),
    h('div', { class: 'barra-acoes' }, botaoAcao('item-adicionar', 'Adicionar item de pauta', { classe: 'botao', nomeIcone: 'mais' })),
    h('datalist', { id: 'lista-participantes' }, [...nomes].map((n) => h('option', { value: n }))),
    h('datalist', { id: 'lista-secretarias' }, (ata.cabecalho.secretariasPresentes ?? []).map((s) => h('option', { value: s }))),
  );
}
