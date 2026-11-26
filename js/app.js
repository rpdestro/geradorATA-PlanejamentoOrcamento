/**
 * app.js — inicializador e controlador de eventos.
 * Liga o estado (AtaStore) às abas do formulário, ao preview oficial em tempo
 * real, ao armazenamento local (IndexedDB/localStorage) e às exportações.
 */
import {
  criarAta, criarParticipante, criarItemPauta, criarManifestacao, criarDeliberacao, criarDadoFinanceiro,
  renumerarPauta, textosPadrao, validarParaFinalizacao, criarNovaVersao, STATUS_ATA, PAPEIS_MESA,
} from './models/AtaModel.js';
import { AtaStore } from './state/AtaStore.js';
import { DbService, ErroAtaFinalizada } from './storage/DbService.js';
import { ConfigService } from './storage/ConfigService.js';
import { gerarDocumento, gerarTitulo, VERSOES } from './services/TemplateEngine.js';
import { CryptoService, formatarHash } from './services/CryptoService.js';
import { SpeechService } from './services/SpeechService.js';
import { ExportService, URL_BRASAO, nomeArquivo } from './services/export/ExportService.js';
import { renderizarDocumento } from './services/export/HtmlRenderer.js';
import { TranscricaoService, validarArquivo, decodificarArquivo } from './services/transcricao/TranscricaoService.js';
import {
  criarTranscricao, unirTrechos, transcricaoParaTexto, formatarTempo, duracaoAproximada,
} from './services/transcricao/TranscricaoTexto.js';
import { renderizarTranscricao, itemTrecho } from './ui/abas/TranscricaoAba.js';
import { escaparHtml } from './utils/RichText.js';
import { renderizarCabecalho } from './ui/abas/CabecalhoAba.js';
import { renderizarPresenca } from './ui/abas/PresencaAba.js';
import { renderizarPauta } from './ui/abas/PautaAba.js';
import { renderizarEncaminhamentos } from './ui/abas/EncaminhamentosAba.js';
import {
  toast, mostrarErros, confirmar, abrirDialogo, dialogoListaAtas, dialogoConfiguracoes, dialogoCadastro,
} from './ui/Dialogos.js';
import { h, debounce, limpar } from './ui/dom.js';
import { gerarId } from './utils/Ids.js';

const CHAVE_ULTIMA_ATA = 'ata-fazenda-botucatu:ultima';
const CHAVE_AVISO_VOZ = 'ata-fazenda-botucatu:aviso-voz';
const CHAVE_ABA = 'ata-fazenda-botucatu:aba';

const store = new AtaStore();
const db = new DbService();
const configService = new ConfigService();
const cripto = new CryptoService();
const exportador = new ExportService();
let config = configService.carregar();
const voz = new SpeechService({ idioma: config.idiomaDitado });
const transcritor = new TranscricaoService();

const estado = {
  aba: lerPreferencia(CHAVE_ABA) || 'cabecalho',
  versao: VERSOES.INTERNA,
  pessoas: [],
  ultimoDocumento: null,
  botaoDitando: null,
  // Transcrição de gravações
  transcricao: null,
  trSelecionados: new Set(),
  trAndamento: false,
  trProgresso: null,
  trDestino: 0,
};

const RENDERIZADORES = {
  cabecalho: (ata) => renderizarCabecalho(ata),
  presenca: (ata) => renderizarPresenca(ata, { pessoas: estado.pessoas }),
  pauta: (ata) => renderizarPauta(ata),
  encaminhamentos: (ata) => renderizarEncaminhamentos(ata),
  transcricao: (ata) => renderizarTranscricao(ata, estado.transcricao ?? criarTranscricao(ata.id), {
    emAndamento: estado.trAndamento,
    progresso: estado.trProgresso,
    selecionados: estado.trSelecionados,
    destino: estado.trDestino,
  }),
};

const $ = (sel) => document.querySelector(sel);

function lerPreferencia(chave) {
  try { return localStorage.getItem(chave); } catch { return null; }
}
function gravarPreferencia(chave, valor) {
  try { localStorage.setItem(chave, valor); } catch { /* armazenamento indisponível */ }
}

// ------------------------------------------------------------------ renderização

function renderizarAba() {
  const painel = $('#painel-formulario');
  const ata = store.ata;
  const rolagem = painel.scrollTop;
  limpar(painel);
  const fs = h('fieldset', { class: 'aba-fieldset', disabled: store.somenteLeitura });
  fs.appendChild(RENDERIZADORES[estado.aba](ata));
  painel.appendChild(fs);
  if (store.somenteLeitura) painel.querySelectorAll('[contenteditable]').forEach((e) => e.setAttribute('contenteditable', 'false'));
  painel.scrollTop = rolagem;

  document.querySelectorAll('[data-aba]').forEach((b) => {
    const ativa = b.dataset.aba === estado.aba;
    b.setAttribute('aria-selected', String(ativa));
    b.tabIndex = ativa ? 0 : -1;
  });
}

