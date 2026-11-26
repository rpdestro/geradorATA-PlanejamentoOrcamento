/**
 * ZipWriter.js
 * Gera arquivos ZIP (método STORE, sem compressão) em memória — suficiente
 * para empacotar documentos .docx sem bibliotecas externas.
 */

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** CRC-32 (IEEE 802.3). */
export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABELA_CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dataDos(d) {
  const hora = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const data = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { hora, data };
}

export class ZipWriter {
  constructor(agora = new Date()) {
    this.arquivos = [];
    this.data = dataDos(agora);
    this.encoder = new TextEncoder();
  }

  /**
   * @param {string} caminho caminho interno (ex.: "word/document.xml")
   * @param {string|Uint8Array} conteudo
   */
  adicionar(caminho, conteudo) {
    if (!caminho || caminho.startsWith('/')) throw new TypeError(`Caminho inválido no ZIP: ${caminho}`);
    if (this.arquivos.some((a) => a.caminho === caminho)) throw new Error(`Arquivo duplicado no ZIP: ${caminho}`);
    const dados = typeof conteudo === 'string' ? this.encoder.encode(conteudo) : conteudo;
    if (!(dados instanceof Uint8Array)) throw new TypeError(`Conteúdo inválido para ${caminho}`);
    this.arquivos.push({ caminho, nome: this.encoder.encode(caminho), dados, crc: crc32(dados) });
    return this;
  }

  /** @returns {Uint8Array} bytes do arquivo .zip */
  gerar() {
    const partesLocais = [];
    const partesCentrais = [];
    let deslocamento = 0;

    for (const a of this.arquivos) {
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true); // versão necessária
      local.setUint16(6, 0x0800, true); // flag: nomes em UTF-8
      local.setUint16(8, 0, true); // método: STORE
      local.setUint16(10, this.data.hora, true);
      local.setUint16(12, this.data.data, true);
      local.setUint32(14, a.crc, true);
      local.setUint32(18, a.dados.length, true);
      local.setUint32(22, a.dados.length, true);
      local.setUint16(26, a.nome.length, true);
      local.setUint16(28, 0, true);
      partesLocais.push(new Uint8Array(local.buffer), a.nome, a.dados);

      const central = new DataView(new ArrayBuffer(46));
      central.setUint32(0, 0x02014b50, true);
      central.setUint16(4, 20, true);
      central.setUint16(6, 20, true);
      central.setUint16(8, 0x0800, true);
      central.setUint16(10, 0, true);
      central.setUint16(12, this.data.hora, true);
      central.setUint16(14, this.data.data, true);
      central.setUint32(16, a.crc, true);
      central.setUint32(20, a.dados.length, true);
      central.setUint32(24, a.dados.length, true);
      central.setUint16(28, a.nome.length, true);
      central.setUint32(42, deslocamento, true);
      partesCentrais.push(new Uint8Array(central.buffer), a.nome);

      deslocamento += 30 + a.nome.length + a.dados.length;
    }

    const tamanhoCentral = partesCentrais.reduce((s, p) => s + p.length, 0);
    const fim = new DataView(new ArrayBuffer(22));
    fim.setUint32(0, 0x06054b50, true);
    fim.setUint16(8, this.arquivos.length, true);
    fim.setUint16(10, this.arquivos.length, true);
    fim.setUint32(12, tamanhoCentral, true);
    fim.setUint32(16, deslocamento, true);

    const todas = [...partesLocais, ...partesCentrais, new Uint8Array(fim.buffer)];
    const total = todas.reduce((s, p) => s + p.length, 0);
    const saida = new Uint8Array(total);
    let pos = 0;
    for (const p of todas) { saida.set(p, pos); pos += p.length; }
    return saida;
  }
}
