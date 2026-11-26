/**
 * DbService.js
 * Abstração do IndexedDB para o histórico de atas e o cadastro de
 * participantes frequentes. Funciona offline e mantém os dados apenas no
 * navegador do servidor público.
 *
 * Stores:
 *  - "atas"    (keyPath: id, índice: atualizadaEm)
 *  - "pessoas" (keyPath: id) — cadastro reutilizável de participantes
 *  - "transcricoes" (keyPath: ataId) — transcrição automática de gravações (v2)
 */
import { normalizarImportacao, STATUS_ATA } from '../models/AtaModel.js';

export const NOME_BANCO = 'ata-fazenda-botucatu';
export const VERSAO_BANCO = 2;
export const STORE_ATAS = 'atas';
export const STORE_PESSOAS = 'pessoas';
export const STORE_TRANSCRICOES = 'transcricoes';

export class ErroAtaFinalizada extends Error {
  constructor() {
    super('Esta ata já foi finalizada e não pode ser alterada. Crie uma nova versão para retificá-la.');
    this.name = 'ErroAtaFinalizada';
  }
}

function promessaRequisicao(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function promessaTransacao(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transação abortada.'));
  });
}

export class DbService {
  /**
   * @param {{indexedDB?: IDBFactory, nomeBanco?: string, timeoutMs?: number}} [opcoes]
   */
  constructor({ indexedDB = globalThis.indexedDB, nomeBanco = NOME_BANCO, timeoutMs = 5000 } = {}) {
    this.idb = indexedDB;
    this.nomeBanco = nomeBanco;
    this.timeoutMs = timeoutMs;
    this._db = null;
  }

