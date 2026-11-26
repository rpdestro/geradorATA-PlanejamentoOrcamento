# Atas da Fazenda — Prefeitura Municipal de Botucatu

Aplicação web **client-side** (HTML, CSS e JavaScript puro, ES Modules nativos, sem build) para elaborar as atas de **audiências públicas do orçamento** (LDO, LOA, PPA, Metas Fiscais) e de **reuniões internas** da Secretaria Municipal da Fazenda, gerando documentos oficiais em **PDF, DOCX e HTML** para publicação.

Funciona em computadores, tablets e smartphones, inclusive **offline** (PWA). Os dados ficam apenas no navegador do usuário (IndexedDB).

## Funcionalidades

- **Formulário em abas + documento A4 em tempo real** (tela dividida; no celular, alterna "Editar | Documento").
- **Redação automática em linguagem oficial**, no padrão das atas da Secretaria:
  - data e hora por extenso ("Aos vinte e três dias do mês de setembro do ano de dois mil e vinte e seis, às dezoito horas e nove minutos…");
  - equipe da mesa, órgãos presentes, condução dos trabalhos;
  - relato de cada item de pauta (negrito/itálico/sublinhado) e valores citados em R$;
  - **manifestações do público** ("O sr. Fulano questionou…", "Em resposta, a Secretária Adjunta, Sra. …", "A demanda será encaminhada à Secretaria …");
  - encaminhamentos com responsável e prazo, encerramento e lavratura ("Eu, …, lavrei a presente ata, que assino juntamente com …").
- **Texto corrido em parágrafo único** (padrão de ata), configurável.
- **Ditado por voz** (Web Speech API) nos relatos, manifestações e respostas.
- **Transcrição de gravações** (aba 5): áudio ou vídeo (MP3, M4A do celular, MP4, WAV, OGG, WEBM) transcrito **no próprio computador** com o Whisper. O áudio não sai do navegador. Os trechos, com marcação de tempo, podem ser revisados e enviados ao relato de um item de pauta ou virar uma manifestação.
- **LGPD**: alternância *Versão interna* × *Versão transparência* (CPF/matrícula mascarados: `***.456.789-**`).
- **Finalização com autenticidade**: a ata finalizada é bloqueada e recebe hash **SHA-256** impresso no rodapé; retificações geram uma *nova versão*.
- **Exportações**: PDF (impressão A4, margens ABNT, cabeçalho com brasão repetido, "Página X de Y"), **.docx** real (gerador próprio, sem bibliotecas), **.html** autocontido e **backup .json** (iniciar em um computador e concluir em outro).
- **Cadastro de participantes frequentes** e configurações do cabeçalho oficial.

## Como executar

ES Modules não funcionam abrindo o `index.html` por duplo clique (`file://`). Use um servidor estático:

```bash
# Debian / Linux (qualquer uma das opções)
python3 -m http.server 8080
npm run serve
```

```powershell
# Windows, sem instalar nada
powershell -ExecutionPolicy Bypass -File tools\servidor-local.ps1
```

Acesse `http://localhost:8080/`.

> O ditado por voz funciona apenas no **Google Chrome** e no **Microsoft Edge** (computador e Android). O áudio é processado nos servidores do fornecedor do navegador e exige internet. O sistema exibe esse aviso antes do primeiro uso.

## Transcrição de gravações (Whisper)

Use a aba **5. Transcrição**: escolha o arquivo e a qualidade, e clique em **Transcrever**.

| Qualidade | Modelo | Download (uma única vez) | Observação |
|---|---|---|---|
| Rápido | Whisper base | ~77 MB (CPU) / ~206 MB (placa de vídeo) | Erra mais nomes próprios |
| Equilibrado | Whisper small | ~249 MB (CPU) / ~586 MB (placa de vídeo) | Recomendado se o computador aguentar |
| Preciso | Whisper large-v3-turbo | ~759 MB | Exige placa de vídeo com WebGPU |

- **Primeira vez:** exige internet para baixar a biblioteca (`cdn.jsdelivr.net`) e o modelo (`huggingface.co`). Depois, tudo fica no cache do navegador. Se a rede da Prefeitura bloquear esses endereços, a TI precisa liberá-los.
- **Velocidade de referência:** no computador de desenvolvimento, sem placa de vídeo, o modelo rápido transcreveu 29 s de áudio em cerca de 6 s, o que daria uns 25 a 30 min para uma audiência de 2 h. Com WebGPU, é várias vezes mais rápido.
- **Gravação longa:** a transcrição é salva a cada trecho. Se for interrompida, selecione o mesmo arquivo e clique em **Continuar transcrição**. Durante o processo, a tela é mantida ligada (Wake Lock).
- **Limites:** arquivos de até 1 GB. Em celulares, prefira gravações de até cerca de 1 h ou somente áudio (M4A/MP3), porque o áudio decodificado fica todo na memória.
- O Whisper **não identifica quem está falando**. Ao criar uma manifestação a partir de um trecho, complete o nome na aba *Pauta & Relatos*.
- A transcrição fica guardada só neste navegador (IndexedDB, store `transcricoes`). Ela **não** entra no backup `.json` nem no hash da ata, mas pode ser baixada em `.txt` ou descartada a qualquer momento.

