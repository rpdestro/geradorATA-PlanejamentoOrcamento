/**
 * SchemaValidator.js
 * Validador leve de JSON Schema (subconjunto do draft-07), sem dependências.
 * Palavras-chave suportadas: type (inclusive lista e "integer"/"null"), enum,
 * const, required, properties, items, minLength, maxLength, minimum, maximum,
 * pattern e format (uuid, date, time, date-time, date-ou-vazio).
 */
import { parseData, parseHora } from '../utils/Formatters.js';
import { REGEX_UUID } from '../utils/Ids.js';

function tipoDe(valor) {
  if (valor === null) return 'null';
  if (Array.isArray(valor)) return 'array';
  if (typeof valor === 'number') return Number.isInteger(valor) ? 'integer' : 'number';
  return typeof valor;
}

function tipoCompativel(valor, tipoEsperado) {
  const t = tipoDe(valor);
  if (tipoEsperado === 'number') return t === 'number' || t === 'integer';
  return t === tipoEsperado;
}

const FORMATOS = {
  uuid: (v) => REGEX_UUID.test(v),
  date: (v) => { try { parseData(v); return true; } catch { return false; } },
  'date-ou-vazio': (v) => v === '' || FORMATOS.date(v),
  time: (v) => { try { parseHora(v); return true; } catch { return false; } },
  'date-time': (v) => !Number.isNaN(Date.parse(v)),
};

const NOMES_TIPO = {
  string: 'texto', number: 'número', integer: 'número inteiro', boolean: 'verdadeiro/falso',
  object: 'objeto', array: 'lista', null: 'nulo',
};

/**
 * @param {*} valor
 * @param {object} schema
 * @param {string} [caminho]
 * @returns {{valido: boolean, erros: {caminho: string, mensagem: string}[]}}
 */
export function validarSchema(valor, schema, caminho = '$') {
  const erros = [];
  validarNo(valor, schema, caminho, erros);
  return { valido: erros.length === 0, erros };
}

function validarNo(valor, schema, caminho, erros) {
  if (!schema) return;
  const erro = (mensagem) => erros.push({ caminho, mensagem });

  if (schema.type) {
    const tipos = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!tipos.some((t) => tipoCompativel(valor, t))) {
      erro(`deveria ser ${tipos.map((t) => NOMES_TIPO[t] ?? t).join(' ou ')}, recebido ${NOMES_TIPO[tipoDe(valor)] ?? tipoDe(valor)}`);
      return;
    }
  }
  if (schema.const !== undefined && valor !== schema.const) {
    erro(`deveria ser igual a ${JSON.stringify(schema.const)}`);
  }
  if (schema.enum && !schema.enum.includes(valor)) {
    erro(`valor "${valor}" não permitido (opções: ${schema.enum.join(', ')})`);
  }

  if (typeof valor === 'string') {
    if (schema.minLength !== undefined && valor.trim().length < schema.minLength) {
      erro(schema.minLength === 1 ? 'é obrigatório' : `deve ter ao menos ${schema.minLength} caracteres`);
    }
    if (schema.maxLength !== undefined && valor.length > schema.maxLength) {
      erro(`excede o limite de ${schema.maxLength} caracteres`);
    }
    if (schema.pattern && !new RegExp(schema.pattern).test(valor)) {
      erro('formato inválido');
    }
    if (schema.format && FORMATOS[schema.format] && !FORMATOS[schema.format](valor)) {
      erro(`não é um(a) ${schema.format} válido(a)`);
    }
  }

  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) erro('número inválido');
    if (schema.minimum !== undefined && valor < schema.minimum) erro(`deve ser maior ou igual a ${schema.minimum}`);
    if (schema.maximum !== undefined && valor > schema.maximum) erro(`deve ser menor ou igual a ${schema.maximum}`);
  }

  if (tipoDe(valor) === 'object') {
    for (const campo of schema.required ?? []) {
      if (valor[campo] === undefined) erros.push({ caminho: `${caminho}.${campo}`, mensagem: 'campo obrigatório ausente' });
    }
    for (const [campo, sub] of Object.entries(schema.properties ?? {})) {
      if (valor[campo] !== undefined) validarNo(valor[campo], sub, `${caminho}.${campo}`, erros);
    }
  }

  if (Array.isArray(valor) && schema.items) {
    valor.forEach((item, i) => validarNo(item, schema.items, `${caminho}[${i}]`, erros));
  }
}
