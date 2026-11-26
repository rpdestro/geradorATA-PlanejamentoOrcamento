/**
 * AtaModel.js
 * Fábricas das entidades, textos padrão por tipo de ata, validação de esquema
 * e regras de negócio para finalização.
 */
import {
  SCHEMA_ATA, VERSAO_SCHEMA, TIPOS_ATA, STATUS_ATA, PAPEIS_MESA, TIPOS_MANIFESTACAO, GENEROS,
} from './AtaSchema.js';
import { validarSchema } from './SchemaValidator.js';
import { gerarId } from '../utils/Ids.js';
import { ordinalPorExtenso, parseHora } from '../utils/Formatters.js';
import { textoPlano } from '../utils/RichText.js';

export { TIPOS_ATA, STATUS_ATA, PAPEIS_MESA, TIPOS_MANIFESTACAO, GENEROS, VERSAO_SCHEMA };

export const ROTULOS_TIPO = Object.freeze({
  AUDIENCIA_LDO: 'Audiência Pública — LDO',
  AUDIENCIA_LOA: 'Audiência Pública — LOA',
  AUDIENCIA_PPA: 'Audiência Pública — PPA',
  AUDIENCIA_METAS_FISCAIS: 'Audiência Pública — Metas Fiscais (LRF art. 9º, § 4º)',
  OUTRA_AUDIENCIA: 'Outra audiência pública',
  REUNIAO_INTERNA: 'Reunião interna',
});

export const ROTULOS_PAPEL = Object.freeze({
  PRESIDENTE: 'Presidente / Condução',
  SECRETARIO_ATA: 'Secretário(a) da ata',
  EXPOSITOR: 'Expositor / Equipe',
  OUVINTE: 'Ouvinte / Público',
});

export const ROTULOS_MANIFESTACAO = Object.freeze({
  QUESTIONAMENTO: 'Questionamento',
  SUGESTAO: 'Sugestão',
  DEMANDA: 'Demanda / Solicitação',
  COMENTARIO: 'Comentário',
});

const LRF = 'da Lei Complementar Federal nº 101, de 4 de maio de 2000 (Lei de Responsabilidade Fiscal)';
export const BASE_LEGAL_TRANSPARENCIA = `o artigo 48, § 1º, inciso I, ${LRF}`;
export const BASE_LEGAL_METAS = `o artigo 9º, § 4º, ${LRF}`;

export function ehAudiencia(tipo) {
  return tipo !== TIPOS_ATA.REUNIAO_INTERNA;
}

/** Textos sugeridos (finalidade e base legal) conforme o tipo da ata. */
export function textosPadrao({ tipo, exercicio, quadrimestre }) {
  const ex = exercicio ?? '';
  switch (tipo) {
    case TIPOS_ATA.AUDIENCIA_LDO:
      return {
        finalidade: `captação de sugestões orçamentárias da população para a elaboração da Lei de Diretrizes Orçamentárias (LDO) para o exercício de ${ex}`,
        baseLegal: BASE_LEGAL_TRANSPARENCIA,
      };
    case TIPOS_ATA.AUDIENCIA_LOA:
      return {
        finalidade: `tratar sobre o processo de elaboração da Lei Orçamentária Anual (LOA) para o exercício de ${ex}`,
        baseLegal: BASE_LEGAL_TRANSPARENCIA,
      };
    case TIPOS_ATA.AUDIENCIA_PPA:
      return {
        finalidade: `tratar sobre o processo de elaboração do Plano Plurianual (PPA) para o quadriênio ${ex}–${Number(ex) + 3}`,
        baseLegal: BASE_LEGAL_TRANSPARENCIA,
      };
    case TIPOS_ATA.AUDIENCIA_METAS_FISCAIS: {
      const q = quadrimestre ? `${ordinalPorExtenso(quadrimestre)} quadrimestre` : 'quadrimestre';
      return {
        finalidade: `demonstrar e avaliar o cumprimento das metas fiscais referentes ao ${q} de ${ex}`,
        baseLegal: BASE_LEGAL_METAS,
      };
    }
    default:
      return { finalidade: '', baseLegal: '' };
  }
}

