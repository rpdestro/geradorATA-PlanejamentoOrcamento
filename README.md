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
js/ui/                      Abas do formulário, diálogos e utilitários de DOM
js/utils/                   Formatters (extenso, moeda, LGPD), RichText (sanitização), Ids (UUID)
tests/                      Suítes Vitest + executor no navegador (tests/browser)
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
