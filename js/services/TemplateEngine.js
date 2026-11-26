/**
 * TemplateEngine.js
 * Converte o JSON da ata em um "Documento Oficial" intermediário (IR),
 * redigido em linguagem administrativa no padrão das atas da Secretaria
 * Municipal da Fazenda de Botucatu (texto corrido, data e hora por extenso,
 * lavratura e assinaturas).
 *
 * O IR é consumido pelos renderizadores (HTML/preview/impressão e DOCX),
 * garantindo que todos os formatos tenham exatamente o mesmo texto.
 *
 * @typedef {import('../utils/RichText.js').Run} Run
 * @typedef {Object} DocumentoOficial
 * @property {{exibirBrasao: boolean, linhas: string[]}} cabecalho
 * @property {string} identificacao
 * @property {string} titulo
 * @property {Run[][]} paragrafos
 * @property {{nome: string, cargo: string}[]} assinaturas
 * @property {{titulo: string, colunas: string[], linhas: string[][]}|null} listaPresenca
 * @property {{linhas: string[]}} rodape
 * @property {{versao: string, status: string, hash: string|null}} metadados
 */
import {
  dataPorExtenso, horaPorExtenso, dataLonga, moeda, mascararDocumento, formatarCPF,
  listaPorExtenso, ordinalPorExtenso,
} from '../utils/Formatters.js';
import { htmlParaRuns, normalizarEspacos } from '../utils/RichText.js';
import {
  TIPOS_ATA, PAPEIS_MESA, TIPOS_MANIFESTACAO, STATUS_ATA, ehAudiencia,
} from '../models/AtaModel.js';

export const VERSOES = Object.freeze({ INTERNA: 'INTERNA', TRANSPARENCIA: 'TRANSPARENCIA' });

export const CONFIG_PADRAO_DOCUMENTO = Object.freeze({
  exibirBrasao: true,
  linhasCabecalho: ['PREFEITURA MUNICIPAL DE BOTUCATU', 'SECRETARIA MUNICIPAL DA FAZENDA'],
  paragrafoUnico: true,
  estiloData: 'cardinal',
});

// ---------------------------------------------------------------- gramática

const FEMININOS = /^(secretaria|câmara|camara|comissão|comissao|associação|associacao|coordenadoria|diretoria|prefeitura|ouvidoria|procuradoria|controladoria|superintendência|assessoria|fundação|fundacao|autarquia|empresa|universidade|faculdade|sociedade|ordem|guarda|defesa|casa|escola|unidade|divisão|divisao|seção|secao|gerência|gerencia)\b/i;

/** Heurística de gênero para nomes de órgãos/entidades. */
export function generoOrgao(nome) {
  return FEMININOS.test(String(nome ?? '').trim()) ? 'F' : 'M';
}

const art = (g) => (g === 'F' ? 'a' : 'o');
const ao = (g) => (g === 'F' ? 'à' : 'ao');
const pelo = (g) => (g === 'F' ? 'pela' : 'pelo');
const de = (g) => (g === 'F' ? 'da' : 'do');
const tratamento = (g) => (g === 'F' ? 'Sra.' : 'Sr.');

/** "Secretária Adjunta, Sra. Tácita Mendonça" ou "Sra. Tácita Mendonça". */
function referenciaFormal(p) {
  const cargo = (p.cargoOuRepresentacao ?? '').trim();
  const nome = (p.nomeCompleto ?? '').trim();
  return cargo ? `${cargo}, ${tratamento(p.genero)} ${nome}` : `${tratamento(p.genero)} ${nome}`;
}

/** Referência com aposto fechado por vírgula quando há cargo (para meio de frase). */
function referenciaComAposto(p) {
  return referenciaFormal(p) + ((p.cargoOuRepresentacao ?? '').trim() ? ',' : '');
}

const t = (texto, estilo = {}) => ({ texto, ...estilo });

