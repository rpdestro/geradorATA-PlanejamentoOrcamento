/**
 * Aba 4 — Encaminhamentos / Deliberações e encerramento
 */
import { h, campo } from '../dom.js';
import { botaoAcao } from './PresencaAba.js';

function cartaoDeliberacao(d, i) {
  const base = `deliberacoes.${i}`;
  return h('fieldset', { class: 'cartao' },
    h('legend', { text: `Encaminhamento ${i + 1}` }),
    h('div', { class: 'cartao-acoes' }, botaoAcao('deliberacao-remover', 'Remover encaminhamento', { i, nomeIcone: 'lixo' })),
    campo('Descrição', h('textarea', { rows: 2, 'data-bind': `${base}.descricao`, value: d.descricao, required: true, placeholder: 'ex.: consolidar as sugestões recebidas em relatório e publicá-lo no Portal da Transparência' })),
    h('div', { class: 'grade' },
      campo('Responsável', h('input', { type: 'text', value: d.responsavel, list: 'lista-secretarias-enc', 'data-bind': `${base}.responsavel` }), { classe: 'col-2' }),
      campo('Prazo', h('input', { type: 'date', value: d.prazo, 'data-bind': `${base}.prazo` })),
    ),
    campo('Resultado da votação (opcional)', h('input', { type: 'text', value: d.resultadoVotacao, list: 'lista-votacao', 'data-bind': `${base}.resultadoVotacao` })),
  );
}

export function renderizarEncaminhamentos(ata) {
  return h('div', { class: 'aba-conteudo' },
    ata.deliberacoes.length
      ? ata.deliberacoes.map((d, i) => cartaoDeliberacao(d, i))
      : h('p', { class: 'vazio', text: 'Nenhum encaminhamento registrado.' }),
    h('div', { class: 'barra-acoes' }, botaoAcao('deliberacao-adicionar', 'Adicionar encaminhamento', { classe: 'botao', nomeIcone: 'mais' })),
    h('h3', { text: 'Encerramento' }),
    campo('Texto complementar antes do encerramento (opcional)', h('textarea', {
      rows: 3, 'data-bind': 'encerramento.textoComplementar', value: ata.encerramento?.textoComplementar ?? '',
      placeholder: 'ex.: A Secretária Adjunta informou que as respostas serão consolidadas em relatório e disponibilizadas no Portal da Transparência.',
    }), { ajuda: 'O fechamento "Nada mais havendo a tratar..." e a lavratura são gerados automaticamente a partir da lista de presença e da hora de encerramento.' }),
    h('datalist', { id: 'lista-votacao' },
      ['Aprovado por unanimidade', 'Aprovado por maioria', 'Rejeitado'].map((v) => h('option', { value: v }))),
    h('datalist', { id: 'lista-secretarias-enc' },
      (ata.cabecalho.secretariasPresentes ?? []).map((s) => h('option', { value: s }))),
  );
}
