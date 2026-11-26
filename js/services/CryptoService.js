/**
 * CryptoService.js
 * Hash SHA-256 (Web Crypto API) do conteúdo da ata para atestar autenticidade.
 * O hash é calculado sobre uma serialização canônica (chaves ordenadas) que
 * exclui metadados de controle, de modo que qualquer alteração no conteúdo
 * — e somente no conteúdo — muda o código.
 */

export const CAMPOS_EXCLUIDOS_DO_HASH = Object.freeze(['hashSha256', 'status', 'finalizadaEm', 'atualizadaEm']);

/** JSON canônico: chaves ordenadas, sem campos de controle na raiz. */
export function serializarCanonico(valor, raiz = true) {
  if (valor === null || typeof valor !== 'object') return JSON.stringify(valor ?? null);
  if (Array.isArray(valor)) return `[${valor.map((v) => serializarCanonico(v, false)).join(',')}]`;
  const chaves = Object.keys(valor)
    .filter((k) => valor[k] !== undefined)
    .filter((k) => !(raiz && CAMPOS_EXCLUIDOS_DO_HASH.includes(k)))
    .sort();
  return `{${chaves.map((k) => `${JSON.stringify(k)}:${serializarCanonico(valor[k], false)}`).join(',')}}`;
}

export class CryptoService {
  /** @param {SubtleCrypto} [subtle] injetável para testes */
  constructor(subtle = globalThis.crypto?.subtle) {
    this.subtle = subtle;
  }

  get disponivel() {
    return !!this.subtle && typeof this.subtle.digest === 'function';
  }

  async sha256Hex(texto) {
    if (!this.disponivel) {
      throw new Error('Web Crypto API indisponível. Abra o sistema por HTTPS ou localhost.');
    }
    const bytes = new TextEncoder().encode(texto);
    const digest = await this.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  /** Hash do conteúdo da ata. */
  async gerarHash(ata) {
    return this.sha256Hex(serializarCanonico(ata));
  }

  /**
   * Confere se o hash registrado na ata corresponde ao conteúdo atual.
   * @returns {Promise<{autentica: boolean, hashRegistrado: string|null, hashCalculado: string}>}
   */
  async verificar(ata) {
    const hashCalculado = await this.gerarHash(ata);
    const hashRegistrado = ata?.hashSha256 ?? null;
    return { autentica: !!hashRegistrado && hashRegistrado === hashCalculado, hashRegistrado, hashCalculado };
  }
}

/** Formata o hash em blocos de 8 para leitura humana. */
export function formatarHash(hash) {
  return String(hash ?? '').match(/.{1,8}/g)?.join(' ') ?? '';
}
