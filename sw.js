/**
 * sw.js — Service Worker: guarda os arquivos do sistema para uso offline.
 * Ao publicar uma nova versão, incremente VERSAO para forçar a atualização.
 */
const VERSAO = 'atas-fazenda-v2';

const ARQUIVOS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/main.css',
  'css/documento.css',
  'css/print-oficial.css',
  'assets/brasao-botucatu.png',
  'js/app.js',
  'js/models/AtaModel.js',
  'js/models/AtaSchema.js',
  'js/models/SchemaValidator.js',
  'js/state/AtaStore.js',
  'js/storage/DbService.js',
  'js/storage/ConfigService.js',
  'js/services/TemplateEngine.js',
  'js/services/CryptoService.js',
  'js/services/SpeechService.js',
  'js/services/export/ExportService.js',
  'js/services/export/HtmlRenderer.js',
  'js/services/export/DocxBuilder.js',
  'js/services/export/ZipWriter.js',
  'js/ui/dom.js',
  'js/ui/Dialogos.js',
  'js/ui/abas/CabecalhoAba.js',
  'js/ui/abas/PresencaAba.js',
  'js/ui/abas/PautaAba.js',
  'js/ui/abas/EncaminhamentosAba.js',
  'js/ui/abas/TranscricaoAba.js',
  'js/services/transcricao/AudioSegmenter.js',
  'js/services/transcricao/TranscricaoTexto.js',
  'js/services/transcricao/TranscricaoService.js',
  'js/services/transcricao/PerfisWhisper.js',
  'js/workers/whisper.worker.js',
  'js/utils/Formatters.js',
  'js/utils/RichText.js',
  'js/utils/Ids.js',
];

self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil(
    caches.keys()
      .then((chaves) => Promise.all(chaves.filter((k) => k !== VERSAO).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Rede primeiro (para receber atualizações), cache como reserva offline.
self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  ev.respondWith(
    fetch(req)
      .then((resp) => {
        if (resp.ok) {
          const copia = resp.clone();
          caches.open(VERSAO).then((c) => c.put(req, copia));
        }
        return resp;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r ?? caches.match('index.html'))),
  );
});
