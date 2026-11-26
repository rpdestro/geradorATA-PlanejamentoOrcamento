import { describe, it, expect, vi } from 'vitest';
import {
  TranscricaoService, validarArquivo, decodificarArquivo, TAMANHO_MAXIMO_ARQUIVO,
} from '../js/services/transcricao/TranscricaoService.js';
import { configuracaoPerfil } from '../js/services/transcricao/PerfisWhisper.js';
import { TAXA_WHISPER } from '../js/services/transcricao/AudioSegmenter.js';

/** Áudio com tom contínuo (nunca silencioso). */
function audio(duracaoS) {
  const a = new Float32Array(Math.round(duracaoS * TAXA_WHISPER));
  for (let i = 0; i < a.length; i++) a[i] = 0.3 * Math.sin(i / 10);
  return a;
}

/** Resposta que cobre a janela inteira (o modelo transcreveu tudo). */
const respostaPadrao = (msg) => (msg.tipo === 'carregar'
  ? { tipo: 'pronto', dispositivo: 'wasm', modelo: 'onnx-community/whisper-base' }
  : { tipo: 'resultado', text: 'Bom dia.', chunks: [{ timestamp: [1, msg.amostras.length / TAXA_WHISPER], text: ' Bom dia.' }] });

/** Na primeira janela o modelo "para" em 10 s; nas demais transcreve tudo. */
function respostaQueParaCedo() {
  let chamadas = 0;
  return (msg) => {
    if (msg.tipo !== 'transcrever') return respostaPadrao(msg);
    chamadas += 1;
    if (chamadas === 1) return { tipo: 'resultado', text: 'Início.', chunks: [{ timestamp: [0, 10], text: ' Início.' }] };
    return { tipo: 'resultado', text: 'Resto.', chunks: [{ timestamp: [0, msg.amostras.length / TAXA_WHISPER], text: ' Resto.' }] };
  };
}

/** Mock de Web Worker: registra mensagens e responde de forma assíncrona. */
function criarWorkerFalso(responder = respostaPadrao) {
  const w = {
    mensagens: [],
    terminate: vi.fn(),
    onmessage: null,
    onerror: null,
    postMessage(msg) {
      w.mensagens.push(msg);
      setTimeout(() => {
        const r = responder(msg, w);
        if (r) w.onmessage?.({ data: { id: msg.id, ...r } });
      }, 0);
    },
  };
  return w;
}

function servicoCom(worker) {
  let t = 0;
  return new TranscricaoService({ criarWorker: () => worker, agora: () => (t += 1000) });
}

describe('TranscricaoService — caminho feliz', () => {
  it('carrega o modelo uma vez e transcreve todas as janelas com tempo absoluto', async () => {
    // Arrange: 65 s de áudio → 3 janelas
    const worker = criarWorkerFalso();
    const servico = servicoCom(worker);
    const recebidos = [];
    const progresso = vi.fn();
    // Act
    const r = await servico.transcrever(audio(65), {
      perfil: 'rapido', aoTrechos: (tr) => recebidos.push(...tr), aoProgresso: progresso,
    });
    // Assert
    const tipos = worker.mensagens.map((m) => m.tipo);
    expect(tipos.filter((x) => x === 'carregar')).toHaveLength(1);
    expect(tipos.filter((x) => x === 'transcrever')).toHaveLength(3);
    expect(recebidos).toHaveLength(3);
    expect(recebidos[0]).toMatchObject({ inicio: 1, texto: 'Bom dia.' });
    expect(recebidos[1].inicio).toBeGreaterThan(24); // segunda janela começa após o 1º corte
    expect(r).toMatchObject({ dispositivo: 'wasm' });
    const ultimo = progresso.mock.calls[progresso.mock.calls.length - 1][0];
    expect(ultimo).toMatchObject({ fase: 'transcrevendo', restanteMs: 0 });
    expect(ultimo.processadoS).toBe(ultimo.totalS);
  });

  it('retoma a partir do ponto interrompido, sem reprocessar janelas', async () => {
    // Arrange
    const worker = criarWorkerFalso();
    const servico = servicoCom(worker);
    // Act
    await servico.transcrever(audio(65), { perfil: 'rapido', inicioS: 60 });
    // Assert: só a última janela (≈ 54–65 s) é enviada
    expect(worker.mensagens.filter((m) => m.tipo === 'transcrever')).toHaveLength(1);
  });

  it('reprocessa a fala que o modelo deixou para trás no fim da janela', async () => {
    // Arrange: fala contínua; o modelo para em 10 s na primeira janela
    const worker = criarWorkerFalso(respostaQueParaCedo());
    const servico = servicoCom(worker);
    const recebidos = [];
    // Act
    await servico.transcrever(audio(65), { perfil: 'rapido', aoTrechos: (tr) => recebidos.push(...tr) });
    // Assert: a segunda janela começa exatamente onde o modelo parou
    expect(recebidos[0]).toMatchObject({ inicio: 0, fim: 10, texto: 'Início.' });
    expect(recebidos[1]).toMatchObject({ inicio: 10, texto: 'Resto.' });
  });

  it('não reprocessa quando o restante da janela é silêncio', async () => {
    // Arrange: 10 s de fala, 20 s de silêncio, 30 s de fala
    const a = new Float32Array(60 * TAXA_WHISPER);
    a.set(audio(10), 0);
    a.set(audio(30), 30 * TAXA_WHISPER);
    const worker = criarWorkerFalso(respostaQueParaCedo());
    const servico = servicoCom(worker);
    const recebidos = [];
    // Act
    await servico.transcrever(a, { perfil: 'rapido', aoTrechos: (tr) => recebidos.push(...tr) });
    // Assert
    expect(recebidos[1].inicio).toBeGreaterThan(24);
  });

  it('escolhe a placa de vídeo quando disponível e cai para a CPU quando não', () => {
    expect(configuracaoPerfil('equilibrado', true)).toMatchObject({ dispositivo: 'webgpu', modelo: 'onnx-community/whisper-small' });
    expect(configuracaoPerfil('equilibrado', false)).toMatchObject({ dispositivo: 'wasm', dtype: { encoder_model: 'q8' } });
  });
});

