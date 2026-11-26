/**
 * vitest-shim.js — implementação mínima da API do Vitest usada nos testes,
 * para executar as mesmas suítes no navegador (sem Node.js).
 * Uso: tests/browser/runner.html. Em Node, use "npm test" (Vitest real).
 */

const testes = [];
const ganchos = [];
const pilha = [];

export function describe(nome, fn) {
  pilha.push(nome);
  try { fn(); } finally { pilha.pop(); }
}
export const it = (nome, fn) => testes.push({ caminho: [...pilha], nome, fn });
export const test = it;
export const beforeEach = (fn) => ganchos.push({ tipo: 'antes', caminho: [...pilha], fn });
export const afterEach = (fn) => ganchos.push({ tipo: 'depois', caminho: [...pilha], fn });

function prefixo(a, b) { return a.every((x, i) => b[i] === x); }

export async function executar(aoResultado) {
  const resultados = [];
  for (const t of testes.splice(0)) {
    const aplicaveis = ganchos.filter((g) => prefixo(g.caminho, t.caminho));
    const r = { nome: [...t.caminho, t.nome].join(' › '), ok: true, erro: null };
    try {
      for (const g of aplicaveis.filter((x) => x.tipo === 'antes')) await g.fn();
      await t.fn();
    } catch (e) {
      r.ok = false;
      r.erro = e;
    } finally {
      for (const g of aplicaveis.filter((x) => x.tipo === 'depois')) {
        try { await g.fn(); } catch { /* ignora */ }
      }
    }
    resultados.push(r);
    aoResultado?.(r);
  }
  ganchos.length = 0;
  return resultados;
}

// ------------------------------------------------------------ igualdade

function ehAssimetrico(v) { return v && typeof v.asymmetricMatch === 'function'; }

function igual(a, b, subconjunto = false) {
  if (ehAssimetrico(b)) return b.asymmetricMatch(a);
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) {
    return a.length === b.length && a.every((v, i) => v === b[i]);
  }
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((v, i) => igual(v, b[i], subconjunto));
  const ka = Object.keys(a).filter((k) => a[k] !== undefined);
  const kb = Object.keys(b).filter((k) => b[k] !== undefined);
  if (!subconjunto && ka.length !== kb.length) return false;
  return kb.every((k) => igual(a[k], b[k], subconjunto));
}

function fmt(v) {
  try {
    if (typeof v === 'string') return JSON.stringify(v);
    if (v instanceof Error) return `${v.name}: ${v.message}`;
    if (ArrayBuffer.isView(v)) return `${v.constructor.name}(${v.length})`;
    const s = JSON.stringify(v);
    return s && s.length > 300 ? `${s.slice(0, 300)}…` : String(s);
  } catch { return String(v); }
}

function confereErro(erro, esperado) {
  if (esperado === undefined) return true;
  if (typeof esperado === 'string') return String(erro?.message).includes(esperado);
  if (esperado instanceof RegExp) return esperado.test(String(erro?.message));
  if (typeof esperado === 'function') return erro instanceof esperado;
  return false;
}

// ------------------------------------------------------------ expect

