/**
 * SpeechService.js
 * Ditado por voz com a Web Speech API (Chrome/Edge, inclusive Android).
 * ATENÇÃO (LGPD): nesses navegadores o áudio é processado pelos servidores do
 * fornecedor (Google/Microsoft) e exige conexão com a internet. A interface
 * exibe esse aviso antes do primeiro uso.
 */

export class SpeechService {
  /**
   * @param {{window?: Window, idioma?: string}} [opcoes]
   */
  constructor({ window: w = globalThis.window, idioma = 'pt-BR' } = {}) {
    this.Reconhecimento = w?.SpeechRecognition ?? w?.webkitSpeechRecognition ?? null;
    this.idioma = idioma;
    this.ativo = false;
    this.rec = null;
    this.aoTextoFinal = null;
    this.aoTextoParcial = null;
    this.aoEstado = null;
    this.aoErro = null;
  }

  get suportado() {
    return !!this.Reconhecimento;
  }

  /**
   * Inicia o ditado.
   * @param {{aoTextoFinal: (t:string)=>void, aoTextoParcial?: (t:string)=>void, aoEstado?: (ativo:boolean)=>void, aoErro?: (msg:string)=>void}} callbacks
   */
  iniciar({ aoTextoFinal, aoTextoParcial = () => {}, aoEstado = () => {}, aoErro = () => {} }) {
    if (!this.suportado) {
      aoErro('Ditado por voz não suportado neste navegador. Use Google Chrome ou Microsoft Edge.');
      return false;
    }
    this.parar();
    this.aoTextoFinal = aoTextoFinal;
    this.aoTextoParcial = aoTextoParcial;
    this.aoEstado = aoEstado;
    this.aoErro = aoErro;

    const rec = new this.Reconhecimento();
    rec.lang = this.idioma;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onresult = (ev) => {
      let parcial = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const texto = res[0].transcript;
        if (res.isFinal) this.aoTextoFinal?.(SpeechService.pontuar(texto));
        else parcial += texto;
      }
      this.aoTextoParcial?.(parcial);
    };
    rec.onerror = (ev) => {
      const mensagens = {
        'not-allowed': 'Permissão de microfone negada.',
        'service-not-allowed': 'Serviço de reconhecimento de voz bloqueado.',
        network: 'Sem conexão com o serviço de reconhecimento de voz.',
        'audio-capture': 'Nenhum microfone encontrado.',
      };
      if (ev.error === 'no-speech' || ev.error === 'aborted') return;
      this.aoErro?.(mensagens[ev.error] ?? `Erro no ditado: ${ev.error}`);
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed' || ev.error === 'audio-capture') this.parar();
    };
    // O Chrome encerra a sessão após silêncio; reinicia enquanto o usuário não parar.
    rec.onend = () => {
      if (this.ativo && this.rec === rec) {
        try { rec.start(); } catch { this.parar(); }
      }
    };

    this.rec = rec;
    this.ativo = true;
    try {
      rec.start();
    } catch (e) {
      this.ativo = false;
      this.rec = null;
      aoErro(`Não foi possível iniciar o ditado: ${e.message}`);
      return false;
    }
    aoEstado(true);
    return true;
  }

  parar() {
    const estavaAtivo = this.ativo;
    this.ativo = false;
    if (this.rec) {
      try { this.rec.stop(); } catch { /* já parado */ }
      this.rec = null;
    }
    if (estavaAtivo) this.aoEstado?.(false);
    this.aoTextoParcial?.('');
  }

  /** Ajusta capitalização/pontuação mínima do trecho ditado. */
  static pontuar(texto) {
    const t = String(texto ?? '').trim().replace(/\s+/g, ' ');
    if (!t) return '';
    return t.charAt(0).toLocaleUpperCase('pt-BR') + t.slice(1);
  }
}
