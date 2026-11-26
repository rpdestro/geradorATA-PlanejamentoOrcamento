/**
 * AtaSchema.js
 * JSON Schema (subconjunto do draft-07) do objeto raiz AtaDocumento e de suas
 * entidades relacionadas. É a fonte única da estrutura de dados: o validador
 * (SchemaValidator.js), a importação de backups e os testes usam este esquema.
 */

export const VERSAO_SCHEMA = 1;

export const TIPOS_ATA = Object.freeze({
  AUDIENCIA_LDO: 'AUDIENCIA_LDO',
  AUDIENCIA_LOA: 'AUDIENCIA_LOA',
  AUDIENCIA_PPA: 'AUDIENCIA_PPA',
  AUDIENCIA_METAS_FISCAIS: 'AUDIENCIA_METAS_FISCAIS',
  REUNIAO_INTERNA: 'REUNIAO_INTERNA',
  OUTRA_AUDIENCIA: 'OUTRA_AUDIENCIA',
});

export const STATUS_ATA = Object.freeze({ RASCUNHO: 'RASCUNHO', FINALIZADA: 'FINALIZADA' });

export const PAPEIS_MESA = Object.freeze({
  PRESIDENTE: 'PRESIDENTE',
  SECRETARIO_ATA: 'SECRETARIO_ATA',
  EXPOSITOR: 'EXPOSITOR',
  OUVINTE: 'OUVINTE',
});

export const TIPOS_MANIFESTACAO = Object.freeze({
  QUESTIONAMENTO: 'QUESTIONAMENTO',
  SUGESTAO: 'SUGESTAO',
  DEMANDA: 'DEMANDA',
  COMENTARIO: 'COMENTARIO',
});

export const GENEROS = Object.freeze({ M: 'M', F: 'F' });

const HORA_OU_VAZIO = { type: 'string', pattern: '^$|^([01]\\d|2[0-3]):[0-5]\\d$' };
const DATA_OU_VAZIO = { type: 'string', format: 'date-ou-vazio' };

export const SCHEMA_PARTICIPANTE = {
  $id: 'Participante',
  type: 'object',
  required: ['id', 'nomeCompleto', 'papelNaMesa'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    nomeCompleto: { type: 'string', minLength: 1, maxLength: 200 },
    genero: { type: 'string', enum: Object.values(GENEROS) },
    cpfOuMatricula: { type: 'string', maxLength: 30 },
    cargoOuRepresentacao: { type: 'string', maxLength: 200 },
    orgaoEntidade: { type: 'string', maxLength: 200 },
    papelNaMesa: { type: 'string', enum: Object.values(PAPEIS_MESA) },
    assina: { type: 'boolean' },
  },
};

export const SCHEMA_DADO_FINANCEIRO = {
  $id: 'DadoFinanceiro',
  type: 'object',
  required: ['id', 'descricao', 'valor'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    descricao: { type: 'string', minLength: 1, maxLength: 200 },
    valor: { type: 'number', minimum: -1e13, maximum: 1e13 },
  },
};

export const SCHEMA_MANIFESTACAO = {
  $id: 'Manifestacao',
  type: 'object',
  required: ['id', 'nome', 'tipo'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    nome: { type: 'string', minLength: 1, maxLength: 200 },
    genero: { type: 'string', enum: Object.values(GENEROS) },
    representacao: { type: 'string', maxLength: 200 },
    tipo: { type: 'string', enum: Object.values(TIPOS_MANIFESTACAO) },
    texto: { type: 'string', maxLength: 20000 },
    respondenteId: { type: ['string', 'null'] },
    resposta: { type: 'string', maxLength: 20000 },
    secretariaDestino: { type: 'string', maxLength: 200 },
  },
};

export const SCHEMA_ITEM_PAUTA = {
  $id: 'ItemPauta',
  type: 'object',
  required: ['id', 'ordem', 'tituloTopico', 'relato'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    ordem: { type: 'integer', minimum: 1 },
    tituloTopico: { type: 'string', maxLength: 300 },
    relato: { type: 'string', maxLength: 200000 },
    dadosFinanceirosAnexos: { type: 'array', items: SCHEMA_DADO_FINANCEIRO },
    manifestacoes: { type: 'array', items: SCHEMA_MANIFESTACAO },
  },
};

export const SCHEMA_DELIBERACAO = {
  $id: 'DeliberacaoEncaminhamento',
  type: 'object',
  required: ['id', 'descricao'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    descricao: { type: 'string', minLength: 1, maxLength: 5000 },
    responsavel: { type: 'string', maxLength: 200 },
    prazo: DATA_OU_VAZIO,
    resultadoVotacao: { type: 'string', maxLength: 300 },
  },
};

export const SCHEMA_ATA = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  $id: 'AtaDocumento',
  title: 'Ata oficial — Secretaria Municipal da Fazenda de Botucatu',
  type: 'object',
  required: ['id', 'versaoSchema', 'status', 'cabecalho', 'participantes', 'pauta', 'deliberacoes'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    versaoSchema: { type: 'integer', const: VERSAO_SCHEMA },
    status: { type: 'string', enum: Object.values(STATUS_ATA) },
    criadaEm: { type: 'string', format: 'date-time' },
    atualizadaEm: { type: 'string', format: 'date-time' },
    finalizadaEm: { type: ['string', 'null'] },
    hashSha256: { type: ['string', 'null'], pattern: '^[0-9a-f]{64}$' },
    cabecalho: {
      type: 'object',
      required: ['tipo', 'exercicio', 'data', 'horaInicio', 'local'],
      properties: {
        tipo: { type: 'string', enum: Object.values(TIPOS_ATA) },
        numero: { type: 'string', maxLength: 30 },
        exercicio: { type: 'integer', minimum: 2000, maximum: 2100 },
        quadrimestre: { type: ['integer', 'null'], minimum: 1, maximum: 3 },
        ordinal: { type: ['integer', 'null'], minimum: 1, maximum: 20 },
        tituloPersonalizado: { type: 'string', maxLength: 400 },
        data: { type: 'string', format: 'date' },
        horaInicio: { type: 'string', format: 'time' },
        horaEncerramento: HORA_OU_VAZIO,
        local: { type: 'string', minLength: 1, maxLength: 400 },
        finalidade: { type: 'string', maxLength: 1000 },
        baseLegal: { type: 'string', maxLength: 1000 },
        orgaoOrganizador: { type: 'string', maxLength: 300 },
        secretariasPresentes: { type: 'array', items: { type: 'string', maxLength: 200 } },
      },
    },
    participantes: { type: 'array', items: SCHEMA_PARTICIPANTE },
    pauta: { type: 'array', items: SCHEMA_ITEM_PAUTA },
    deliberacoes: { type: 'array', items: SCHEMA_DELIBERACAO },
    encerramento: {
      type: 'object',
      properties: { textoComplementar: { type: 'string', maxLength: 5000 } },
    },
    opcoes: {
      type: 'object',
      properties: { incluirListaPresenca: { type: 'boolean' } },
    },
  },
};