const atualizarPreview = debounce(() => {
  const ata = store.ata;
  if (!ata) return;
  const destino = $('#documento');
  try {
    const doc = gerarDocumento(ata, { config, versao: estado.versao });
    estado.ultimoDocumento = doc;
    const artigo = renderizarDocumento(doc, { urlBrasao: URL_BRASAO });
    limpar(destino).appendChild(artigo);
    destino.style.setProperty('--doc-fonte', `${config.fonte}, Helvetica, sans-serif`);
    destino.style.setProperty('--doc-tamanho', `${config.tamanhoFonte}pt`);
  } catch (e) {
    limpar(destino).appendChild(h('div', { class: 'preview-erro' },
      h('strong', { text: 'Não foi possível montar o documento: ' }), e.message));
  }
}, 150);

function atualizarBarraStatus() {
  const ata = store.ata;
  const selo = $('#selo-status');
  const finalizada = ata.status === STATUS_ATA.FINALIZADA;
  selo.textContent = finalizada ? 'Finalizada' : 'Rascunho';
  selo.className = `selo selo-${finalizada ? 'finalizada' : 'rascunho'}`;
  $('#titulo-ata').textContent = ata.cabecalho.tituloPersonalizado || gerarTitulo(ata.cabecalho);
  $('#btn-finalizar').hidden = finalizada;
  $('#btn-nova-versao').hidden = !finalizada;
  $('#btn-verificar').hidden = !finalizada;
  $('#info-hash').textContent = finalizada ? `SHA-256: ${formatarHash(ata.hashSha256)}` : '';
}

// ------------------------------------------------------------------ persistência