function finalizarRuns(runs) {
  const r = normalizarEspacos(runs);
  if (!r.length) return r;
  const ultimo = r[r.length - 1];
  if (!/[.!?…:;]$/.test(ultimo.texto)) r.push(t('.'));
  else if (/[:;]$/.test(ultimo.texto)) ultimo.texto = ultimo.texto.replace(/[:;]$/, '.');
  return r;
}

function frase(texto) {
  return finalizarRuns([t(texto)]);
}

// ---------------------------------------------------------------- título

export function gerarTitulo(cabecalho) {
  const c = cabecalho;
  const audiencia = ehAudiencia(c.tipo);
  const ord = c.ordinal ? ordinalPorExtenso(c.ordinal, { feminino: true }).toLocaleUpperCase('pt-BR') : '';
  let prefixo;
  if (audiencia) prefixo = ord ? `ATA DA ${ord} AUDIÊNCIA PÚBLICA` : 'ATA DE AUDIÊNCIA PÚBLICA';
  else prefixo = ord ? `ATA DA ${ord} REUNIÃO` : 'ATA DE REUNIÃO';

  const ex = c.exercicio;
  let assunto;
  switch (c.tipo) {
    case TIPOS_ATA.AUDIENCIA_LDO: assunto = `LEI DE DIRETRIZES ORÇAMENTÁRIAS ${ex}`; break;
    case TIPOS_ATA.AUDIENCIA_LOA: assunto = `LEI ORÇAMENTÁRIA ANUAL (LOA) – EXERCÍCIO DE ${ex}`; break;
    case TIPOS_ATA.AUDIENCIA_PPA: assunto = `PLANO PLURIANUAL (PPA) ${ex}–${Number(ex) + 3}`; break;
    case TIPOS_ATA.AUDIENCIA_METAS_FISCAIS:
      assunto = `AVALIAÇÃO DO CUMPRIMENTO DAS METAS FISCAIS – ${c.quadrimestre ? `${c.quadrimestre}º QUADRIMESTRE DE ` : ''}${ex}`;
      break;
    default: assunto = (c.orgaoOrganizador ?? '').toLocaleUpperCase('pt-BR');
  }
  return assunto ? `${prefixo} – ${assunto}` : prefixo;
}

// ---------------------------------------------------------------- seções

function secaoAbertura(ata, config) {
  const c = ata.cabecalho;
  const audiencia = ehAudiencia(c.tipo);
  let evento;
  if (audiencia) evento = c.ordinal ? `a ${ordinalPorExtenso(c.ordinal, { feminino: true })} audiência pública` : 'audiência pública';
  else evento = c.ordinal ? `a ${ordinalPorExtenso(c.ordinal, { feminino: true })} reunião` : 'reunião';

  let texto = `${dataPorExtenso(c.data, { estilo: config.estiloData })}, ${horaPorExtenso(c.horaInicio)}, ${c.local.trim()}, realizou-se ${evento}`;
  if (c.finalidade?.trim()) texto += ` para ${c.finalidade.trim()}`;
  if (c.baseLegal?.trim()) texto += `, conforme preceitua ${c.baseLegal.trim()}`;
  return frase(texto);
}