function criarMatchers(valor, negado, modo) {
  const afirmar = (condicao, msg) => {
    if (negado ? condicao : !condicao) throw new Error(`${negado ? '[not] ' : ''}${msg}`);
  };
  const m = {
    toBe: (e) => afirmar(Object.is(valor, e), `esperado ${fmt(valor)} toBe ${fmt(e)}`),
    toEqual: (e) => afirmar(igual(valor, e), `esperado ${fmt(valor)} toEqual ${fmt(e)}`),
    toStrictEqual: (e) => afirmar(igual(valor, e), `esperado ${fmt(valor)} toStrictEqual ${fmt(e)}`),
    toMatchObject: (e) => afirmar(igual(valor, e, true), `esperado ${fmt(valor)} toMatchObject ${fmt(e)}`),
    toContain: (e) => afirmar(valor?.includes?.(e), `esperado ${fmt(valor)} toContain ${fmt(e)}`),
    toMatch: (e) => afirmar(typeof valor === 'string' && (e instanceof RegExp ? e.test(valor) : valor.includes(e)), `esperado ${fmt(valor)} toMatch ${e}`),
    toHaveLength: (n) => afirmar(valor?.length === n, `esperado comprimento ${n}, recebido ${valor?.length}`),
    toBeNull: () => afirmar(valor === null, `esperado null, recebido ${fmt(valor)}`),
    toBeUndefined: () => afirmar(valor === undefined, `esperado undefined, recebido ${fmt(valor)}`),
    toBeDefined: () => afirmar(valor !== undefined, 'esperado definido'),
    toBeTruthy: () => afirmar(!!valor, `esperado verdadeiro, recebido ${fmt(valor)}`),
    toBeFalsy: () => afirmar(!valor, `esperado falso, recebido ${fmt(valor)}`),
    toBeGreaterThan: (n) => afirmar(valor > n, `esperado ${valor} > ${n}`),
    toBeLessThan: (n) => afirmar(valor < n, `esperado ${valor} < ${n}`),
    toBeInstanceOf: (C) => afirmar(valor instanceof C, `esperado instância de ${C?.name}, recebido ${fmt(valor)}`),
    toHaveProperty: (k) => afirmar(valor != null && k in Object(valor), `esperado propriedade ${k}`),
    toHaveBeenCalled: () => afirmar(valor?.mock?.calls.length > 0, 'esperado ter sido chamado'),
    toHaveBeenCalledTimes: (n) => afirmar(valor?.mock?.calls.length === n, `esperado ${n} chamadas, recebido ${valor?.mock?.calls.length}`),
    toHaveBeenCalledWith: (...args) => afirmar(valor?.mock?.calls.some((c) => igual(c, args)), `esperado chamada com ${fmt(args)}`),
    toThrow: (esperado) => {
      if (modo === 'rejects') {
        afirmar(confereErro(valor, esperado), `esperado erro ${esperado}, recebido ${fmt(valor)}`);
        return;
      }
      let erro = null;
      let lancou = false;
      try { valor(); } catch (e) { lancou = true; erro = e; }
      afirmar(lancou && confereErro(erro, esperado), `esperado lançar ${esperado ?? 'erro'}, ${lancou ? `lançou ${fmt(erro)}` : 'não lançou'}`);
    },
  };
  return m;
}

export function expect(valor) {
  const base = criarMatchers(valor, false);
  base.not = criarMatchers(valor, true);
  base.resolves = new Proxy({}, {
    get: (_, nome) => async (...args) => criarMatchers(await valor, false)[nome](...args),
  });
  base.rejects = new Proxy({}, {
    get: (_, nome) => async (...args) => {
      let erro;
      try { await valor; } catch (e) { erro = e; }
      if (erro === undefined) throw new Error('esperado que a promessa fosse rejeitada, mas foi resolvida');
      return criarMatchers(erro, false, 'rejects')[nome](...args);
    },
  });
  return base;
}

expect.arrayContaining = (esperados) => ({
  asymmetricMatch: (atual) => Array.isArray(atual) && esperados.every((e) => atual.some((a) => igual(a, e))),
  toJSON: () => `arrayContaining(${fmt(esperados)})`,
});
expect.stringContaining = (s) => ({
  asymmetricMatch: (atual) => typeof atual === 'string' && atual.includes(s),
  toJSON: () => `stringContaining(${s})`,
});
expect.any = (C) => ({
  asymmetricMatch: (atual) => atual != null && (atual.constructor === C || atual instanceof C),
  toJSON: () => `any(${C.name})`,
});

// ------------------------------------------------------------ vi

export const vi = {
  fn(impl = () => undefined) {
    let implementacao = impl;
    const mock = (...args) => { mock.mock.calls.push(args); return implementacao(...args); };
    mock.mock = { calls: [] };
    mock.mockImplementation = (f) => { implementacao = f; return mock; };
    mock.mockReturnValue = (v) => mock.mockImplementation(() => v);
    mock.mockResolvedValue = (v) => mock.mockImplementation(() => Promise.resolve(v));
    mock.mockRejectedValue = (e) => mock.mockImplementation(() => Promise.reject(e));
    return mock;
  },
};
