/**
 * Aba 5 — Transcrição de gravações (Whisper no próprio navegador).
 * Os trechos transcritos podem ser revisados e enviados ao relato de um item
 * de pauta ou virar uma manifestação do público.
 */
import { h, campo } from '../dom.js';
import { PERFIS_WHISPER } from '../../services/transcricao/PerfisWhisper.js';
import { EXTENSOES_ACEITAS } from '../../services/transcricao/TranscricaoService.js';
import { formatarTempo } from '../../services/transcricao/TranscricaoTexto.js';

/** Um trecho da lista (exportado para ser acrescentado durante a transcrição). */
export function itemTrecho(t, selecionados) {
  return h('li', { class: `trecho${t.usado ? ' trecho-usado' : ''}`, 'data-trecho-id': t.id },
    h('label', { class: 'trecho-marca' },
      h('input', { type: 'checkbox', 'data-trecho-sel': t.id, checked: selecionados.has(t.id), 'aria-label': `Selecionar trecho de ${formatarTempo(t.inicio)}` }),
      h('span', { class: 'trecho-tempo', text: formatarTempo(t.inicio) })),
    h('textarea', { rows: 2, 'data-trecho-texto': t.id, value: t.texto, 'aria-label': `Texto do trecho de ${formatarTempo(t.inicio)}` }),
    t.usado ? h('span', { class: 'trecho-selo', text: 'usado', title: 'Já enviado para a ata' }) : null);
}

/**
 * @param {object} ata
 * @param {object} t          registro de transcrição (TranscricaoTexto.criarTranscricao)
 * @param {{emAndamento:boolean, progresso:{texto:string, fracao:number|null}|null, selecionados:Set<string>}} estado
 */
export function renderizarTranscricao(ata, t, { emAndamento = false, progresso = null, selecionados = new Set(), destino = 0 } = {}) {
  const opcoesPerfil = Object.entries(PERFIS_WHISPER).map(([valor, p]) => h('option', {
    value: valor,
    selected: t.perfil === valor,
    text: `${p.rotulo} — ${p.wasm ? `~${p.wasm.mb} MB` : `~${p.webgpu.mb} MB`}`,
  }));
  const podeRetomar = !emAndamento && t.arquivo && !t.concluida && t.processadoS > 0;
  const itens = ata.pauta.map((item, i) => h('option', { value: String(i), selected: i === destino, text: `Item ${i + 1}${item.tituloTopico ? ` — ${item.tituloTopico}` : ''}` }));

  return h('div', { class: 'aba-conteudo' },
    h('fieldset', { class: 'cartao' },
      h('legend', { text: 'Transcrever gravação' }),
      h('p', { class: 'aviso-local' },
        h('strong', { text: 'Processado neste computador. ' }),
        'O áudio não é enviado a nenhum servidor. Na primeira vez, o modelo de reconhecimento é baixado da internet (uma única vez) e fica guardado no navegador. '
        + 'A transcrição é um rascunho: revise nomes, valores e siglas antes de usar o texto na ata.'),
      h('div', { class: 'grade' },
        campo('Arquivo de áudio ou vídeo', h('input', {
          type: 'file', id: 'tr-arquivo', accept: ['audio/*', 'video/*', ...EXTENSOES_ACEITAS].join(','), disabled: emAndamento,
        }), { classe: 'col-2', ajuda: 'MP3, M4A (gravador do celular), MP4, WAV, OGG ou WEBM.' }),
        campo('Qualidade', h('select', { id: 'tr-perfil', disabled: emAndamento }, opcoesPerfil), {
          classe: 'col-2', ajuda: 'Com placa de vídeo compatível (WebGPU) o processamento é bem mais rápido.',
        })),
      podeRetomar ? h('p', { class: 'campo-ajuda' },
        `Transcrição anterior de "${t.arquivo.nome}" interrompida em ${formatarTempo(t.processadoS)} de ${formatarTempo(t.arquivo.duracaoS)}. `
        + 'Selecione o mesmo arquivo e clique em "Continuar" para retomar desse ponto.') : null,
      h('div', { class: 'barra-acoes' },
        h('button', { type: 'button', class: 'botao', 'data-acao-tr': 'iniciar', hidden: emAndamento, text: podeRetomar ? 'Continuar transcrição' : 'Transcrever' }),
        podeRetomar ? h('button', { type: 'button', class: 'botao botao-secundario', 'data-acao-tr': 'reiniciar', text: 'Começar do início' }) : null,
        h('button', { type: 'button', class: 'botao botao-perigo', 'data-acao-tr': 'cancelar', hidden: !emAndamento, text: 'Interromper' })),
      h('div', { id: 'tr-progresso', class: 'tr-progresso', hidden: !progresso, 'aria-live': 'polite' },
        h('progress', { id: 'tr-barra', max: '1', ...(progresso?.fracao == null ? {} : { value: String(progresso.fracao) }) }),
        h('span', { id: 'tr-status', text: progresso?.texto ?? '' }))),

    h('fieldset', { class: 'cartao' },
      h('legend', { id: 'tr-titulo-trechos', text: `Trechos transcritos (${t.trechos.length})` }),
      h('p', { class: 'campo-ajuda', text: 'Marque os trechos, corrija o texto se necessário e envie para a ata. O Whisper não identifica quem está falando: complete o nome do manifestante na aba "Pauta & Relatos".' }),
      h('div', { class: 'barra-acoes barra-trechos' },
        h('label', { class: 'grupo-inline' },
          h('input', { type: 'checkbox', id: 'tr-todos', checked: t.trechos.length > 0 && selecionados.size === t.trechos.length }),
          h('span', { text: 'Todos' })),
        h('label', { class: 'grupo-inline' },
          h('span', { text: 'Destino:' }),
          itens.length ? h('select', { id: 'tr-destino', 'aria-label': 'Item de pauta de destino' }, itens) : h('em', { text: 'cadastre um item de pauta' })),
        h('button', { type: 'button', class: 'botao botao-secundario', 'data-acao-tr': 'relato', text: 'Acrescentar ao relato' }),
        h('button', { type: 'button', class: 'botao botao-secundario', 'data-acao-tr': 'manifestacao', text: 'Criar manifestação' })),
      h('ol', { id: 'tr-lista', class: 'lista-trechos' }, t.trechos.map((tr) => itemTrecho(tr, selecionados))),
      t.trechos.length === 0 ? h('p', { id: 'tr-vazio', class: 'campo-ajuda', text: 'Nenhum trecho ainda.' }) : null,
      h('div', { class: 'barra-acoes' },
        h('button', { type: 'button', class: 'botao botao-secundario', 'data-acao-tr': 'txt', disabled: t.trechos.length === 0, text: 'Baixar transcrição (.txt)' }),
        h('button', { type: 'button', class: 'botao botao-perigo', 'data-acao-tr': 'descartar', disabled: emAndamento || t.trechos.length === 0, text: 'Descartar transcrição' }))),
  );
}
