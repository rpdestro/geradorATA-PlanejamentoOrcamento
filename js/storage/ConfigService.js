/**
 * ConfigService.js
 * Configurações rápidas em localStorage (cabeçalho oficial, padrões de local e
 * órgão, preferências de formatação). Dados de atas ficam no IndexedDB.
 */

export const CHAVE_CONFIG = 'ata-fazenda-botucatu:config';

export const CONFIG_PADRAO = Object.freeze({
  exibirBrasao: true,
  linhasCabecalho: [
    'PREFEITURA MUNICIPAL DE BOTUCATU',
    'SECRETARIA MUNICIPAL DA FAZENDA',
  ],
  orgaoOrganizador: 'Secretaria Municipal da Fazenda',
  localPadrao: 'no auditório da Pinacoteca Fórum das Artes, localizado na Rua General Telles, 1040',
  paragrafoUnico: true,
  estiloData: 'cardinal',
  fonte: 'Arial',
  tamanhoFonte: 12,
  idiomaDitado: 'pt-BR',
});

export class ConfigService {
  /** @param {Storage} [storage] injetável para testes */
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
  }

  carregar() {
    try {
      const bruto = this.storage?.getItem(CHAVE_CONFIG);
      if (!bruto) return structuredClone(CONFIG_PADRAO);
      const salvo = JSON.parse(bruto);
      return { ...structuredClone(CONFIG_PADRAO), ...salvo };
    } catch {
      return structuredClone(CONFIG_PADRAO);
    }
  }

  salvar(config) {
    const limpo = { ...CONFIG_PADRAO, ...config };
    limpo.tamanhoFonte = Math.min(14, Math.max(10, Number(limpo.tamanhoFonte) || 12));
    limpo.linhasCabecalho = (limpo.linhasCabecalho ?? []).map((l) => String(l)).slice(0, 5);
    this.storage?.setItem(CHAVE_CONFIG, JSON.stringify(limpo));
    return limpo;
  }

  restaurarPadrao() {
    this.storage?.removeItem(CHAVE_CONFIG);
    return structuredClone(CONFIG_PADRAO);
  }
}
