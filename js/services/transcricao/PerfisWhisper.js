/**
 * PerfisWhisper.js — modelos de reconhecimento disponíveis.
 *
 * Os arquivos ONNX vêm do Hugging Face (projeto onnx-community, licença MIT
 * do Whisper/OpenAI) e são baixados uma única vez; depois ficam guardados no
 * cache do navegador. A biblioteca Transformers.js (Apache 2.0) é carregada
 * da CDN jsDelivr na versão fixa abaixo.
 */
export const URL_TRANSFORMERS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';

/**
 * dtype por dispositivo: na CPU (WebAssembly) usa pesos de 8 bits; na placa
 * de vídeo (WebGPU) usa o codificador em fp32 e o decodificador em 4 bits.
 * Tamanhos aproximados de download.
 */
export const PERFIS_WHISPER = Object.freeze({
  rapido: {
    rotulo: 'Rápido (Whisper base)',
    modelo: 'onnx-community/whisper-base',
    wasm: { dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' }, mb: 77 },
    webgpu: { dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' }, mb: 206 },
  },
  equilibrado: {
    rotulo: 'Equilibrado (Whisper small)',
    modelo: 'onnx-community/whisper-small',
    wasm: { dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' }, mb: 249 },
    webgpu: { dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' }, mb: 586 },
  },
  preciso: {
    rotulo: 'Preciso (Whisper large-v3-turbo) — requer placa de vídeo',
    modelo: 'onnx-community/whisper-large-v3-turbo',
    wasm: null,
    webgpu: { dtype: { encoder_model: 'q4', decoder_model_merged: 'q4' }, mb: 759 },
  },
});

/** Escolhe a configuração do perfil para o dispositivo; cai para a CPU se não houver WebGPU. */
export function configuracaoPerfil(nomePerfil, temWebGpu) {
  const perfil = PERFIS_WHISPER[nomePerfil];
  if (!perfil) throw new Error(`Perfil de transcrição desconhecido: ${nomePerfil}`);
  if (temWebGpu && perfil.webgpu) return { modelo: perfil.modelo, dispositivo: 'webgpu', ...perfil.webgpu };
  if (perfil.wasm) return { modelo: perfil.modelo, dispositivo: 'wasm', ...perfil.wasm };
  throw new Error('Este perfil exige um navegador com WebGPU (placa de vídeo). Escolha "Rápido" ou "Equilibrado".');
}