const salvarAutomatico = debounce(async () => {
  const ata = store.ata;
  if (!ata || store.somenteLeitura) return;
  try {
    const salvo = await db.salvarAta(ata);
    ata.atualizadaEm = salvo.atualizadaEm;
    $('#info-salvamento').textContent = `Salvo às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  } catch (e) {
    $('#info-salvamento').textContent = 'Falha ao salvar';
    if (!(e instanceof ErroAtaFinalizada)) toast(`Erro ao salvar: ${e.message}`, 'erro');
  }
}, 700);

const salvarTranscricao = debounce(() => {
  const t = estado.transcricao;
  if (!t) return;
  db.salvarTranscricao(t).catch((e) => toast(`Erro ao salvar a transcrição: ${e.message}`, 'erro'));
}, 700);

async function carregarAta(ata) {
  voz.parar();
  if (store.ata && store.ata.id !== ata.id) {
    salvarAutomatico.agora(); // grava edições pendentes da ata anterior
    salvarTranscricao.agora();
    if (estado.trAndamento) {
      transcritor.cancelar();
      toast('A transcrição em andamento foi interrompida. Os trechos já prontos ficaram guardados e ela pode ser retomada.', 'info', 7000);
    }
  }
  try {
    estado.transcricao = (await db.obterTranscricao(ata.id)) ?? criarTranscricao(ata.id);
  } catch {
    estado.transcricao = criarTranscricao(ata.id);
  }
  estado.trSelecionados = new Set();
  store.definir(ata);
  gravarPreferencia(CHAVE_ULTIMA_ATA, ata.id);
}

async function novaAta() {
  const ata = criarAta({ config });
  await db.salvarAta(ata);
  await carregarAta(ata);
  estado.aba = 'cabecalho';
  renderizarAba();
  toast('Nova ata criada.');
}

// ------------------------------------------------------------------ ligação de campos

function converterValor(el) {
  const tipo = el.dataset.tipo;
  if (tipo === 'bool') return el.checked;
  if (tipo === 'int') return Number.parseInt(el.value, 10) || 0;
  if (tipo === 'int-ou-nulo') return el.value === '' ? null : Number.parseInt(el.value, 10);
  if (tipo === 'number') { const n = Number.parseFloat(el.value); return Number.isFinite(n) ? n : 0; }
  if (tipo === 'linhas') return el.value.split('\n').map((l) => l.trim()).filter(Boolean);
  if (tipo === 'texto-ou-nulo') return el.value || null;
  return el.value;
}

/** Ao trocar tipo/exercício/quadrimestre, atualiza finalidade e base legal se ainda forem as sugeridas. */
function aplicarTextosPadrao(caminho, valorNovo) {
  const c = store.ata.cabecalho;
  const antes = textosPadrao(c);
  const depois = textosPadrao({ ...c, [caminho.split('.').pop()]: valorNovo });
  store.alterar(caminho, valorNovo);
  for (const campoTexto of ['finalidade', 'baseLegal']) {
    const atual = c[campoTexto].trim();
    if (!atual || atual === antes[campoTexto]) {
      store.alterar(`cabecalho.${campoTexto}`, depois[campoTexto]);
    }
  }
}

function aoEditarCampo(ev) {
  const el = ev.target;
  if (store.somenteLeitura) return;
  if (aoEditarTranscricao(ev, el)) return;
  if (el.dataset.bindHtml !== undefined && el.isContentEditable) {
    store.alterar(el.dataset.bindHtml, el.innerHTML);
    return;
  }
  const caminho = el.dataset.bind;
  if (!caminho) return;
  // Campos que recalculam textos padrão só reagem a "change" (evita perder o foco ao digitar).
  if (el.dataset.recalcular !== undefined) {
    if (ev.type !== 'change') return;
    aplicarTextosPadrao(caminho, converterValor(el));
    renderizarAba();
    return;
  }
  if (ev.type === 'change' && el.tagName !== 'SELECT' && el.type !== 'checkbox') return;
  store.alterar(caminho, converterValor(el));
  // Seleções que mudam a estrutura de outras abas/legendas
  if (el.tagName === 'SELECT' && /papelNaMesa$/.test(caminho)) {
    const novo = el.value;
    if (novo === PAPEIS_MESA.SECRETARIO_ATA) {
      // Apenas um(a) secretário(a) da ata: os demais passam a "Expositor / Equipe".
      store.ata.participantes.forEach((p, i) => {
        if (`participantes.${i}.papelNaMesa` !== caminho && p.papelNaMesa === PAPEIS_MESA.SECRETARIO_ATA) {
          p.papelNaMesa = PAPEIS_MESA.EXPOSITOR;
        }
      });
      renderizarAba();
    }
  }
}

function aoSairDoEditor(ev) {
  const el = ev.target;
  if (el.dataset?.bindHtml === undefined || store.somenteLeitura) return;
  store.alterar(el.dataset.bindHtml, el.innerHTML);
}

function aoColar(ev) {
  const el = ev.target.closest?.('[contenteditable="true"]');
  if (!el) return;
  ev.preventDefault();
  const texto = (ev.clipboardData?.getData('text/plain') ?? '').replace(/\s*\n\s*/g, ' ');
  inserirTextoNoCursor(el, texto);
}

function inserirTextoNoCursor(el, texto) {
  const sel = window.getSelection();
  if (sel && sel.rangeCount && el.contains(sel.anchorNode)) {
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const no = document.createTextNode(texto);
    range.insertNode(no);
    range.setStartAfter(no);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  } else {
    el.appendChild(document.createTextNode(texto));
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

// ------------------------------------------------------------------ ações estruturais

const ACOES = {
  'participante-adicionar': (ata) => ata.participantes.push(criarParticipante()),
  'participante-remover': (ata, i) => ata.participantes.splice(i, 1),
  'participante-mover': (ata, i, d) => mover(ata.participantes, i, i + d),
  'item-adicionar': (ata) => { ata.pauta.push(criarItemPauta({ ordem: ata.pauta.length + 1 })); },
  'item-remover': (ata, i) => { ata.pauta.splice(i, 1); renumerarPauta(ata); },
  'item-mover': (ata, i, d) => { mover(ata.pauta, i, i + d); renumerarPauta(ata); },
  'manifestacao-adicionar': (ata, i) => ata.pauta[i].manifestacoes.push(criarManifestacao()),
  'manifestacao-remover': (ata, i, j) => ata.pauta[i].manifestacoes.splice(j, 1),
  'manifestacao-mover': (ata, i, j) => mover(ata.pauta[i].manifestacoes, j, j - 1),
  'financeiro-adicionar': (ata, i) => ata.pauta[i].dadosFinanceirosAnexos.push(criarDadoFinanceiro()),
  'financeiro-remover': (ata, i, j) => ata.pauta[i].dadosFinanceirosAnexos.splice(j, 1),
  'deliberacao-adicionar': (ata) => ata.deliberacoes.push(criarDeliberacao()),
  'deliberacao-remover': (ata, i) => ata.deliberacoes.splice(i, 1),
};

function mover(lista, de, para) {
  if (para < 0 || para >= lista.length) return;
  const [item] = lista.splice(de, 1);
  lista.splice(para, 0, item);
}

async function aoClicarFormulario(ev) {
  const formato = ev.target.closest('[data-formato]');
  if (formato) {
    ev.preventDefault();
    document.execCommand(formato.dataset.formato);
    formato.closest('.editor-container')?.querySelector('[contenteditable]')?.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  const ditar = ev.target.closest('[data-ditar]');
  if (ditar) { alternarDitado(ditar); return; }

  const acaoTr = ev.target.closest('[data-acao-tr]');
  if (acaoTr) { await acaoTranscricao(acaoTr.dataset.acaoTr); return; }

  const preencher = ev.target.closest('[data-preencher]');
  if (preencher) {
    store.alterar(preencher.dataset.preencher, preencher.dataset.valor);
    renderizarAba();
    return;
  }

  const botao = ev.target.closest('[data-acao]');
  if (!botao || store.somenteLeitura) return;
  const acao = botao.dataset.acao;
  const i = Number(botao.dataset.i);
  const j = Number(botao.dataset.j);

  if (acao === 'participante-cadastrar') {
    const p = store.ata.participantes[i];
    if (!p.nomeCompleto.trim()) { toast('Preencha o nome antes de cadastrar.', 'erro'); return; }
    const existentes = await db.listarPessoas();
    const repetido = existentes.find((x) => x.nomeCompleto.trim().toLowerCase() === p.nomeCompleto.trim().toLowerCase());
    const { id, ...dados } = p;
    await db.salvarPessoa({ ...dados, id: repetido?.id ?? gerarId() });
    estado.pessoas = await db.listarPessoas();
    toast(`${p.nomeCompleto} ${repetido ? 'atualizado(a)' : 'incluído(a)'} no cadastro.`, 'sucesso');
    renderizarAba();
    return;
  }
  if (acao === 'participante-do-cadastro') {
    const id = $('#seletor-cadastro')?.value;
    const pessoa = estado.pessoas.find((p) => p.id === id);
    if (!pessoa) { toast('Selecione uma pessoa do cadastro.', 'erro'); return; }
    if (store.ata.participantes.some((p) => p.nomeCompleto === pessoa.nomeCompleto)) {
      toast('Essa pessoa já está na lista.', 'erro'); return;
    }
    const { id: _ignorado, ...dados } = pessoa;
    store.mutar((ata) => ata.participantes.push(criarParticipante(dados)));
    renderizarAba();
    return;
  }
  if (acao.endsWith('-remover')) {
    const ok = await confirmar('Remover', 'Deseja realmente remover este registro?', 'Remover');
    if (!ok) return;
  }
  const fn = ACOES[acao];
  if (!fn) return;
  voz.parar();
  store.mutar((ata) => fn(ata, i, j));
  renderizarAba();
}

// ------------------------------------------------------------------ ditado por voz

async function alternarDitado(botao) {
  if (estado.botaoDitando === botao) { voz.parar(); return; }
  if (!voz.suportado) {
    mostrarErros('Ditado indisponível', ['Este navegador não oferece reconhecimento de voz. Use o Google Chrome ou o Microsoft Edge (computador ou Android).']);
    return;
  }
  if (lerPreferencia(CHAVE_AVISO_VOZ) !== 'ok') {
    const ok = await confirmar('Aviso sobre o ditado por voz (LGPD)',
      'O reconhecimento de voz do navegador envia o áudio aos servidores do fornecedor (Google ou Microsoft) para transcrição e exige internet. '
      + 'Evite ditar dados pessoais sensíveis (CPF, endereço, saúde). Revise sempre o texto transcrito. Deseja continuar?', 'Entendi, continuar');
    if (!ok) return;
    gravarPreferencia(CHAVE_AVISO_VOZ, 'ok');
  }
  const alvo = document.getElementById(botao.dataset.ditar);
  if (!alvo) return;
  const barra = $('#barra-ditado');
  const parcial = $('#ditado-parcial');

  voz.iniciar({
    aoTextoFinal: (texto) => {
      if (!texto) return;
      if (alvo.isContentEditable) {
        const atual = alvo.textContent;
        alvo.appendChild(document.createTextNode((atual && !/\s$/.test(atual) ? ' ' : '') + texto));
      } else {
        alvo.value = alvo.value + (alvo.value && !/\s$/.test(alvo.value) ? ' ' : '') + texto;
      }
      alvo.dispatchEvent(new Event('input', { bubbles: true }));
    },
    aoTextoParcial: (t) => { parcial.textContent = t; },
    aoEstado: (ativo) => {
      barra.hidden = !ativo;
      estado.botaoDitando?.classList.remove('gravando');
      estado.botaoDitando = ativo ? botao : null;
      if (ativo) botao.classList.add('gravando');
    },
    aoErro: (msg) => toast(msg, 'erro', 5000),
  });
}

// ------------------------------------------------------------------ transcrição de gravações

function acharTrecho(id) {
  return estado.transcricao?.trechos.find((t) => t.id === id) ?? null;
}

/** Trata edições dos controles da aba Transcrição. Retorna true se o evento era dela. */
function aoEditarTranscricao(ev, el) {
  if (el.dataset.trechoTexto !== undefined) {
    const tr = acharTrecho(el.dataset.trechoTexto);
    if (tr) { tr.texto = el.value; salvarTranscricao(); }
    return true;
  }
  if (el.dataset.trechoSel !== undefined) {
    if (ev.type === 'change') {
      if (el.checked) estado.trSelecionados.add(el.dataset.trechoSel);
      else estado.trSelecionados.delete(el.dataset.trechoSel);
      const todos = $('#tr-todos');
      if (todos) todos.checked = estado.trSelecionados.size === estado.transcricao.trechos.length;
    }
    return true;
  }
  if (el.id === 'tr-todos') {
    if (ev.type === 'change') {
      estado.trSelecionados = new Set(el.checked ? estado.transcricao.trechos.map((t) => t.id) : []);
      document.querySelectorAll('[data-trecho-sel]').forEach((c) => { c.checked = el.checked; });
    }
    return true;
  }
  if (el.id === 'tr-perfil') {
    if (ev.type === 'change') { estado.transcricao.perfil = el.value; salvarTranscricao(); }
    return true;
  }
  if (el.id === 'tr-destino') {
    if (ev.type === 'change') estado.trDestino = Number(el.value) || 0;
    return true;
  }
  return el.id === 'tr-arquivo';
}

function mostrarProgresso(texto, fracao) {
  estado.trProgresso = { texto, fracao };
  const caixa = $('#tr-progresso');
  if (!caixa) return;
  caixa.hidden = false;
  const barra = $('#tr-barra');
  if (fracao === null || fracao === undefined) barra.removeAttribute('value');
  else barra.value = Math.min(1, Math.max(0, fracao));
  $('#tr-status').textContent = texto;
}

function acrescentarTrechosNaTela(novos) {
  const lista = $('#tr-lista');
  if (!lista) return;
  $('#tr-vazio')?.remove();
  novos.forEach((t) => lista.appendChild(itemTrecho(t, estado.trSelecionados)));
  const titulo = $('#tr-titulo-trechos');
  if (titulo) titulo.textContent = `Trechos transcritos (${estado.transcricao.trechos.length})`;
}

async function manterTelaLigada() {
  try { return (await navigator.wakeLock?.request('screen')) ?? null; } catch { return null; }
}

async function iniciarTranscricao({ reiniciar = false } = {}) {
  const arquivo = $('#tr-arquivo')?.files?.[0];
  const erros = validarArquivo(arquivo);
  if (erros.length) { await mostrarErros('Não é possível transcrever', erros); return; }

  const t = estado.transcricao;
  const perfil = $('#tr-perfil')?.value || t.perfil;
  const mesmoArquivo = t.arquivo?.nome === arquivo.name && t.arquivo?.tamanho === arquivo.size;
  let inicioS = 0;
  if (!reiniciar && mesmoArquivo && !t.concluida && t.processadoS > 0) {
    inicioS = t.processadoS;
  } else if (t.trechos.length) {
    const ok = await confirmar('Nova transcrição', 'Os trechos já transcritos desta ata serão substituídos. Deseja continuar?', 'Substituir');
    if (!ok) return;
  }
  if (inicioS === 0) {
    t.trechos = [];
    t.processadoS = 0;
    t.concluida = false;
    estado.trSelecionados = new Set();
  }
  t.perfil = perfil;

  estado.trAndamento = true;
  estado.trProgresso = { texto: 'Lendo o arquivo…', fracao: null };
  renderizarAba();
  const trava = await manterTelaLigada();
  const arquivosModelo = new Map();

  try {
    const amostras = await decodificarArquivo(arquivo);
    t.arquivo = { nome: arquivo.name, tamanho: arquivo.size, duracaoS: amostras.length / 16000 };
    await db.salvarTranscricao(t);

    await transcritor.transcrever(amostras, {
      perfil,
      inicioS,
      aoProgressoModelo: (p) => {
        arquivosModelo.set(p.arquivo, p);
        let carregado = 0; let total = 0;
        for (const a of arquivosModelo.values()) { carregado += a.carregado ?? 0; total += a.total ?? 0; }
        const mb = (n) => Math.round(n / 1e6);
        mostrarProgresso(`Baixando o modelo de reconhecimento (somente na primeira vez): ${mb(carregado)} de ${mb(total)} MB…`, total ? carregado / total : null);
      },
      aoProgresso: (p) => {
        if (p.fase === 'modelo') { mostrarProgresso('Preparando o modelo de reconhecimento…', null); return; }
        t.processadoS = p.processadoS;
        const onde = p.dispositivo === 'webgpu' ? 'a placa de vídeo' : 'o processador';
        const resta = p.restanteMs === null ? '' : ` — restam cerca de ${duracaoAproximada(p.restanteMs)}`;
        mostrarProgresso(`Transcrevendo ${formatarTempo(p.processadoS)} de ${formatarTempo(p.totalS)}${resta} (usando ${onde}).`, p.processadoS / p.totalS);
      },
      aoTrechos: async (novos, fimS) => {
        t.trechos.push(...novos);
        t.processadoS = fimS;
        if (estado.transcricao === t) acrescentarTrechosNaTela(novos);
        await db.salvarTranscricao(t);
      },
    });
    t.processadoS = t.arquivo.duracaoS;
    t.concluida = true;
    estado.trProgresso = null;
    toast(`Transcrição concluída: ${t.trechos.length} trecho(s).`, 'sucesso', 6000);
  } catch (e) {
    estado.trProgresso = null;
    if (e.name === 'AbortError') {
      toast('Transcrição interrompida. Os trechos já transcritos foram guardados.');
    } else {
      const rede = /fetch|network|rede|load|import/i.test(e.message);
      await mostrarErros('Falha na transcrição', [
        e.message,
        rede ? 'Na primeira utilização é preciso internet para baixar o modelo. Se a rede bloquear os endereços cdn.jsdelivr.net ou huggingface.co, peça a liberação à equipe de TI.' : null,
      ].filter(Boolean));
    }
  } finally {
    estado.trAndamento = false;
    trava?.release?.().catch?.(() => {});
    await db.salvarTranscricao(t).catch(() => {});
    if (estado.aba === 'transcricao' && estado.transcricao === t) renderizarAba();
  }
}

function enviarTrechos(destino) {
  if (store.somenteLeitura) { toast('A ata está finalizada. Crie uma nova versão para alterá-la.', 'erro'); return; }
  const t = estado.transcricao;
  const selecionados = t.trechos.filter((tr) => estado.trSelecionados.has(tr.id));
  if (!selecionados.length) { toast('Marque ao menos um trecho.', 'erro'); return; }
  const i = Number($('#tr-destino')?.value ?? estado.trDestino);
  if (!store.ata.pauta[i]) { toast('Cadastre um item de pauta na aba "Pauta & Relatos".', 'erro'); return; }
  const texto = unirTrechos(selecionados);

  store.mutar((ata) => {
    const item = ata.pauta[i];
    if (destino === 'relato') {
      const atual = (item.relato ?? '').trim();
      item.relato = atual ? `${atual} ${escaparHtml(texto)}` : escaparHtml(texto);
    } else {
      item.manifestacoes.push(criarManifestacao({ texto }));
    }
  });
  selecionados.forEach((tr) => { tr.usado = true; });
  estado.trSelecionados = new Set();
  salvarTranscricao();
  renderizarAba();
  toast(destino === 'relato'
    ? `Texto acrescentado ao relato do item ${i + 1}.`
    : `Manifestação criada no item ${i + 1}. Complete o nome e a resposta na aba "Pauta & Relatos".`, 'sucesso', 6000);
}

async function acaoTranscricao(acao) {
  const t = estado.transcricao;
  if (acao === 'iniciar') await iniciarTranscricao();
  else if (acao === 'reiniciar') await iniciarTranscricao({ reiniciar: true });
  else if (acao === 'cancelar') transcritor.cancelar();
  else if (acao === 'relato' || acao === 'manifestacao') enviarTrechos(acao);
  else if (acao === 'txt') {
    exportador.baixar(nomeArquivo(store.ata, 'txt').replace(/^ata_/, 'transcricao_'), `﻿${transcricaoParaTexto(t)}`, 'text/plain;charset=utf-8');
  } else if (acao === 'descartar') {
    const ok = await confirmar('Descartar transcrição', 'Os trechos transcritos desta ata serão apagados deste navegador. O texto já enviado para a ata não é afetado.', 'Descartar');
    if (!ok) return;
    await db.excluirTranscricao(t.ataId);
    estado.transcricao = criarTranscricao(t.ataId);
    estado.trSelecionados = new Set();
    renderizarAba();
    toast('Transcrição descartada.');
  }
}

// ------------------------------------------------------------------ comandos da barra

async function finalizar() {
  const erros = validarParaFinalizacao(store.ata);
  if (erros.length) { await mostrarErros('Pendências para finalizar a ata', erros); return; }
  const ok = await confirmar('Finalizar ata',
    'Após finalizada, a ata ficará bloqueada para edição e receberá um código de autenticidade (SHA-256). '
    + 'Correções posteriores exigirão uma nova versão. Confirma?', 'Finalizar');
  if (!ok) return;
  try {
    const ata = structuredClone(store.ata);
    ata.status = STATUS_ATA.FINALIZADA;
    ata.finalizadaEm = new Date().toISOString();
    ata.atualizadaEm = ata.finalizadaEm;
    ata.hashSha256 = await cripto.gerarHash(ata);
    await db.salvarAta(ata, { permitirFinalizacao: true });
    await carregarAta(ata);
    toast('Ata finalizada e autenticada.', 'sucesso');
  } catch (e) {
    toast(`Não foi possível finalizar: ${e.message}`, 'erro', 6000);
  }
}

async function verificar() {
  const r = await cripto.verificar(store.ata);
  await abrirDialogo({
    titulo: r.autentica ? 'Ata autêntica' : 'Atenção: conteúdo divergente',
    conteudo: [
      h('p', { text: r.autentica
        ? 'O conteúdo atual corresponde exatamente ao código de autenticidade registrado na finalização.'
        : 'O conteúdo não corresponde ao código registrado. O arquivo pode ter sido alterado após a finalização.' }),
      h('p', { class: 'hash' }, h('strong', { text: 'Registrado: ' }), formatarHash(r.hashRegistrado ?? '—')),
      h('p', { class: 'hash' }, h('strong', { text: 'Calculado: ' }), formatarHash(r.hashCalculado)),
    ],
  });
}

async function novaVersao() {
  const ok = await confirmar('Nova versão', 'Será criada uma cópia editável (rascunho) desta ata para retificação. A versão finalizada permanece inalterada.', 'Criar cópia');
  if (!ok) return;
  const copia = criarNovaVersao(store.ata);
  await db.salvarAta(copia);
  await carregarAta(copia);
  toast('Nova versão criada em rascunho.', 'sucesso');
}

async function abrirLista() {
  const escolha = await dialogoListaAtas(await db.listarAtas());
  if (!escolha) return;
  if (escolha.acao === 'abrir') {
    const ata = await db.obterAta(escolha.id);
    if (ata) await carregarAta(ata);
  } else if (escolha.acao === 'excluir') {
    const ok = await confirmar('Excluir ata', 'Esta ação não pode ser desfeita. Deseja excluir o rascunho?', 'Excluir');
    if (!ok) return;
    await db.excluirAta(escolha.id);
    toast('Rascunho excluído.');
    if (escolha.id === store.ata.id) {
      const restantes = await db.listarAtas();
      if (restantes.length) await carregarAta(await db.obterAta(restantes[0].id));
      else await novaAta();
    }
  }
}

function importar() {
  const input = h('input', { type: 'file', accept: '.json,application/json' });
  input.addEventListener('change', async () => {
    const arquivo = input.files?.[0];
    if (!arquivo) return;
    if (arquivo.size > 20 * 1024 * 1024) { toast('Arquivo muito grande (máx. 20 MB).', 'erro'); return; }
    try {
      const ata = await db.importarJSON(await arquivo.text());
      await carregarAta(ata);
      if (ata.status === STATUS_ATA.FINALIZADA) {
        const r = await cripto.verificar(ata);
        toast(r.autentica ? 'Ata finalizada importada — autenticidade conferida.' : 'ATENÇÃO: ata importada com código de autenticidade divergente!', r.autentica ? 'sucesso' : 'erro', 7000);
      } else {
        toast('Ata importada.', 'sucesso');
      }
    } catch (e) {
      await mostrarErros('Não foi possível importar', e.message.split('\n'));
    }
  });
  input.click();
}

async function exportar(formato) {
  const doc = gerarDocumento(store.ata, { config, versao: estado.versao });
  try {
    if (formato === 'pdf') exportador.imprimir(doc);
    else if (formato === 'docx') await exportador.exportarDocx(doc, store.ata, config);
    else if (formato === 'html') await exportador.exportarHtml(doc, store.ata, config);
    else if (formato === 'json') exportador.exportarJson(store.ata, db.exportarJSON(store.ata));
  } catch (e) {
    toast(`Falha na exportação: ${e.message}`, 'erro', 6000);
  }
}

async function configurar() {
  const nova = await dialogoConfiguracoes(config);
  if (!nova) return;
  config = nova === 'padrao' ? configService.restaurarPadrao() : configService.salvar(nova);
  toast('Configurações salvas.', 'sucesso');
  atualizarPreview();
}

async function cadastro() {
  await dialogoCadastro(estado.pessoas, async (id) => {
    await db.excluirPessoa(id);
    estado.pessoas = await db.listarPessoas();
    return estado.pessoas;
  });
  if (estado.aba === 'presenca') renderizarAba();
}

// ------------------------------------------------------------------ inicialização

function ligarEventos() {
  const painel = $('#painel-formulario');
  painel.addEventListener('input', aoEditarCampo);
  painel.addEventListener('change', aoEditarCampo);
  painel.addEventListener('focusout', aoSairDoEditor);
  painel.addEventListener('paste', aoColar);
  painel.addEventListener('click', aoClicarFormulario);
  painel.addEventListener('mousedown', (ev) => { if (ev.target.closest('[data-formato]')) ev.preventDefault(); });

  const abas = [...document.querySelectorAll('[data-aba]')];
  abas.forEach((b) => b.addEventListener('click', () => {
    estado.aba = b.dataset.aba;
    gravarPreferencia(CHAVE_ABA, estado.aba);
    voz.parar();
    renderizarAba();
    $('#painel-formulario').scrollTop = 0;
  }));
  $('.abas').addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
    const idx = abas.findIndex((b) => b.dataset.aba === estado.aba);
    const prox = abas[(idx + (ev.key === 'ArrowRight' ? 1 : abas.length - 1)) % abas.length];
    prox.click();
    prox.focus();
  });

  document.querySelectorAll('[name="versao"]').forEach((r) => r.addEventListener('change', () => {
    estado.versao = r.value;
    atualizarPreview();
  }));
  document.querySelectorAll('[data-modo]').forEach((b) => b.addEventListener('click', () => {
    document.body.dataset.modo = b.dataset.modo;
    document.querySelectorAll('[data-modo]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }));

  const comandos = {
    '#btn-nova': novaAta,
    '#btn-abrir': abrirLista,
    '#btn-importar': importar,
    '#btn-exportar-json': () => exportar('json'),
    '#btn-finalizar': finalizar,
    '#btn-nova-versao': novaVersao,
    '#btn-verificar': verificar,
    '#btn-config': configurar,
    '#btn-cadastro': cadastro,
    '#btn-pdf': () => exportar('pdf'),
    '#btn-docx': () => exportar('docx'),
    '#btn-html': () => exportar('html'),
    '#btn-parar-ditado': () => voz.parar(),
  };
  for (const [sel, fn] of Object.entries(comandos)) {
    $(sel).addEventListener('click', async () => {
      try { await fn(); } catch (e) { toast(e.message, 'erro', 6000); }
    });
  }

  $('#btn-menu').addEventListener('click', () => {
    const menu = $('#menu-secundario');
    const aberto = menu.classList.toggle('aberto');
    $('#btn-menu').setAttribute('aria-expanded', String(aberto));
  });
  $('#menu-secundario').addEventListener('click', (ev) => {
    if (ev.target.closest('button')) {
      $('#menu-secundario').classList.remove('aberto');
      $('#btn-menu').setAttribute('aria-expanded', 'false');
    }
  });

  window.addEventListener('beforeunload', (ev) => {
    salvarAutomatico.agora();
    salvarTranscricao.agora();
    if (estado.trAndamento) { ev.preventDefault(); ev.returnValue = ''; } // avisa antes de interromper a transcrição
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) salvarAutomatico.agora(); });
}

store.assinar((evento) => {
  if (evento.tipo === 'carregada') {
    renderizarAba();
    atualizarBarraStatus();
  } else {
    salvarAutomatico();
    if (evento.tipo === 'estrutura' || evento.caminho?.startsWith('cabecalho.')) atualizarBarraStatus();
  }
  atualizarPreview();
});

async function iniciar() {
  ligarEventos();
  try {
    await db.abrir();
    estado.pessoas = await db.listarPessoas();
    const ultimaId = lerPreferencia(CHAVE_ULTIMA_ATA);
    let ata = ultimaId ? await db.obterAta(ultimaId) : null;
    if (!ata) {
      const lista = await db.listarAtas();
      ata = lista.length ? await db.obterAta(lista[0].id) : null;
    }
    if (ata) await carregarAta(ata);
    else await novaAta();
  } catch (e) {
    toast(`Armazenamento local indisponível: ${e.message}. Os dados não serão salvos.`, 'erro', 8000);
    store.definir(criarAta({ config }));
  }

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline indisponível */ });
  }
}

iniciar();