function secaoOrganizacao(ata) {
  const c = ata.cabecalho;
  const runs = [];
  const nomeEvento = ehAudiencia(c.tipo) ? 'A audiência' : 'A reunião';
  const equipe = ata.participantes.filter((p) => p.papelNaMesa !== PAPEIS_MESA.OUVINTE && p.nomeCompleto.trim());
  const org = (c.orgaoOrganizador ?? '').trim();

  if (org) {
    let texto = `${nomeEvento} foi promovida ${pelo(generoOrgao(org))} ${org}`;
    if (equipe.length) {
      const itens = equipe.map((p) => [p.nomeCompleto.trim(), p.cargoOuRepresentacao.trim()].filter(Boolean).join(', '));
      const lista = itens.length > 1 ? `${itens.slice(0, -1).join('; ')} e ${itens[itens.length - 1]}` : itens[0];
      texto += `, representada por: ${lista}`;
    }
    runs.push(...frase(texto));
  }

  const secretarias = (c.secretariasPresentes ?? []).map((s) => s.trim()).filter(Boolean);
  if (secretarias.length) {
    const lista = listaPorExtenso(secretarias.map((s) => `${de(generoOrgao(s))} ${s}`));
    runs.push(t(' '), ...frase(`Estavam presentes também representantes ${lista}`));
  }

  const presidentes = ata.participantes.filter((p) => p.papelNaMesa === PAPEIS_MESA.PRESIDENTE && p.nomeCompleto.trim());
  if (presidentes.length) {
    const refs = presidentes.map((p) => `${pelo(p.genero)} ${referenciaFormal(p)}`);
    runs.push(t(' '), ...frase(`Os trabalhos foram conduzidos ${listaPorExtenso(refs)}`));
  }
  return runs;
}

const VERBOS_MANIFESTACAO = {
  [TIPOS_MANIFESTACAO.QUESTIONAMENTO]: 'questionou',
  [TIPOS_MANIFESTACAO.SUGESTAO]: 'sugeriu',
  [TIPOS_MANIFESTACAO.DEMANDA]: 'solicitou',
  [TIPOS_MANIFESTACAO.COMENTARIO]: 'manifestou-se',
};

const OBJETO_ENCAMINHAMENTO = {
  [TIPOS_MANIFESTACAO.QUESTIONAMENTO]: 'A questão será encaminhada',
  [TIPOS_MANIFESTACAO.SUGESTAO]: 'A sugestão será encaminhada',
  [TIPOS_MANIFESTACAO.DEMANDA]: 'A demanda será encaminhada',
  [TIPOS_MANIFESTACAO.COMENTARIO]: 'A manifestação será encaminhada',
};

function secaoManifestacao(m, ata) {
  const runs = [];
  const sujeito = `${m.genero === 'F' ? 'A sra.' : 'O sr.'} ${m.nome.trim()}`;
  const repr = m.representacao?.trim() ? `, ${m.representacao.trim()},` : '';
  runs.push(...finalizarRuns([t(`${sujeito}${repr} ${VERBOS_MANIFESTACAO[m.tipo] ?? 'manifestou-se'} `), ...htmlParaRuns(m.texto)]));

  const resposta = m.resposta?.trim();
  if (resposta) {
    const respondente = ata.participantes.find((p) => p.id === m.respondenteId);
    const inicio = respondente ? `Em resposta, ${art(respondente.genero)} ${referenciaComAposto(respondente)} ` : 'Em resposta, ';
    runs.push(t(' '), ...finalizarRuns([t(inicio), ...htmlParaRuns(resposta)]));
  }
  const destino = m.secretariaDestino?.trim();
  if (destino) {
    runs.push(t(' '), ...frase(`${OBJETO_ENCAMINHAMENTO[m.tipo]} ${ao(generoOrgao(destino))} ${destino} para análise e resposta`));
  }
  return runs;
}

