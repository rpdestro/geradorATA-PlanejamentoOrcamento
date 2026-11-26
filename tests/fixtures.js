/**
 * fixtures.js — ata de exemplo baseada na "Segunda Audiência Pública da LOA 2027".
 */
import {
  criarAta, criarParticipante, criarItemPauta, criarManifestacao, criarDeliberacao, criarDadoFinanceiro,
  TIPOS_ATA, PAPEIS_MESA, TIPOS_MANIFESTACAO,
} from '../js/models/AtaModel.js';

export const ID_TACITA = '11111111-1111-4111-8111-111111111111';
export const ID_LEONARDO = '22222222-2222-4222-8222-222222222222';
export const ID_ANA = '33333333-3333-4333-8333-333333333333';
export const ID_MUNICIPE = '44444444-4444-4444-8444-444444444444';

export function ataExemplo() {
  const ata = criarAta({ agora: new Date('2026-09-23T18:00:00') });
  ata.id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  Object.assign(ata.cabecalho, {
    tipo: TIPOS_ATA.AUDIENCIA_LOA,
    exercicio: 2027,
    ordinal: 2,
    data: '2026-09-23',
    horaInicio: '18:09',
    horaEncerramento: '18:41',
    local: 'no auditório da Pinacoteca Fórum das Artes, localizado na Rua General Telles, 1040',
    finalidade: 'tratar sobre o processo de elaboração da Lei Orçamentária Anual (LOA) para o exercício de 2027',
    baseLegal: 'o artigo 48 da Lei de Responsabilidade Fiscal',
    orgaoOrganizador: 'Secretaria Municipal de Fazenda',
    secretariasPresentes: ['Secretaria Municipal de Trânsito'],
  });
  ata.participantes = [
    criarParticipante({ id: ID_TACITA, nomeCompleto: 'Tácita Mendonça', genero: 'F', cargoOuRepresentacao: 'Secretária Adjunta', orgaoEntidade: 'Secretaria Municipal de Fazenda', papelNaMesa: PAPEIS_MESA.PRESIDENTE, assina: true, cpfOuMatricula: '12345678909' }),
    criarParticipante({ id: ID_LEONARDO, nomeCompleto: 'Leonardo Gêa Amaral', genero: 'M', cargoOuRepresentacao: 'Diretor do Departamento de Planejamento, Orçamento e Gestão Econômica', papelNaMesa: PAPEIS_MESA.EXPOSITOR, assina: true, cpfOuMatricula: '7301-6' }),
    criarParticipante({ id: ID_ANA, nomeCompleto: 'Ana Maria Peixoto Fontes Vicensotto', genero: 'F', cargoOuRepresentacao: 'Supervisora de Orçamento', papelNaMesa: PAPEIS_MESA.SECRETARIO_ATA, assina: true }),
    criarParticipante({ id: ID_MUNICIPE, nomeCompleto: 'Laudo Gomes', genero: 'M', cargoOuRepresentacao: 'Munícipe', orgaoEntidade: 'Sociedade Civil', papelNaMesa: PAPEIS_MESA.OUVINTE, cpfOuMatricula: '98765432100' }),
  ];
  ata.pauta = [criarItemPauta({
    id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    ordem: 1,
    tituloTopico: 'Apresentação da LOA 2027',
    relato: 'A Secretária Adjunta apresentou a <b>fundamentação legal</b> e os montantes do orçamento previsto',
    dadosFinanceirosAnexos: [
      criarDadoFinanceiro({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', descricao: 'montante bruto', valor: 1074570286.69 }),
      criarDadoFinanceiro({ id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', descricao: 'montante líquido', valor: 996263686.69 }),
    ],
    manifestacoes: [criarManifestacao({
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      nome: 'Laudo Gomes',
      tipo: TIPOS_MANIFESTACAO.QUESTIONAMENTO,
      texto: 'se, na previsão da SEMUTRAN, já foi projetado o valor referente à arrecadação das multas',
      respondenteId: ID_TACITA,
      resposta: 'respondeu que já existe uma projeção incorporada na despesa da Secretaria',
      secretariaDestino: 'Secretaria Municipal de Trânsito',
    })],
  })];
  ata.deliberacoes = [criarDeliberacao({
    id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
    descricao: 'Realizar a audiência de tramitação da LOA',
    responsavel: 'Secretaria Municipal de Fazenda',
    prazo: '2026-10-30',
  })];
  return ata;
}