function hojeISO(agora = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${agora.getFullYear()}-${p(agora.getMonth() + 1)}-${p(agora.getDate())}`;
}

function horaAtual(agora = new Date()) {
  return `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`;
}

export function criarParticipante(dados = {}) {
  return {
    id: gerarId(),
    nomeCompleto: '',
    genero: GENEROS.M,
    cpfOuMatricula: '',
    cargoOuRepresentacao: '',
    orgaoEntidade: '',
    papelNaMesa: PAPEIS_MESA.EXPOSITOR,
    assina: false,
    ...dados,
  };
}

export function criarDadoFinanceiro(dados = {}) {
  return { id: gerarId(), descricao: '', valor: 0, ...dados };
}

export function criarManifestacao(dados = {}) {
  return {
    id: gerarId(),
    nome: '',
    genero: GENEROS.M,
    representacao: '',
    tipo: TIPOS_MANIFESTACAO.QUESTIONAMENTO,
    texto: '',
    respondenteId: null,
    resposta: '',
    secretariaDestino: '',
    ...dados,
  };
}

export function criarItemPauta(dados = {}) {
  return {
    id: gerarId(),
    ordem: 1,
    tituloTopico: '',
    relato: '',
    dadosFinanceirosAnexos: [],
    manifestacoes: [],
    ...dados,
  };
}

export function criarDeliberacao(dados = {}) {
  return { id: gerarId(), descricao: '', responsavel: '', prazo: '', resultadoVotacao: '', ...dados };
}

/**
 * Cria uma nova ata em rascunho.
 * @param {{config?: object, agora?: Date}} [opcoes]
 */
export function criarAta({ config = {}, agora = new Date() } = {}) {
  const tipo = TIPOS_ATA.AUDIENCIA_LDO;
  const exercicio = agora.getFullYear() + 1;
  const padrao = textosPadrao({ tipo, exercicio });
  const iso = agora.toISOString();
  return {
    id: gerarId(),
    versaoSchema: VERSAO_SCHEMA,
    status: STATUS_ATA.RASCUNHO,
    criadaEm: iso,
    atualizadaEm: iso,
    finalizadaEm: null,
    hashSha256: null,
    cabecalho: {
      tipo,
      numero: '',
      exercicio,
      quadrimestre: null,
      ordinal: null,
      tituloPersonalizado: '',
      data: hojeISO(agora),
      horaInicio: horaAtual(agora),
      horaEncerramento: '',
      local: config.localPadrao ?? '',
      finalidade: padrao.finalidade,
      baseLegal: padrao.baseLegal,
      orgaoOrganizador: config.orgaoOrganizador ?? 'Secretaria Municipal da Fazenda',
      secretariasPresentes: [],
    },
    participantes: [],
    pauta: [criarItemPauta({ ordem: 1, tituloTopico: 'Exposição e manifestações do público' })],
    deliberacoes: [],
    encerramento: { textoComplementar: '' },
    opcoes: { incluirListaPresenca: true },
  };
}

/** Validação estrutural contra o JSON Schema. */
export function validarAta(ata) {
  return validarSchema(ata, SCHEMA_ATA);
}

/**
 * Regras de negócio exigidas para finalizar (lavrar) a ata.
 * @returns {string[]} mensagens de erro (vazio = pode finalizar)
 */
export function validarParaFinalizacao(ata) {
  const { valido, erros } = validarAta(ata);
  const msgs = valido ? [] : erros.map((e) => `${e.caminho}: ${e.mensagem}`);
  if (!valido) return msgs;

  const c = ata.cabecalho;
  if (!c.horaEncerramento) {
    msgs.push('Informe a hora de encerramento.');
  } else {
    const ini = parseHora(c.horaInicio);
    const fim = parseHora(c.horaEncerramento);
    if (fim.h * 60 + fim.m <= ini.h * 60 + ini.m) msgs.push('A hora de encerramento deve ser posterior à hora de início.');
  }
  if (ehAudiencia(c.tipo) && !c.finalidade.trim()) msgs.push('Informe a finalidade da audiência.');

  const presidentes = ata.participantes.filter((p) => p.papelNaMesa === PAPEIS_MESA.PRESIDENTE);
  const secretarios = ata.participantes.filter((p) => p.papelNaMesa === PAPEIS_MESA.SECRETARIO_ATA);
  if (presidentes.length === 0) msgs.push('Indique quem presidiu/conduziu os trabalhos (papel "Presidente").');
  if (secretarios.length !== 1) msgs.push('Indique exatamente uma pessoa como "Secretário(a) da ata" (quem lavra a ata).');

  if (ata.pauta.length === 0) msgs.push('Inclua ao menos um item de pauta.');
  ata.pauta.forEach((item, i) => {
    const temConteudo = textoPlano(item.relato).trim() || item.manifestacoes.length > 0;
    if (!temConteudo) msgs.push(`Item de pauta ${i + 1}: preencha o relato ou registre manifestações.`);
    item.manifestacoes.forEach((m, j) => {
      if (!m.texto.trim()) msgs.push(`Item ${i + 1}, manifestação ${j + 1} (${m.nome}): descreva o conteúdo da manifestação.`);
    });
  });
  ata.deliberacoes.forEach((d, i) => {
    if (!d.descricao.trim()) msgs.push(`Encaminhamento ${i + 1}: descrição obrigatória.`);
  });
  return msgs;
}

/** Reatribui a ordem dos itens de pauta (1, 2, 3...). */
export function renumerarPauta(ata) {
  ata.pauta.forEach((item, i) => { item.ordem = i + 1; });
  return ata;
}

/**
 * Normaliza um objeto importado (preenche campos opcionais ausentes) e valida.
 * @throws {Error} com a lista de erros quando o arquivo não é uma ata válida
 */
export function normalizarImportacao(dados) {
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)) {
    throw new Error('Arquivo não contém um objeto de ata.');
  }
  if (dados.versaoSchema !== VERSAO_SCHEMA) {
    throw new Error(`Versão de esquema não suportada: ${dados.versaoSchema ?? 'ausente'}.`);
  }
  const base = criarAta();
  const ata = {
    ...base,
    ...dados,
    cabecalho: { ...base.cabecalho, ...(dados.cabecalho ?? {}) },
    encerramento: { ...base.encerramento, ...(dados.encerramento ?? {}) },
    opcoes: { ...base.opcoes, ...(dados.opcoes ?? {}) },
    participantes: (dados.participantes ?? []).map((p) => criarParticipante(p)),
    pauta: (dados.pauta ?? []).map((item) => criarItemPauta({
      ...item,
      dadosFinanceirosAnexos: (item.dadosFinanceirosAnexos ?? []).map((d) => criarDadoFinanceiro(d)),
      manifestacoes: (item.manifestacoes ?? []).map((m) => criarManifestacao(m)),
    })),
    deliberacoes: (dados.deliberacoes ?? []).map((d) => criarDeliberacao(d)),
  };
  const { valido, erros } = validarAta(ata);
  if (!valido) {
    const lista = erros.slice(0, 8).map((e) => `• ${e.caminho}: ${e.mensagem}`).join('\n');
    throw new Error(`O arquivo não é uma ata válida:\n${lista}`);
  }
  return ata;
}

/** Cria uma cópia editável (novo id, rascunho) de uma ata — usada para retificações. */
export function criarNovaVersao(ata, agora = new Date()) {
  const copia = structuredClone(ata);
  copia.id = gerarId();
  copia.status = STATUS_ATA.RASCUNHO;
  copia.hashSha256 = null;
  copia.finalizadaEm = null;
  copia.criadaEm = agora.toISOString();
  copia.atualizadaEm = copia.criadaEm;
  return copia;
}