function secaoPauta(ata) {
  const c = ata.cabecalho;
  const audiencia = ehAudiencia(c.tipo);
  const exibirTitulos = !audiencia || ata.pauta.length > 1;
  const runs = [];
  let palavraFranqueada = false;

  [...ata.pauta].sort((a, b) => a.ordem - b.ordem).forEach((item, idx) => {
    const blocos = [];
    if (exibirTitulos && item.tituloTopico.trim()) {
      const abertura = idx === 0 ? 'Passou-se' : 'Em seguida, passou-se';
      blocos.push(...frase(`${abertura} ao ${ordinalPorExtenso(idx + 1)} item da pauta: ${item.tituloTopico.trim()}`));
    }
    const relato = htmlParaRuns(item.relato);
    if (relato.length) blocos.push(t(' '), ...finalizarRuns(relato));

    const dados = (item.dadosFinanceirosAnexos ?? []).filter((d) => d.descricao.trim() && Number.isFinite(d.valor));
    if (dados.length) {
      const itens = dados.map((d) => `${d.descricao.trim()}: ${moeda(d.valor)}`);
      const lista = itens.length > 1 ? `${itens.slice(0, -1).join('; ')}; e ${itens[itens.length - 1]}` : itens[0];
      blocos.push(t(' '), ...frase(`Foram apresentados os seguintes valores — ${lista}`));
    }

    if (item.manifestacoes?.length) {
      if (audiencia && !palavraFranqueada) {
        blocos.push(t(' '), ...frase('A seguir, a palavra foi franqueada ao público para questionamentos, sugestões e demandas'));
        palavraFranqueada = true;
      }
      item.manifestacoes.forEach((m) => blocos.push(t(' '), ...secaoManifestacao(m, ata)));
    }
    if (blocos.length) runs.push(t(' '), ...blocos);
  });
  return normalizarEspacos(runs);
}

function secaoDeliberacoes(ata) {
  const lista = ata.deliberacoes.filter((d) => d.descricao.trim());
  if (!lista.length) return [];
  const itens = lista.map((d, i) => {
    let s = `(${i + 1}) ${d.descricao.trim().replace(/[.;]+$/, '')}`;
    const complementos = [];
    if (d.responsavel?.trim()) complementos.push(`tendo como responsável ${d.responsavel.trim()}`);
    if (d.prazo) complementos.push(`com prazo até ${dataLonga(d.prazo)}`);
    if (complementos.length) s += `, ${complementos.join(' e ')}`;
    if (d.resultadoVotacao?.trim()) s += `, ${d.resultadoVotacao.trim().charAt(0).toLocaleLowerCase('pt-BR')}${d.resultadoVotacao.trim().slice(1)}`;
    return s;
  });
  return frase(`Foram definidos os seguintes encaminhamentos: ${itens.join('; ')}`);
}

function secaoEncerramento(ata) {
  const c = ata.cabecalho;
  const runs = [];
  const complemento = htmlParaRuns(ata.encerramento?.textoComplementar ?? '');
  if (complemento.length) runs.push(...finalizarRuns(complemento), t(' '));

  const evento = ehAudiencia(c.tipo) ? 'a audiência' : 'a reunião';
  const hora = c.horaEncerramento ? `${horaPorExtenso(c.horaEncerramento)}, ` : '';
  const presidente = ata.participantes.find((p) => p.papelNaMesa === PAPEIS_MESA.PRESIDENTE && p.nomeCompleto.trim());
  if (presidente) {
    runs.push(...frase(`Nada mais havendo a tratar, ${hora}${art(presidente.genero)} ${referenciaComAposto(presidente)} agradeceu a presença de todos e encerrou ${evento}`));
  } else {
    runs.push(...frase(`Nada mais havendo a tratar, ${hora}foi encerrada ${evento}`));
  }

  const secretario = ata.participantes.find((p) => p.papelNaMesa === PAPEIS_MESA.SECRETARIO_ATA && p.nomeCompleto.trim());
  if (secretario) {
    const outros = ata.participantes.filter((p) => p.assina && p.id !== secretario.id && p.nomeCompleto.trim());
    const cargo = secretario.cargoOuRepresentacao.trim();
    let lavratura = `Eu, ${secretario.nomeCompleto.trim()}${cargo ? `, ${cargo},` : ''}`;
    if (outros.length) {
      lavratura += ` lavrei a presente ata, que assino juntamente com ${listaPorExtenso(outros.map((p) => `${art(p.genero)} ${referenciaFormal(p)}`))}`;
    } else {
      lavratura += ' lavrei e assino a presente ata';
    }
    runs.push(t(' '), ...frase(lavratura));
  }
  return runs;
}