Bibliotecas e modelos de código aberto usados: [Transformers.js](https://github.com/huggingface/transformers.js) 3.8.1 (Apache 2.0) e Whisper (OpenAI, MIT), em versões ONNX do projeto `onnx-community`.

## Testes automatizados

Os testes usam o **Vitest**, com `jsdom` e `fake-indexeddb`, no padrão *Arrange-Act-Assert*. Cada módulo tem casos de caminho feliz e de exceção: entradas inválidas, valores extremos, timeout do IndexedDB, XSS e injeção de XML.

```bash
# Debian 13: sudo apt install nodejs npm   (Node >= 20)
npm install
npm test               # executa todas as suítes
npm run test:coverage  # relatório de cobertura em coverage/
```

**Sem Node.js:** com o servidor local ativo, abra `http://localhost:8080/tests/browser/runner.html`. Ele executa os mesmos arquivos `tests/*.test.js` no navegador, usando um shim mínimo da API do Vitest.

## Publicação no GitHub Pages

1. Envie o repositório ao GitHub.
2. Em *Settings → Pages*, escolha *Deploy from a branch*, na branch `main`, pasta `/ (root)`.
3. A cada nova versão publicada, incremente `VERSAO` em `sw.js` para que os usuários recebam a atualização.

## Estrutura

```
index.html                  Interface (split-screen) + CSP
manifest.webmanifest, sw.js PWA / funcionamento offline
css/main.css                Interface e responsividade
css/documento.css           Aparência do documento oficial (preview, impressão, .html)
css/print-oficial.css       @media print — A4, margens ABNT
js/app.js                   Inicializador e controlador de eventos
js/models/                  AtaSchema (JSON Schema), SchemaValidator, AtaModel (fábricas e regras)
js/state/AtaStore.js        Estado observável da ata em edição
js/storage/                 DbService (IndexedDB), ConfigService (localStorage)
js/services/                TemplateEngine (texto oficial), CryptoService (SHA-256), SpeechService (ditado)
js/services/export/         HtmlRenderer, DocxBuilder + ZipWriter, ExportService
js/services/transcricao/    AudioSegmenter (janelas de 30 s nas pausas), TranscricaoService, TranscricaoTexto, PerfisWhisper
js/workers/whisper.worker.js Whisper (Transformers.js) fora da thread da interface
js/ui/                      Abas do formulário, diálogos e utilitários de DOM
js/utils/                   Formatters (extenso, moeda, LGPD), RichText (sanitização), Ids (UUID)
tests/                      Suítes Vitest + executor no navegador (tests/browser)
tests/amostras/             Áudio sintético em português para testar a transcrição manualmente
assets/brasao-botucatu.png  Brasão do município
```

### Fluxo dos dados

`AtaDocumento (JSON)` → `TemplateEngine` → **Documento Oficial (IR)** → `HtmlRenderer` (preview, PDF, .html) / `DocxBuilder` (.docx).

Todos os formatos são gerados a partir do mesmo IR, portanto o texto é idêntico em todos eles. O conteúdo é sempre inserido como texto (`textContent` ou XML escapado), nunca como HTML.

## Modelo de dados (resumo)

| Entidade | Campos principais |
|---|---|
| **AtaDocumento** | id, versaoSchema, status (RASCUNHO/FINALIZADA), hashSha256, cabecalho {tipo, exercicio, quadrimestre, ordinal, data, horaInicio, horaEncerramento, local, finalidade, baseLegal, orgaoOrganizador, secretariasPresentes[]}, opcoes, encerramento |
| **Participante** | id, nomeCompleto, genero, cpfOuMatricula, cargoOuRepresentacao, orgaoEntidade, papelNaMesa (PRESIDENTE, SECRETARIO_ATA, EXPOSITOR, OUVINTE), assina |
| **ItemPauta** | id, ordem, tituloTopico, relato (HTML sanitizado), dadosFinanceirosAnexos [{descricao, valor}], manifestacoes [] |
| **Manifestacao** | id, nome, genero, representacao, tipo (QUESTIONAMENTO, SUGESTAO, DEMANDA, COMENTARIO), texto, respondenteId, resposta, secretariaDestino |
| **DeliberacaoEncaminhamento** | id, descricao, responsavel, prazo, resultadoVotacao |

O esquema completo está em `js/models/AtaSchema.js`.
