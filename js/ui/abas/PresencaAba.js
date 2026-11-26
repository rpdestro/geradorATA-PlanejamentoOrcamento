/**
 * Aba 2 — Lista de Presença (participantes, papéis na mesa e signatários)
 */
import { h, campo, seletor, icone } from '../dom.js';
import { ROTULOS_PAPEL } from '../../models/AtaModel.js';

const GENEROS = { M: 'Sr.', F: 'Sra.' };

export function botaoAcao(acao, rotulo, { i, j, nomeIcone, classe = 'botao-icone', titulo } = {}) {
  return h('button', {
    type: 'button', class: classe, 'data-acao': acao, 'data-i': i, 'data-j': j,
    title: titulo ?? rotulo, 'aria-label': titulo ?? rotulo,
  }, nomeIcone ? icone(nomeIcone) : null, nomeIcone && classe === 'botao-icone' ? null : rotulo);
}

function cartaoParticipante(p, i, total) {
  const base = `participantes.${i}`;
  return h('fieldset', { class: 'cartao' },
    h('legend', { text: `${i + 1}. ${p.nomeCompleto || 'Novo participante'}` }),
    h('div', { class: 'cartao-acoes' },
      i > 0 ? botaoAcao('participante-mover', 'Mover para cima', { i, j: -1, nomeIcone: 'cima' }) : null,
      i < total - 1 ? botaoAcao('participante-mover', 'Mover para baixo', { i, j: 1, nomeIcone: 'baixo' }) : null,
      botaoAcao('participante-cadastrar', 'Salvar no cadastro de participantes', { i, nomeIcone: 'salvar' }),
      botaoAcao('participante-remover', 'Remover participante', { i, nomeIcone: 'lixo' }),
    ),
    h('div', { class: 'grade' },
      campo('Tratamento', seletor(`${base}.genero`, GENEROS, p.genero)),
      campo('Nome completo', h('input', { type: 'text', value: p.nomeCompleto, required: true, 'data-bind': `${base}.nomeCompleto`, autocomplete: 'off' }), { classe: 'col-3' }),
    ),
    h('div', { class: 'grade' },
      campo('Cargo / Representação', h('input', { type: 'text', value: p.cargoOuRepresentacao, list: 'lista-cargos', 'data-bind': `${base}.cargoOuRepresentacao` }), { classe: 'col-2' }),
      campo('Órgão / Entidade', h('input', { type: 'text', value: p.orgaoEntidade, list: 'lista-orgaos', 'data-bind': `${base}.orgaoEntidade` }), { classe: 'col-2' }),
    ),
    h('div', { class: 'grade' },
      campo('CPF ou matrícula', h('input', { type: 'text', value: p.cpfOuMatricula, inputmode: 'numeric', 'data-bind': `${base}.cpfOuMatricula`, autocomplete: 'off' }), { ajuda: 'Mascarado na versão Transparência (LGPD).' }),
      campo('Papel na mesa', seletor(`${base}.papelNaMesa`, ROTULOS_PAPEL, p.papelNaMesa)),
      h('label', { class: 'campo campo-check' },
        h('input', { type: 'checkbox', checked: !!p.assina, 'data-bind': `${base}.assina`, 'data-tipo': 'bool' }),
        h('span', { text: 'Assina a ata' })),
    ),
  );
}

export function renderizarPresenca(ata, { pessoas = [] } = {}) {
  const lista = ata.participantes;
  return h('div', { class: 'aba-conteudo' },
    h('p', { class: 'nota' },
      'Integram o texto da ata os participantes com papel diferente de "Ouvinte". ',
      'O "Presidente" conduz e encerra os trabalhos; o "Secretário(a) da ata" lavra o documento e assina por último.'),
    h('div', { class: 'barra-acoes' },
      botaoAcao('participante-adicionar', 'Adicionar participante', { classe: 'botao', nomeIcone: 'mais' }),
      pessoas.length
        ? h('div', { class: 'grupo-inline' },
          h('select', { id: 'seletor-cadastro', 'aria-label': 'Participante do cadastro' },
            h('option', { value: '', text: 'Cadastro de participantes…' }),
            pessoas.map((p) => h('option', { value: p.id, text: `${p.nomeCompleto}${p.cargoOuRepresentacao ? ` — ${p.cargoOuRepresentacao}` : ''}` }))),
          botaoAcao('participante-do-cadastro', 'Incluir', { classe: 'botao botao-secundario' }))
        : null,
    ),
    lista.length
      ? lista.map((p, i) => cartaoParticipante(p, i, lista.length))
      : h('p', { class: 'vazio', text: 'Nenhum participante registrado.' }),
    h('label', { class: 'campo campo-check' },
      h('input', { type: 'checkbox', checked: !!ata.opcoes?.incluirListaPresenca, 'data-bind': 'opcoes.incluirListaPresenca', 'data-tipo': 'bool' }),
      h('span', { text: 'Anexar lista de presença ao final do documento' })),
    h('datalist', { id: 'lista-cargos' },
      ['Secretário Municipal da Fazenda', 'Secretária Adjunta de Assuntos da Fazenda', 'Diretor do Departamento de Planejamento, Orçamento e Gestão Econômica',
        'Supervisora de Orçamento', 'Contador Geral', 'Vereador', 'Munícipe', 'Presidente do Conselho Municipal']
        .map((v) => h('option', { value: v }))),
    h('datalist', { id: 'lista-orgaos' },
      ['Prefeitura Municipal de Botucatu', 'Secretaria Municipal da Fazenda', 'Câmara Municipal de Botucatu', 'Sociedade Civil']
        .map((v) => h('option', { value: v }))),
  );
}