  /** Abre (e cria/migra) o banco. Rejeita se não responder dentro de timeoutMs. */
  abrir() {
    if (this._db) return Promise.resolve(this._db);
    if (!this.idb) return Promise.reject(new Error('IndexedDB não está disponível neste navegador.'));

    return new Promise((resolve, reject) => {
      let concluido = false;
      const timer = setTimeout(() => {
        if (concluido) return;
        concluido = true;
        reject(new Error(`Tempo esgotado ao abrir o banco de dados local (${this.timeoutMs} ms).`));
      }, this.timeoutMs);

      let req;
      try {
        req = this.idb.open(this.nomeBanco, VERSAO_BANCO);
      } catch (e) {
        clearTimeout(timer);
        reject(e);
        return;
      }

      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_ATAS)) {
          const s = db.createObjectStore(STORE_ATAS, { keyPath: 'id' });
          s.createIndex('atualizadaEm', 'atualizadaEm');
        }
        if (!db.objectStoreNames.contains(STORE_PESSOAS)) {
          db.createObjectStore(STORE_PESSOAS, { keyPath: 'id' });
        }
        // v2: transcrições automáticas (material de trabalho, fora do backup e do hash da ata)
        if (!db.objectStoreNames.contains(STORE_TRANSCRICOES)) {
          db.createObjectStore(STORE_TRANSCRICOES, { keyPath: 'ataId' });
        }
      };
      req.onsuccess = () => {
        clearTimeout(timer);
        if (concluido) { req.result.close(); return; }
        concluido = true;
        this._db = req.result;
        this._db.onversionchange = () => { this._db?.close(); this._db = null; };
        resolve(this._db);
      };
      req.onerror = () => {
        clearTimeout(timer);
        if (concluido) return;
        concluido = true;
        reject(req.error ?? new Error('Falha ao abrir o banco de dados local.'));
      };
      req.onblocked = () => {
        // Outra aba com versão antiga aberta; o timeout cuidará da rejeição se persistir.
      };
    });
  }

  fechar() {
    this._db?.close();
    this._db = null;
  }

  async _executar(store, modo, operacao) {
    const db = await this.abrir();
    const tx = db.transaction(store, modo);
    const resultado = operacao(tx.objectStore(store));
    const valor = resultado instanceof Promise ? resultado : promessaRequisicao(resultado);
    const [v] = await Promise.all([valor, promessaTransacao(tx)]);
    return v;
  }

  // ------------------------------------------------------------ atas

  /**
   * Salva (insere/atualiza) uma ata. Bloqueia alterações em atas finalizadas,
   * exceto a própria gravação do ato de finalização.
   */
  async salvarAta(ata, { permitirFinalizacao = false } = {}) {
    if (!ata?.id) throw new TypeError('Ata sem identificador.');
    const existente = await this.obterAta(ata.id);
    if (existente?.status === STATUS_ATA.FINALIZADA && !permitirFinalizacao) {
      throw new ErroAtaFinalizada();
    }
    const registro = structuredClone(ata);
    if (!permitirFinalizacao) registro.atualizadaEm = new Date().toISOString();
    await this._executar(STORE_ATAS, 'readwrite', (s) => s.put(registro));
    return registro;
  }

  async obterAta(id) {
    const r = await this._executar(STORE_ATAS, 'readonly', (s) => s.get(id));
    return r ?? null;
  }

  /** Lista resumida das atas, da mais recente para a mais antiga. */
  async listarAtas() {
    const todas = await this._executar(STORE_ATAS, 'readonly', (s) => s.getAll());
    return todas
      .sort((a, b) => String(b.atualizadaEm).localeCompare(String(a.atualizadaEm)))
      .map((a) => ({
        id: a.id,
        status: a.status,
        tipo: a.cabecalho?.tipo,
        data: a.cabecalho?.data,
        exercicio: a.cabecalho?.exercicio,
        titulo: a.cabecalho?.tituloPersonalizado || '',
        atualizadaEm: a.atualizadaEm,
      }));
  }

  async excluirAta(id) {
    const existente = await this.obterAta(id);
    if (existente?.status === STATUS_ATA.FINALIZADA) throw new ErroAtaFinalizada();
    await this._executar(STORE_ATAS, 'readwrite', (s) => s.delete(id));
    await this.excluirTranscricao(id);
  }

  // ------------------------------------------------------------ transcrições

  async salvarTranscricao(transcricao) {
    if (!transcricao?.ataId) throw new TypeError('Transcrição sem ata associada.');
    const registro = structuredClone({ ...transcricao, atualizadaEm: new Date().toISOString() });
    await this._executar(STORE_TRANSCRICOES, 'readwrite', (s) => s.put(registro));
    return registro;
  }

  async obterTranscricao(ataId) {
    const r = await this._executar(STORE_TRANSCRICOES, 'readonly', (s) => s.get(ataId));
    return r ?? null;
  }

  async excluirTranscricao(ataId) {
    await this._executar(STORE_TRANSCRICOES, 'readwrite', (s) => s.delete(ataId));
  }

  // ------------------------------------------------------------ backup portátil

  /** Serializa a ata para backup (.json). */
  exportarJSON(ata) {
    return JSON.stringify(ata, null, 2);
  }

  /**
   * Lê um backup .json, valida contra o esquema e grava no banco.
   * Se já existir uma ata finalizada com o mesmo id, não sobrescreve.
   */
  async importarJSON(texto) {
    let dados;
    try {
      dados = JSON.parse(texto);
    } catch {
      throw new Error('Arquivo inválido: o conteúdo não é um JSON válido.');
    }
    const ata = normalizarImportacao(dados);
    const existente = await this.obterAta(ata.id);
    if (existente?.status === STATUS_ATA.FINALIZADA) {
      if (existente.hashSha256 === ata.hashSha256) return existente;
      throw new ErroAtaFinalizada();
    }
    const registro = structuredClone(ata);
    await this._executar(STORE_ATAS, 'readwrite', (s) => s.put(registro));
    return registro;
  }

  // ------------------------------------------------------------ cadastro de pessoas

  async salvarPessoa(pessoa) {
    if (!pessoa?.id || !String(pessoa.nomeCompleto ?? '').trim()) {
      throw new TypeError('Pessoa sem identificador ou nome.');
    }
    const registro = structuredClone(pessoa);
    await this._executar(STORE_PESSOAS, 'readwrite', (s) => s.put(registro));
    return registro;
  }

  async listarPessoas() {
    const todas = await this._executar(STORE_PESSOAS, 'readonly', (s) => s.getAll());
    return todas.sort((a, b) => a.nomeCompleto.localeCompare(b.nomeCompleto, 'pt-BR'));
  }

  async excluirPessoa(id) {
    await this._executar(STORE_PESSOAS, 'readwrite', (s) => s.delete(id));
  }
}
