/**
 * Aba 1 — Cabeçalho & Base Legal
 */
import { h, campo, seletor } from '../dom.js';
import { ROTULOS_TIPO, TIPOS_ATA, BASE_LEGAL_METAS, BASE_LEGAL_TRANSPARENCIA } from '../../models/AtaModel.js';
import { gerarTitulo } from '../../services/TemplateEngine.js';

export function renderizarCabecalho(ata) {
  const c = ata.cabecalho;
  const metas = c.tipo === TIPOS_ATA.AUDIENCIA_METAS_FISCAIS;

  return h('div', { class: 'aba-conteudo' },
    h('div', { class: 'grade' },
      campo('Tipo de ata', seletor('cabecalho.tipo', ROTULOS_TIPO, c.tipo, { 'data-recalcular': '' }), { classe: 'col-2' }),
      campo('Exercício', h('input', { type: 'number', min: 2000, max: 2100, value: c.exercicio, 'data-bind': 'cabecalho.exercicio', 'data-tipo': 'int', 'data-recalcular': '' })),
      metas ? campo('Quadrimestre', seletor('cabecalho.quadrimestre', { '': '—', 1: '1º', 2: '2º', 3: '3º' }, c.quadrimestre ?? '', { 'data-tipo': 'int-ou-nulo', 'data-recalcular': '' })) : null,
      campo('Ordem (opcional)', seletor('cabecalho.ordinal', {
        '': 'Não numerar', 1: 'Primeira', 2: 'Segunda', 3: 'Terceira', 4: 'Quarta', 5: 'Quinta',
      }, c.ordinal ?? '', { 'data-tipo': 'int-ou-nulo' }), { ajuda: 'Ex.: "ATA DA SEGUNDA AUDIÊNCIA PÚBLICA..."' }),
      campo('Nº da ata (opcional)', h('input', { type: 'text', value: c.numero, placeholder: 'ex.: 03/2026', 'data-bind': 'cabecalho.numero' })),
    ),
    campo('Título', h('input', {
      type: 'text', value: c.tituloPersonalizado, placeholder: gerarTitulo(c), 'data-bind': 'cabecalho.tituloPersonalizado',
    }), { ajuda: 'Deixe em branco para usar o título gerado automaticamente (exibido acima em cinza).' }),
    h('div', { class: 'grade' },
      campo('Data', h('input', { type: 'date', value: c.data, required: true, 'data-bind': 'cabecalho.data' })),
      campo('Hora de início', h('input', { type: 'time', value: c.horaInicio, required: true, 'data-bind': 'cabecalho.horaInicio' })),
      campo('Hora de encerramento', h('input', { type: 'time', value: c.horaEncerramento, 'data-bind': 'cabecalho.horaEncerramento' })),
    ),
    campo('Local', h('textarea', { rows: 2, 'data-bind': 'cabecalho.local', value: c.local }), {
      ajuda: 'Escreva com a preposição, como aparecerá no texto: "no auditório da Pinacoteca Fórum das Artes, localizado na Rua General Telles, 1040".',
    }),
    campo('Finalidade', h('textarea', { rows: 3, 'data-bind': 'cabecalho.finalidade', value: c.finalidade }), {
      ajuda: 'Completa a frase "realizou-se audiência pública para ...". Preenchida automaticamente conforme o tipo.',
    }),
    campo('Base legal', h('textarea', { rows: 2, 'data-bind': 'cabecalho.baseLegal', value: c.baseLegal }), {
      ajuda: 'Completa "conforme preceitua ...". Deixe em branco para omitir.',
    }),
    h('div', { class: 'botoes-sugestao' },
      h('span', { class: 'campo-ajuda', text: 'Inserir base legal:' }),
      h('button', { type: 'button', class: 'botao-chip', 'data-preencher': 'cabecalho.baseLegal', 'data-valor': BASE_LEGAL_TRANSPARENCIA, text: 'LRF art. 48 (LDO/LOA/PPA)' }),
      h('button', { type: 'button', class: 'botao-chip', 'data-preencher': 'cabecalho.baseLegal', 'data-valor': BASE_LEGAL_METAS, text: 'LRF art. 9º, § 4º (Metas)' }),
    ),
    campo('Órgão organizador', h('input', { type: 'text', value: c.orgaoOrganizador, 'data-bind': 'cabecalho.orgaoOrganizador' })),
    campo('Outras Secretarias/órgãos representados', h('textarea', {
      rows: 3, 'data-bind': 'cabecalho.secretariasPresentes', 'data-tipo': 'linhas', value: (c.secretariasPresentes ?? []).join('\n'),
      placeholder: 'Um por linha, ex.:\nSecretaria Municipal de Saúde\nSecretaria Municipal de Cultura',
    }), { ajuda: 'Gera: "Estavam presentes também representantes da Secretaria ... e da ...". Também alimenta as sugestões de encaminhamento.' }),
  );
}
