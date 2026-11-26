import { describe, it, expect } from 'vitest';
import { htmlParaRuns, sanitizarHtml, textoPlano, escaparHtml } from '../js/utils/RichText.js';

describe('RichText — caminho feliz', () => {
  it('converte negrito, itálico e sublinhado em runs', () => {
    // Arrange
    const html = 'A Secretária <b>apresentou</b> o <i>orçamento</i> e <u>metas</u>';
    // Act
    const runs = htmlParaRuns(html);
    // Assert
    expect(runs).toEqual([
      { texto: 'A Secretária ', negrito: false, italico: false, sublinhado: false },
      { texto: 'apresentou', negrito: true, italico: false, sublinhado: false },
      { texto: ' o ', negrito: false, italico: false, sublinhado: false },
      { texto: 'orçamento', negrito: false, italico: true, sublinhado: false },
      { texto: ' e ', negrito: false, italico: false, sublinhado: false },
      { texto: 'metas', negrito: false, italico: false, sublinhado: true },
    ]);
  });

  it('converte quebras de bloco do editor em espaço (texto corrido)', () => {
    expect(textoPlano('<div>Linha 1</div><div>Linha 2<br>Linha 3</div>')).toBe('Linha 1 Linha 2 Linha 3');
  });
});

describe('RichText — entradas hostis e de borda', () => {
  it('remove scripts, eventos e atributos (proteção contra XSS)', () => {
    // Arrange
    const html = '<img src=x onerror="alert(1)">Texto<script>alert("x")</script> <a href="javascript:alert(1)">link</a>';
    // Act
    const limpo = sanitizarHtml(html);
    // Assert
    expect(limpo).toBe('Texto link');
    expect(limpo).not.toMatch(/script|onerror|javascript|<img|<a/i);
  });

  it('decodifica entidades e reescapa ao gerar HTML', () => {
    expect(textoPlano('R&amp;D &lt;b&gt; &#233; &nbsp;fim')).toBe('R&D <b> é fim');
    expect(sanitizarHtml('a &lt;script&gt;')).toBe('a &lt;script&gt;');
  });

  it('tolera tags desbalanceadas e entradas nulas', () => {
    expect(htmlParaRuns(null)).toEqual([]);
    expect(htmlParaRuns('')).toEqual([]);
    expect(textoPlano('</b>texto<b>sem fechar')).toBe('textosem fechar');
  });

  it('escapa todos os caracteres especiais de HTML', () => {
    expect(escaparHtml(`<"'&>`)).toBe('&lt;&quot;&#39;&amp;&gt;');
  });
});
