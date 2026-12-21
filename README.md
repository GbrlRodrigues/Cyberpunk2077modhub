# Cyberpunk 2077 ModHub

Gerenciador de mods para Cyberpunk 2077, no estilo do Content Manager do Assetto Corsa.
Instala mods a partir de `.zip`, `.7z`, `.rar` ou pasta, liga e desliga sem apagar,
desinstala sem deixar lixo e mostra tudo num grid com capa e categoria do Nexus Mods.

> **Status:** piloto (v0.1). Veja o [roteiro](#roteiro) para o que vem a seguir.

## Como rodar

Requisitos: [Node.js](https://nodejs.org) 20 ou mais recente e Git.

```bash
git clone https://github.com/GbrlRodrigues/Cyberpunk2077modhub.git
cd Cyberpunk2077modhub
npm install
npm start
```

Na primeira vez o app abre nas **Configurações**: escolha a pasta do jogo (a que tem
`bin`, `archive` e `r6`). O executável é preenchido sozinho.

Depois disso, para abrir no dia a dia, é só dar dois cliques em **`Iniciar ModHub.bat`**
(dá para criar um atalho dele na área de trabalho). A janelinha preta que aparece minimizada
é o app rodando: não feche ela enquanto estiver usando.

Para atualizar depois: `git pull` e `npm install`.

> ⚠️ **Antes do primeiro uso, faça backup** das pastas `archive/pc/mod`, `bin`, `r6`,
> `red4ext` e `mods` do jogo. O app move e apaga arquivos lá dentro.

### Desenvolvimento

- `npm run dev`: interface com recarregamento automático
- `npm test`: testes do núcleo (instalação, conflitos, liga/desliga, desinstalação)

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
como `archive/pc/mod` nunca são apagadas.

### Nexus Mods
Com a chave pessoal da API (Configurações), o app descobre o mod pelo nome do arquivo baixado
do Nexus (`Nome-12345-1-0-1700000000.zip`) ou pelo MD5, e guarda capa, categoria, autor,
versão e resumo. Cada mod é consultado **uma vez**; depois fica tudo salvo localmente.
Mods sem vínculo podem ser ligados colando o link da página.

### Onde ficam os dados
- Configurações e chave da API: `%APPDATA%\cyberpunk2077-modhub\settings.json`
- Lista de mods e imagens: `%APPDATA%\cyberpunk2077-modhub\data\`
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
    fsutil.js        utilitários de arquivos
src/                 interface (React)
tests/               testes do núcleo com uma pasta de jogo falsa
```

## Roteiro

- [x] **Piloto:** instalar, liga/desliga, desinstalar limpo, conflitos, importar mods
      existentes, grid com filtros, downloads, configurações, launch, Nexus (capa/categoria)
- [ ] Comandos: extrair blocos de código da descrição + colar e organizar (atalhos,
      comandos de console, notas)
- [ ] Galeria de imagens e requisitos (API GraphQL v2 do Nexus)
- [ ] Página inicial com imagem e logo trocáveis
- [ ] Temas, fonte e idioma (PT-BR / EN)
- [ ] Atalhos do CET lidos do próprio jogo
- [ ] Instalador `.exe` para Windows
