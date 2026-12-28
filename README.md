# Cyberpunk 2077 ModHub

Gerenciador de mods para Cyberpunk 2077, no estilo do Content Manager do Assetto Corsa.
Instala mods a partir de `.zip`, `.7z`, `.rar` ou pasta, liga e desliga sem apagar,
desinstala sem deixar lixo e mostra tudo num grid com capa e categoria do Nexus Mods.

> **Status:** v0.9. Veja o [roteiro](#roteiro) para o que vem a seguir.

## Instalação

Baixe o instalador **`Cyberpunk2077-ModHub-Setup-x.y.z.exe`** na página de
[Releases](https://github.com/GbrlRodrigues/Cyberpunk2077modhub/releases/latest) e rode.
Ele cria atalhos na área de trabalho e no menu Iniciar.

- O Windows pode mostrar "O Windows protegeu o computador" porque o instalador não tem
  assinatura digital paga. Clique em **Mais informações → Executar assim mesmo**.
- **Atualizações são automáticas:** quando sai uma versão nova, o app baixa sozinho e mostra
  um botão "Reiniciar e atualizar" na barra de baixo.
- Seus mods e configurações ficam em `%APPDATA%\cyberpunk2077-modhub` e são mantidos ao
  atualizar ou reinstalar.

Na primeira vez o app abre nas **Configurações**: escolha a pasta do jogo (a que tem
`bin`, `archive` e `r6`). O executável é preenchido sozinho.

> ⚠️ **Antes do primeiro uso, faça backup** das pastas `archive/pc/mod`, `bin`, `r6`,
> `red4ext` e `mods` do jogo. O app move e apaga arquivos lá dentro.

### Rodar pelo código (desenvolvimento)

Requisitos: [Node.js](https://nodejs.org) 20+.

```bash
npm install
npm start          # ou dois cliques em "Iniciar ModHub.bat"
npm run dev        # interface com recarregamento automático
npm test           # testes do núcleo
npm run dist       # gera o instalador .exe em release/ (no Windows)
```

### Publicar uma versão nova

Mude `version` no `package.json` e envie para o `main`. O GitHub Actions percebe a versão
nova, gera o `.exe` e publica a Release; quem já tem o app recebe a atualização.

## Navegação

Os botões **voltar/avançar do mouse** (e Alt+← / Alt+→) navegam entre as páginas como num
navegador. Com a página de um mod aberta, "voltar" fecha ela.

## Aparência

- **8 temas:** Padrão, Night City, Arasaka, Neon Violeta, Space Pink, Synthwave,
  Monocromático e Sci-fi Claro.
- **Fontes:** Orbitron, Rajdhani, Chakra Petch, Space Grotesk e Oxanium, ou **suas próprias
  fontes** (.ttf/.otf/.woff, de sites como o dafont), com escolha separada para títulos e texto.
  As fontes próprias ficam só no seu computador.
- **Idioma:** Português (BR) e English.
- **Logo e fundo da página inicial:** escolha suas imagens em Configurações → Aparência.
  Elas ficam só no seu computador (não vão para o repositório). Um logo de duas cores, como
  o do jogo, é separado em duas camadas e **pintado com as cores do tema**; dá para usar as
  cores originais também. O fundo recebe um filtro de cor do tema, com intensidade ajustável.

## Como funciona

### Instalação
Arraste o arquivo para qualquer lugar da janela (ou use **+ Instalar**). O app extrai,
reconhece a estrutura e copia para a pasta do jogo, anotando cada arquivo que instalou.

Estruturas reconhecidas:
- Pronto para a raiz (`archive/`, `bin/`, `r6/`, `red4ext/`, `mods/`, `engine/`), inclusive
  dentro de uma pasta extra (o erro mais comum de zip)
- Mod de CET solto (pasta com `init.lua`) → `bin/x64/plugins/cyber_engine_tweaks/mods/`
- REDmod solto (pasta com `info.json`) → `mods/`
- Arquivos soltos: `.archive`/`.xl` → `archive/pc/mod`, `.reds` → `r6/scripts`,
  `.yaml` → `r6/tweaks`, `.dll` → `red4ext/plugins`

Se não reconhecer nada, não instala nada.

### Conflitos
Cada arquivo do jogo tem uma "pilha" de donos. Quando um mod substitui um arquivo de
outro (ou do próprio jogo), o arquivo anterior fica guardado em `<jogo>/_modmanager/layers`.
Ao desligar ou desinstalar o mod de cima, o anterior volta para o lugar. Funciona em cadeia
(A ← B ← C).

### Liga / desliga
Desligar move os arquivos do mod para `<jogo>/_modmanager/disabled/<id>`, junto com as
configurações que ele criou. Como fica no mesmo disco, é instantâneo e não ocupa espaço extra.

### Desinstalação
Apaga os arquivos instalados e também as pastas que o mod criou (com configs e logs gerados
durante o jogo), restaura o que ele tinha substituído e remove pastas vazias. Pastas do jogo
como `archive/pc/mod` nunca são apagadas. Desinstalar o CET ou o RED4ext não mexe nos mods que
dependem deles (`cyber_engine_tweaks/mods` e `red4ext/plugins`).

### Mods que já estavam instalados
Duas formas de trazer para o ModHub o que você instalou à mão:

1. **Arrastar o zip do mod (a mais precisa).** Se os arquivos do zip já estão no jogo e são
   idênticos, o app só passa a gerenciar, sem copiar nada. Se havia cards importados partidos
   do mesmo mod, eles viram um só (herdando vínculo com o Nexus e anotações). Configs e logs
   que o mod criou dentro da própria pasta também passam a ser dele.
2. **Importar existentes.** O app procura na pasta do jogo e agrupa o que parece ser do mesmo
   mod: frameworks (CET, RED4ext, redscript), arquivos com o mesmo nome em pastas diferentes
   (`archive` + `r6/scripts` + dicas do redscript) e `.xl` junto do `.archive`. O que ele não
   conseguir agrupar, você junta marcando os itens e clicando em **Juntar selecionados**.

Mods importados podem **parar de ser gerenciados** (somem do ModHub, mas nada é apagado).

### Comandos e overlay no jogo
Na aba **Comandos** de cada mod, cole o texto da página do mod: o app separa atalhos de
teclado e comandos de console (e pode sugerir a partir da descrição do Nexus). Eles aparecem
no **overlay no jogo**: o ModHub instala um pequeno mod de CET ("ModHub Companion") que mostra,
no menu do CET, os comandos dos mods ligados, com busca e um botão para executar cada um.

### Atualizações e requisitos
- **Verificar atualizações** compara a versão instalada com a do Nexus (automático a cada
  12 h) e marca os cards com ⬆. Instalar o zip novo de um mod **atualiza no lugar**,
  mantendo notas, comandos e vínculo.
- **Requisitos** são deduzidos pelos arquivos (CET, RED4ext, redscript, ArchiveXL, TweakXL,
  REDmod, AudioXL, Audioware, Virtual Atelier, Codeware) e pela lista do Nexus. É só aviso:
  nunca impede o jogo de abrir.
- Ao **desinstalar**, o app mostra os mods que precisam daquele e os que ficam sem uso, para
  tirar junto se você quiser.

### Saves
Mostra os saves com miniatura, nível e tempo de jogo, e avisa quando um save usava um mod que
não está mais ligado. O app anota os mods ligados a cada mudança (`data/mod-history.json`);
saves de antes da v0.5 aparecem sem essa informação.

### Gráficos e benchmark
Edita o `UserSettings.json` do jogo com sliders montados a partir do próprio arquivo, com
presets com nome. Só os valores alterados são trocados, e dá para desfazer a última aplicação.
O jogo precisa estar fechado. A aba **Otimizar** lê a placa, o processador, a RAM e
o monitor, monta três perfis (Bonito, Equilibrado, Fluido) só com opções que a sua versão do jogo
oferece, e pode testá-los sozinha no benchmark do jogo. A aba Benchmark lista os resultados do benchmark do jogo e o que
mudou (mods e gráficos) entre um teste e outro.

### Mod menu e sessões
O Companion (mod de CET) recebe pedidos do app por arquivo e executa no jogo: hora, clima
(precisa do Codeware), câmera lenta, dinheiro, vida, munição, nível, veículos, teleporte e
comandos dos mods. O mesmo menu aparece na janela ModHub do CET. Ao fechar o jogo, o app mostra
o resumo da sessão.

**Review da sessão:** quando o jogo fecha, o app aparece com FPS médio e por minuto, piores quedas,
missões concluídas, inimigos (armas, hacks, facções), lugares, deslocamento, dinheiro, níveis, recordes e
o que mudou nos mods. Funciona também com o jogo aberto pela Steam, desde que o ModHub esteja aberto (há
a opção de abrir com o Windows, escondido). `session.log`, na pasta de dados, conta o que o vigia viu.

**Fliperama:** modo deus no Trauma Drama (ligue antes de começar a partida).

**Sem acabar:** munição de reserva, RAM, vigor, curas, granadas e cyberware (Sandevistan, Berserk,
camuflagem), ligados pelo app ou pelo menu do CET. Nada fica gravado no save.

### Criar mod de textura
Mostra as imagens do jogo (contatos, anúncios, TV, placas, pichações, telas de carregamento...)
por categoria, com zoom e os recortes de cada painel. Troque a imagem inteira ou só um recorte,
exporte em PNG para editar fora, junte várias trocas no mesmo mod e gere o `.archive`, instalado
direto no ModHub ou salvo em `.zip`. Todas as resoluções da textura são geradas juntas.

Usa o [WolvenKit](https://github.com/WolvenKit/WolvenKit) (GPL-3.0) por linha de comando, baixado
da página oficial na primeira vez, junto com o .NET da Microsoft (cerca de 80 MB). Os arquivos do
jogo só são lidos.

### Ferramentas
- **Backup dos saves:** um backup só, substituído a cada vez, numa pasta normal do Windows
  (`Documentos\Cyberpunk 2077 ModHub\Backup dos saves`, dá para mudar). Automático antes da
  primeira mudança nos mods, no máximo a cada 6 h.
- **Ajuda em crash:** lê os logs do CET, RED4ext e redscript e o relatório de crash do jogo
  da última sessão, ligando erros aos mods e mostrando o que foi instalado logo antes.
- **Aviso de patch:** quando o jogo atualiza, o app avisa que os frameworks podem precisar de
  atualização.

### Nexus Mods
Com a chave pessoal da API (Configurações), o app descobre o mod pelo nome do arquivo baixado
do Nexus (`Nome-12345-1-0-1700000000.zip`) ou pelo MD5, e guarda capa, categoria, autor,
versão e resumo. Cada mod é consultado **uma vez**; depois fica tudo salvo localmente.
Mods sem vínculo podem ser ligados colando o link da página.

**Botão "Mod Manager Download":** com a opção ligada (Configurações → Nexus Mods), o ModHub recebe
os links `nxm://` do site, baixa e instala. Um arquivo novo atualiza o antigo; opcionais e variantes
da mesma página convivem. O arquivo baixado é apagado depois de instalar. Em conta grátis, a
contagem do "Slow download" continua no site.

### Coleções do Nexus
Cole o link de uma coleção (ou clique no site) e confira a lista antes de instalar. O app segue o
que o autor definiu: arquivo exato de cada mod, opções dos instaladores FOMOD, arquivos embutidos e
ajustados, quem ganha em cada conflito e a ordem dos `.archive`.

- **Premium** baixa tudo sozinho (4 por vez). **Conta grátis:** o app abre a página de cada mod; você
  clica em "Slow download" e o resto é automático.
- Dá para pausar, continuar depois, repetir o que falhou e atualizar para uma revisão nova, trocando
  só o que mudou.
- Mods que você já tinha não são baixados de novo nem rebaixados de versão, e ficam no jogo quando a
  coleção sai.
- Ainda não segue a ordem de carregamento dos REDmods.

### Onde ficam os dados
- Configurações e chave da API: `%APPDATA%\cyberpunk2077-modhub\settings.json`
- Lista de mods e imagens: `%APPDATA%\cyberpunk2077-modhub\data\`
- Criador de texturas (ferramentas, cache e projetos): `%APPDATA%\cyberpunk2077-modhub\data\texmaker\`
- Arquivos guardados (desligados e substituídos): `<jogo>\_modmanager\`

## Estrutura do código

```
electron/
  main.js            janela, configurações, fila de instalação, IPC
  preload.js         ponte segura com a interface
  core/
    modManager.js    instalar, pilha de conflitos, liga/desliga, desinstalar, importar
    layout.js        estrutura de pastas do jogo e reconhecimento de mods
    archive.js       extração (.zip/.7z/.rar), MD5, nome de arquivo do Nexus
    nexus.js         API do Nexus com cache local
    collections.js   coleções do Nexus
    fomod.js         instaladores com opções
    nxm.js           links nxm:// e download de arquivos
    gameWatch.js     percebe o jogo abrir e fechar
    sessionReview.js review da sessão
    live.js          mod menu e sessões (conversa com o Companion)
    graphics.js      edição do UserSettings.json do jogo
    texmaker.js      criador de mods de textura (WolvenKit)
    textures.js      quais texturas aparecem e em que categoria
    fsutil.js        utilitários de arquivos
src/                 interface (React)
  themes.js          temas e fontes
  i18n.js            traduções PT-BR / EN
  logo.js            separa as cores do logo para recolorir
build/               ícone do app
.github/workflows/   gera o .exe e publica a Release ao enviar uma tag
tests/               testes do núcleo com uma pasta de jogo falsa
```

## Roteiro

- [x] **Piloto:** instalar, liga/desliga, desinstalar limpo, conflitos, importar mods
      existentes, grid com filtros, downloads, configurações, launch, Nexus (capa/categoria)
- [x] Comandos + overlay no jogo (CET)
- [x] Galeria (imagens da descrição), requisitos e atualizações de mods
- [x] Backup dos saves, ajuda em crash, aviso de patch
- [x] Saves visual, gráficos com sliders e presets, benchmark, resumo da sessão, mod menu
- [x] Criador de mods de textura; app volta com o resumo quando o jogo fecha
- [x] Página inicial com imagem e logo trocáveis
- [x] Temas, fonte e idioma (PT-BR / EN)
- [x] Instalador `.exe` com atualização automática
- [x] Baixar e instalar pelo botão "Mod Manager Download" do Nexus
- [x] Coleções do Nexus
- [x] Review completo da sessão; munição, RAM e afins sem acabar
- [ ] Escolher as opções de instaladores FOMOD em mods avulsos
- [ ] Anúncios em vídeo e animados no criador de texturas
- [ ] Atalhos do CET lidos do próprio jogo
