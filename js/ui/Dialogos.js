/**
 * Dialogos.js — diálogos modais (<dialog>) e notificações (toast).
 */
import { h, campo, limpar } from './dom.js';
import { ROTULOS_TIPO } from '../models/AtaModel.js';
import { dataCurta } from '../utils/Formatters.js';

export function toast(mensagem, tipo = 'info', ms = 3500) {
  let area = document.getElementById('area-toast');
  if (!area) {
    area = h('div', { id: 'area-toast', class: 'area-toast', role: 'status', 'aria-live': 'polite' });
    document.body.appendChild(area);
  }
  const t = h('div', { class: `toast toast-${tipo}`, text: mensagem });
  area.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

/**
 * Abre um diálogo modal.
 * @param {{titulo: string, conteudo: Node|Node[], botoes?: {rotulo: string, valor: any, classe?: string}[]}} opcoes
 * @returns {Promise<any>} valor do botão clicado (ou null se fechado)
 */
export function abrirDialogo({ titulo, conteudo, botoes = [{ rotulo: 'Fechar', valor: null }] }) {
  return new Promise((resolve) => {
    let resolvido = false;
    // Resolve direto no clique (não depende do evento "close", ausente em alguns WebViews).
    const fechar = (valor) => {
      if (resolvido) return;
      resolvido = true;
      if (dlg.open) dlg.close();
      dlg.remove();
      resolve(valor);
    };
    const dlg = h('dialog', { class: 'dialogo', 'aria-labelledby': 'dialogo-titulo' },
      h('div', { class: 'dialogo-form' },
        h('h2', { id: 'dialogo-titulo', text: titulo }),
        h('div', { class: 'dialogo-corpo' }, conteudo),
        h('div', { class: 'dialogo-botoes' },
          botoes.map((b) => h('button', {
            type: 'button', class: b.classe ?? 'botao botao-secundario', text: b.rotulo,
            onclick: () => fechar(b.valor),
          })))));
    // Elementos do conteúdo com [data-fechar] também encerram o diálogo (valor null).
    dlg.addEventListener('click', (ev) => { if (ev.target.closest('[data-fechar]')) fechar(null); });
    dlg.addEventListener('cancel', (ev) => { ev.preventDefault(); fechar(null); }); // tecla Esc
    dlg.addEventListener('close', () => fechar(null));
    document.body.appendChild(dlg);
    dlg.showModal();
  });
}

export function mostrarErros(titulo, erros) {
  return abrirDialogo({
    titulo,
    conteudo: h('ul', { class: 'lista-erros' }, erros.map((e) => h('li', { text: e }))),
  });
}

export function confirmar(titulo, mensagem, rotuloOk = 'Confirmar') {
  return abrirDialogo({
    titulo,
    conteudo: h('p', { text: mensagem }),
    botoes: [{ rotulo: 'Cancelar', valor: false }, { rotulo: rotuloOk, valor: true, classe: 'botao' }],
  });
}

/** Lista de atas salvas. Resolve com { acao: 'abrir'|'excluir', id } ou null. */
export async function dialogoListaAtas(atas) {
  const formatarAtualizacao = (iso) => {
    try { return new Date(iso).toLocaleString('pt-BR'); } catch { return iso; }
  };
  let escolha = null;
  const lista = atas.length
    ? h('ul', { class: 'lista-atas' }, atas.map((a) => h('li', { class: 'item-ata' },
      h('div', {},
        h('strong', { text: a.titulo || `${ROTULOS_TIPO[a.tipo] ?? a.tipo} — ${a.exercicio}` }),
        h('div', { class: 'item-ata-meta' },
          h('span', { class: `selo selo-${(a.status ?? '').toLowerCase()}`, text: a.status === 'FINALIZADA' ? 'Finalizada' : 'Rascunho' }),
          ` Reunião em ${a.data ? dataCurta(a.data) : '—'} · alterada em ${formatarAtualizacao(a.atualizadaEm)}`)),
      h('div', { class: 'item-ata-botoes' },
        h('button', { type: 'button', class: 'botao', 'data-fechar': '', text: 'Abrir', onclick: () => { escolha = { acao: 'abrir', id: a.id }; } }),
        a.status !== 'FINALIZADA'
          ? h('button', { type: 'button', class: 'botao botao-perigo', 'data-fechar': '', text: 'Excluir', onclick: () => { escolha = { acao: 'excluir', id: a.id }; } })
          : null))))
    : h('p', { class: 'vazio', text: 'Nenhuma ata salva neste navegador.' });
  await abrirDialogo({ titulo: 'Minhas atas', conteudo: lista, botoes: [{ rotulo: 'Fechar', valor: null }] });
  return escolha;
}

/** Diálogo de configurações. Resolve com a nova configuração ou null. */
export async function dialogoConfiguracoes(config) {
  const cfg = structuredClone(config);
  const linhas = h('textarea', { rows: 4, value: cfg.linhasCabecalho.join('\n') });
  const brasao = h('input', { type: 'checkbox', checked: cfg.exibirBrasao });
  const orgao = h('input', { type: 'text', value: cfg.orgaoOrganizador });
  const local = h('textarea', { rows: 2, value: cfg.localPadrao });
  const unico = h('input', { type: 'checkbox', checked: cfg.paragrafoUnico });
  const estilo = h('select', {},
    h('option', { value: 'cardinal', selected: cfg.estiloData === 'cardinal', text: 'Aos vinte e três dias do mês...' }),
    h('option', { value: 'ordinal', selected: cfg.estiloData === 'ordinal', text: 'Ao vigésimo terceiro dia do mês...' }));
  const fonte = h('select', {}, ['Arial', 'Times New Roman', 'Calibri'].map((f) => h('option', { value: f, selected: cfg.fonte === f, text: f })));
  const tamanho = h('input', { type: 'number', min: 10, max: 14, value: cfg.tamanhoFonte });

  const ok = await abrirDialogo({
    titulo: 'Configurações',
    conteudo: [
      campo('Linhas do cabeçalho oficial', linhas, { ajuda: 'Uma por linha (máx. 5). A primeira aparece em negrito.' }),
      h('label', { class: 'campo campo-check' }, brasao, h('span', { text: 'Exibir brasão no cabeçalho' })),
      campo('Órgão organizador padrão', orgao),
      campo('Local padrão (novas atas)', local),
      h('label', { class: 'campo campo-check' }, unico, h('span', { text: 'Texto corrido em parágrafo único (padrão de ata)' })),
      campo('Estilo da data por extenso', estilo),
      h('div', { class: 'grade' }, campo('Fonte', fonte, { classe: 'col-2' }), campo('Tamanho (pt)', tamanho)),
    ],
    botoes: [{ rotulo: 'Cancelar', valor: false }, { rotulo: 'Restaurar padrão', valor: 'padrao' }, { rotulo: 'Salvar', valor: true, classe: 'botao' }],
  });
  if (ok === 'padrao') return 'padrao';
  if (!ok) return null;
  return {
    ...cfg,
    linhasCabecalho: linhas.value.split('\n').map((l) => l.trim()).filter(Boolean),
    exibirBrasao: brasao.checked,
    orgaoOrganizador: orgao.value.trim(),
    localPadrao: local.value.trim(),
    paragrafoUnico: unico.checked,
    estiloData: estilo.value,
    fonte: fonte.value,
    tamanhoFonte: Number(tamanho.value),
  };
}

/** Cadastro de participantes frequentes (somente consulta e exclusão). */
export async function dialogoCadastro(pessoas, aoExcluir) {
  const lista = h('ul', { class: 'lista-atas' });
  const desenhar = (itens) => {
    limpar(lista);
    if (!itens.length) { lista.appendChild(h('li', { class: 'vazio', text: 'Cadastro vazio. Use o ícone de salvar em um participante para incluí-lo aqui.' })); return; }
    itens.forEach((p) => lista.appendChild(h('li', { class: 'item-ata' },
      h('div', {}, h('strong', { text: p.nomeCompleto }), h('div', { class: 'item-ata-meta', text: [p.cargoOuRepresentacao, p.orgaoEntidade].filter(Boolean).join(' — ') })),
      h('button', {
        type: 'button', class: 'botao botao-perigo', text: 'Excluir',
        onclick: async () => { desenhar(await aoExcluir(p.id)); },
      }))));
  };
  desenhar(pessoas);
  await abrirDialogo({ titulo: 'Cadastro de participantes', conteudo: lista });
}
