/**
 * Formatters.js
 * Conversões para a linguagem administrativa oficial: números, datas e horas
 * por extenso, moeda (BRL) e máscaras de dados pessoais (LGPD).
 * Módulo puro (sem DOM), testável em Node.
 */

const UNIDADES = [
  'zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove',
  'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete',
  'dezoito', 'dezenove',
];
const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CENTENAS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

const ORDINAIS_UNIDADE = ['', 'primeiro', 'segundo', 'terceiro', 'quarto', 'quinto', 'sexto', 'sétimo', 'oitavo', 'nono'];
const ORDINAIS_DEZENA = ['', 'décimo', 'vigésimo', 'trigésimo', 'quadragésimo', 'quinquagésimo', 'sexagésimo', 'septuagésimo', 'octogésimo', 'nonagésimo'];

function feminizar(palavra) {
  if (palavra === 'um') return 'uma';
  if (palavra === 'dois') return 'duas';
  if (palavra.endsWith('entos')) return palavra.replace(/entos$/, 'entas');
  return palavra;
}

/** Converte 0..999 por extenso. */
function centenaPorExtenso(n, feminino) {
  if (n === 0) return '';
  if (n === 100) return 'cem';
  const partes = [];
  const c = Math.floor(n / 100);
  const resto = n % 100;
  if (c > 0) partes.push(feminino ? feminizar(CENTENAS[c]) : CENTENAS[c]);
  if (resto > 0) {
    if (resto < 20) {
      partes.push(feminino ? feminizar(UNIDADES[resto]) : UNIDADES[resto]);
    } else {
      const d = Math.floor(resto / 10);
      const u = resto % 10;
      partes.push(DEZENAS[d] + (u ? ' e ' + (feminino ? feminizar(UNIDADES[u]) : UNIDADES[u]) : ''));
    }
  }
  return partes.join(' e ');
}

/**
 * Número inteiro por extenso (0 a 999.999.999.999).
 * @param {number} numero
 * @param {{feminino?: boolean}} [opcoes]
 */
export function numeroPorExtenso(numero, { feminino = false } = {}) {
  if (!Number.isInteger(numero) || numero < 0 || numero > 999_999_999_999) {
    throw new RangeError(`Número inválido para conversão por extenso: ${numero}`);
  }
  if (numero === 0) return 'zero';

  const grupos = [];
  let n = numero;
  while (n > 0) {
    grupos.push(n % 1000);
    n = Math.floor(n / 1000);
  }

  const escalas = [
    { s: '', p: '' },
    { s: 'mil', p: 'mil' },
    { s: 'milhão', p: 'milhões' },
    { s: 'bilhão', p: 'bilhões' },
  ];

  const partes = [];
  for (let i = grupos.length - 1; i >= 0; i--) {
    const g = grupos[i];
    if (g === 0) continue;
    // Milhões e bilhões são substantivos masculinos.
    const fem = i <= 1 ? feminino : false;
    let texto;
    if (i === 1 && g === 1) texto = 'mil';
    else if (i === 0) texto = centenaPorExtenso(g, fem);
    else texto = `${centenaPorExtenso(g, fem)} ${g === 1 ? escalas[i].s : escalas[i].p}`;
    partes.push({ texto, valor: g });
  }

  let resultado = partes[0].texto;
  for (let i = 1; i < partes.length; i++) {
    const ultimo = i === partes.length - 1;
    const { texto, valor } = partes[i];
    const usaE = ultimo && (valor < 100 || valor % 100 === 0);
    resultado += (usaE ? ' e ' : ' ') + texto;
  }
  return resultado;
}

/** Ordinal por extenso (1 a 99): 23 → "vigésimo terceiro". */
export function ordinalPorExtenso(numero, { feminino = false } = {}) {
  if (!Number.isInteger(numero) || numero < 1 || numero > 99) {
    throw new RangeError(`Ordinal fora do intervalo suportado (1-99): ${numero}`);
  }
  const d = Math.floor(numero / 10);
  const u = numero % 10;
  const partes = [ORDINAIS_DEZENA[d], ORDINAIS_UNIDADE[u]].filter(Boolean);
  return partes.map((p) => (feminino ? p.replace(/o$/, 'a') : p)).join(' ');
}

/**
 * Valida e decompõe uma data ISO (AAAA-MM-DD).
 * @returns {{ano:number, mes:number, dia:number}}
 */