describe('TranscricaoService — casos de exceção', () => {
  it('pula janelas de silêncio sem chamar o modelo', async () => {
    // Arrange: 40 s de silêncio
    const worker = criarWorkerFalso();
    const servico = servicoCom(worker);
    const aoTrechos = vi.fn();
    // Act
    await servico.transcrever(new Float32Array(40 * TAXA_WHISPER), { perfil: 'rapido', aoTrechos });
    // Assert
    expect(worker.mensagens.filter((m) => m.tipo === 'transcrever')).toHaveLength(0);
    expect(aoTrechos).toHaveBeenCalledTimes(0);
  });

  it('propaga o erro do worker e libera o serviço para nova tentativa', async () => {
    // Arrange
    const worker = criarWorkerFalso((msg) => (msg.tipo === 'carregar' ? respostaPadrao(msg) : { tipo: 'erro', mensagem: 'Memória insuficiente' }));
    const servico = servicoCom(worker);
    // Act / Assert
    await expect(servico.transcrever(audio(5), { perfil: 'rapido' })).rejects.toThrow('Memória insuficiente');
    expect(servico.ativo).toBe(false);
  });

  it('interrompe na hora ao cancelar e encerra o worker', async () => {
    // Arrange: o worker nunca responde à transcrição; o cancelamento chega durante a espera
    let servico;
    const worker = criarWorkerFalso((msg) => {
      if (msg.tipo === 'carregar') return respostaPadrao(msg);
      setTimeout(() => servico.cancelar(), 0);
      return null;
    });
    servico = servicoCom(worker);
    // Act / Assert
    await expect(servico.transcrever(audio(5), { perfil: 'rapido' })).rejects.toThrow('cancelada');
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it('recusa transcrição simultânea e áudio vazio', async () => {
    const servico = servicoCom(criarWorkerFalso());
    const primeira = servico.transcrever(audio(1), { perfil: 'rapido' });
    await expect(servico.transcrever(audio(1), { perfil: 'rapido' })).rejects.toThrow('em andamento');
    await primeira;
    await expect(servico.transcrever(new Float32Array(0), { perfil: 'rapido' })).rejects.toThrow('não contém áudio');
  });

  it('exige WebGPU para o perfil "preciso" e rejeita perfil desconhecido', () => {
    expect(() => configuracaoPerfil('preciso', false)).toThrow('WebGPU');
    expect(() => configuracaoPerfil('inexistente', true)).toThrow('desconhecido');
  });
});

describe('validarArquivo e decodificarArquivo', () => {
  it('aceita gravação do celular (.m4a) e recusa formatos, vazios e arquivos grandes', () => {
    expect(validarArquivo({ name: 'audiencia.m4a', type: '', size: 1000 })).toEqual([]);
    expect(validarArquivo({ name: 'video.mp4', type: 'video/mp4', size: 1000 })).toEqual([]);
    expect(validarArquivo(null)).toHaveLength(1);
    expect(validarArquivo({ name: 'ata.pdf', type: 'application/pdf', size: 10 })[0]).toContain('Formato');
    expect(validarArquivo({ name: 'a.mp3', type: 'audio/mpeg', size: 0 })[0]).toContain('vazio');
    expect(validarArquivo({ name: 'a.mp3', type: 'audio/mpeg', size: TAMANHO_MAXIMO_ARQUIVO + 1 })[0]).toContain('1 GB');
  });

  it('decodifica para 16 kHz e mistura os canais (mock do OfflineAudioContext)', async () => {
    // Arrange
    const criados = [];
    class ContextoFalso {
      constructor(canais, tamanho, taxa) { criados.push(taxa); }
      async decodeAudioData() {
        const dados = [new Float32Array([1, 1]), new Float32Array([0, -1])];
        return { numberOfChannels: 2, getChannelData: (c) => dados[c] };
      }
    }
    const arquivo = { arrayBuffer: async () => new ArrayBuffer(8) };
    // Act
    const mono = await decodificarArquivo(arquivo, { OfflineAudioContext: ContextoFalso });
    // Assert
    expect(criados).toEqual([16000]);
    expect(Array.from(mono)).toEqual([0.5, 0]);
  });

  it('traduz falhas de decodificação e ausência de suporte em mensagens claras', async () => {
    class ContextoComFalha { async decodeAudioData() { throw new DOMException('Unable to decode', 'EncodingError'); } }
    const arquivo = { arrayBuffer: async () => new ArrayBuffer(8) };
    await expect(decodificarArquivo(arquivo, { OfflineAudioContext: ContextoComFalha })).rejects.toThrow('Não foi possível ler o áudio');
    await expect(decodificarArquivo(arquivo, { OfflineAudioContext: null })).rejects.toThrow('não consegue decodificar');
  });
});
