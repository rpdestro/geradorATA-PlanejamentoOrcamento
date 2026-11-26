import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Padrão Node (Web Crypto e IndexedDB simulado); testes de DOM declaram
    // "// @vitest-environment jsdom" no topo do arquivo.
    environment: 'node',
    include: ['tests/**/*.test.js'],
    testTimeout: 10000,
    coverage: {
      provider: 'v8',
      include: ['js/**/*.js'],
      // Camada de interface (DOM/eventos) é verificada manualmente no navegador.
      exclude: ['js/app.js', 'js/ui/**', 'js/services/SpeechService.js'],
      reporter: ['text', 'html'],
    },
  },
});