export function parseData(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    throw new TypeError(`Data inválida (esperado AAAA-MM-DD): ${iso}`);
  }
  const [ano, mes, dia] = iso.split('-').map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) {
    throw new TypeError(`Data inexistente no calendário: ${iso}`);
  }
  return { ano, mes, dia };
}

/** Valida e decompõe uma hora (HH:MM). */
export function parseHora(hora) {
  if (typeof hora !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) {
    throw new TypeError(`Hora inválida (esperado HH:MM): ${hora}`);
  }
  const [h, m] = hora.split(':').map(Number);
  return { h, m };
}

/**
 * "2026-11-26" → "Aos vinte e seis dias do mês de novembro do ano de dois mil e vinte e seis"
 * @param {string} iso
 * @param {{estilo?: 'cardinal'|'ordinal'}} [opcoes]
 */
export function dataPorExtenso(iso, { estilo = 'cardinal' } = {}) {
  const { ano, mes, dia } = parseData(iso);
  let inicio;
  if (dia === 1) inicio = 'Ao primeiro dia';
  else if (estilo === 'ordinal') inicio = `Ao ${ordinalPorExtenso(dia)} dia`;
  else inicio = `Aos ${numeroPorExtenso(dia)} dias`;
  return `${inicio} do mês de ${MESES[mes - 1]} do ano de ${numeroPorExtenso(ano)}`;
}

/** "14:00" → "às quatorze horas"; "18:09" → "às dezoito horas e nove minutos". */
export function horaPorExtenso(hora) {
  const { h, m } = parseHora(hora);
  const preposicao = h <= 1 ? 'à' : 'às';
  const horas = `${numeroPorExtenso(h, { feminino: true })} ${h <= 1 ? 'hora' : 'horas'}`;
  const minutos = m === 0 ? '' : ` e ${numeroPorExtenso(m)} ${m === 1 ? 'minuto' : 'minutos'}`;
  return `${preposicao} ${horas}${minutos}`;
}

/** "2026-11-26" → "26 de novembro de 2026". */
export function dataLonga(iso) {
  const { ano, mes, dia } = parseData(iso);
  return `${dia} de ${MESES[mes - 1]} de ${ano}`;
}

/** "2026-11-26" → "26/11/2026". */
export function dataCurta(iso) {
  const { ano, mes, dia } = parseData(iso);
  return `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}`;
}

const FORMATADOR_BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** 1074570286.69 → "R$ 1.074.570.286,69" */
export function moeda(valor) {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) {
    throw new TypeError(`Valor monetário inválido: ${valor}`);
  }
  return FORMATADOR_BRL.format(valor).replace(/ /g, ' ');
}

/** "12345678909" → "123.456.789-09" (se tiver 11 dígitos; senão devolve como veio). */
export function formatarCPF(valor) {
  const d = String(valor ?? '').replace(/\D/g, '');
  if (d.length !== 11) return String(valor ?? '');
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/**
 * Máscara LGPD para exibição pública.
 * CPF (11 dígitos) → "***.456.789-**" (padrão adotado pelo Governo Federal).
 * Matrícula/outros → mantém apenas os 2 últimos caracteres.
 */
export function mascararDocumento(valor) {
  const bruto = String(valor ?? '').trim();
  if (!bruto) return '';
  const digitos = bruto.replace(/\D/g, '');
  if (digitos.length === 11 && /^[\d.\-\s]+$/.test(bruto)) {
    return `***.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-**`;
  }
  const compacto = bruto.replace(/\s/g, '');
  if (compacto.length <= 2) return '*'.repeat(compacto.length);
  return '*'.repeat(compacto.length - 2) + compacto.slice(-2);
}

/** ["a","b","c"] → "a, b e c" */
export function listaPorExtenso(itens) {
  const lista = (itens ?? []).map((i) => String(i).trim()).filter(Boolean);
  if (lista.length <= 1) return lista.join('');
  return `${lista.slice(0, -1).join(', ')} e ${lista[lista.length - 1]}`;
}

/** Primeira letra maiúscula. */
export function capitalizar(texto) {
  const t = String(texto ?? '');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Garante pontuação final em uma frase. */
export function finalizarFrase(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return '';
  return /[.!?…]$/.test(t) ? t : `${t}.`;
}

export const _internos = { MESES };