function montarAssinaturas(ata) {
  const secretario = ata.participantes.find((p) => p.papelNaMesa === PAPEIS_MESA.SECRETARIO_ATA && p.nomeCompleto.trim());
  const signatarios = ata.participantes.filter((p) => p.assina && p !== secretario && p.nomeCompleto.trim());
  if (secretario) signatarios.push(secretario);
  return signatarios.map((p) => ({ nome: p.nomeCompleto.trim(), cargo: p.cargoOuRepresentacao.trim() }));
}

function montarListaPresenca(ata, versao) {
  if (!ata.opcoes?.incluirListaPresenca) return null;
  const pessoas = ata.participantes.filter((p) => p.nomeCompleto.trim());
  if (!pessoas.length) return null;
  const doc = (v) => (versao === VERSOES.TRANSPARENCIA ? mascararDocumento(v) : formatarCPF(v));
  return {
    titulo: 'LISTA DE PRESENÇA',
    colunas: ['Nº', 'Nome', 'Cargo / Representação', 'Órgão / Entidade', 'CPF / Matrícula', 'Assinatura'],
    linhas: pessoas.map((p, i) => [
      String(i + 1), p.nomeCompleto.trim(), p.cargoOuRepresentacao.trim(), p.orgaoEntidade.trim(), doc(p.cpfOuMatricula), '',
    ]),
  };
}

// ---------------------------------------------------------------- API

/**
 * @param {object} ata AtaDocumento
 * @param {{config?: object, versao?: string}} [opcoes]
 * @returns {DocumentoOficial}
 */
export function gerarDocumento(ata, { config = {}, versao = VERSOES.INTERNA } = {}) {
  if (!ata || !ata.cabecalho) throw new TypeError('Ata inválida: cabeçalho ausente.');
  if (!Object.values(VERSOES).includes(versao)) throw new RangeError(`Versão desconhecida: ${versao}`);
  const cfg = { ...CONFIG_PADRAO_DOCUMENTO, ...config };

  const secoes = [
    secaoAbertura(ata, cfg),
    secaoOrganizacao(ata),
    secaoPauta(ata),
    secaoDeliberacoes(ata),
    secaoEncerramento(ata),
  ].filter((s) => s.length);

  let paragrafos;
  if (cfg.paragrafoUnico) {
    paragrafos = [normalizarEspacos(secoes.flatMap((s, i) => (i ? [t(' '), ...s] : s)))];
  } else {
    paragrafos = secoes.map((s) => normalizarEspacos(s));
  }

  const rodape = [];
  if (ata.status !== STATUS_ATA.FINALIZADA) rodape.push('RASCUNHO — documento sem validade oficial');
  if (ata.hashSha256) rodape.push(`Código de autenticidade (SHA-256): ${ata.hashSha256}`);
  rodape.push(versao === VERSOES.TRANSPARENCIA
    ? 'Versão para publicação — dados pessoais mascarados (Lei nº 13.709/2018 – LGPD)'
    : 'Versão interna — contém dados pessoais, uso restrito');

  return {
    cabecalho: { exibirBrasao: !!cfg.exibirBrasao, linhas: [...(cfg.linhasCabecalho ?? [])].filter((l) => l.trim()) },
    identificacao: ata.cabecalho.numero?.trim() ? `Ata nº ${ata.cabecalho.numero.trim()}` : '',
    titulo: ata.cabecalho.tituloPersonalizado?.trim() || gerarTitulo(ata.cabecalho),
    paragrafos,
    assinaturas: montarAssinaturas(ata),
    listaPresenca: montarListaPresenca(ata, versao),
    rodape: { linhas: rodape },
    metadados: { versao, status: ata.status, hash: ata.hashSha256 ?? null },
  };
}

/** Texto puro do documento (útil para testes e para área de transferência). */
export function documentoParaTexto(doc) {
  return [doc.titulo, ...doc.paragrafos.map((p) => p.map((r) => r.texto).join(''))].join('\n\n');
}
