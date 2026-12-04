# Chat na Tela

Mostra o chat da live (Twitch, YouTube, Kick e TikTok) numa janela transparente por cima do jogo. Grátis para uso pessoal. Feito por Thyan. Os cliques passam direto para o jogo e, por padrão, o overlay não aparece no OBS: só você vê.

## Baixar

Pegue o `Chat-na-Tela.exe` mais recente na página **Releases** deste repositório. É um arquivo só, sem instalação.

Como o .exe ainda não tem assinatura digital, o Windows pode mostrar "O Windows protegeu o computador". Clique em **Mais informações** e depois em **Executar assim mesmo**.

## Gerar o .exe

Dê dois cliques em **`GERAR EXE.bat`**. Na primeira vez ele instala, de graça, o que falta (Rust e as ferramentas de compilação C++ da Microsoft) e compila. Depois, o `Chat na Tela.exe` aparece na Área de Trabalho.

Feito em [Tauri](https://tauri.app): usa o navegador que já vem no Windows (WebView2), então o .exe é pequeno e gasta pouca memória.

Para desenvolver: `npm install` e `npm run dev`. Testes: `npm test`.

## Atalhos (funcionam com o jogo em foco)

| Atalho | Ação |
| --- | --- |
| Ctrl + Shift + L | Modo edição rápida (aperte de novo, ou Enter, para travar) |
| Ctrl + Shift + H | Mostrar / ocultar o chat |
| Ctrl + Shift + O | Abrir configurações |
| Ctrl + Shift + K | Limpar mensagens |

Dá para trocar todos na tela de configurações. O app também fica no ícone da bandeja (perto do relógio).

## Modo edição rápida

Aperte **Ctrl + Shift + L** (ou dê dois cliques no ícone da bandeja). O chat ganha uma borda rosa e um painel:

- **Mover:** arraste de qualquer lugar da janela. Solte perto da borda da tela e ele gruda sozinho.
- **Tamanho:** puxe qualquer borda ou canto. O tamanho em pixels aparece na barra enquanto você puxa.
- **Botões:** tamanhos P / M / G, aumentar e diminuir, encaixar nas laterais (altura toda) ou nos cantos, tamanho da letra e transparência do fundo.
- **Teclado:** setas movem 10 px (Shift + setas, 1 px), Ctrl + setas redimensionam, + e - mudam a letra, Enter ou Esc travam.
- Se o chat estiver vazio, aparecem mensagens de exemplo só para você ver como vai ficar.

## O que tem

- Twitch, YouTube e Kick ao mesmo tempo, sem login e sem chave de API
- Emotes nativos de cada plataforma e de 7TV, BTTV e FFZ (canal e globais)
- Emotes animados liga/desliga
- Insígnias (streamer, mod, VIP, inscrito/membro), horário, limite de caracteres
- Super Chat, bits, subs e novos membros destacados
- Mensagens apagadas por moderação somem do overlay também
- Esconder comandos (!) e bots, destacar palavras (ex.: seu nome)
- Ícone por plataforma com imagem personalizada
- Tamanho exato da janela em pixels, tamanhos prontos e encaixe com um clique (lateral direita/esquerda na altura toda ou qualquer canto), com escolha de monitor
- Opacidade geral, alinhamento à esquerda ou à direita, balões na largura toda, espaço entre mensagens, arredondamento e margem
- Tamanho e tipo de letra, cores, opacidade do fundo, sombra, mensagens sumindo depois de X segundos
- "Esconder da captura de tela": o chat não vaza na live (Windows 10 2004+)

## Como cada plataforma conecta

- **Twitch:** IRC anônimo oficial.
- **YouTube:** a mesma API interna da janela "pop-out" do chat. Aceita `@canal`, link do canal ou da live. Se o canal estiver offline, ele espera e conecta quando a live começar.
- **Kick:** abre o chat pop-out da própria Kick numa janela escondida e lê as mensagens do canal que a página já usa. Não depende de chave nenhuma.
- **TikTok LIVE:** abre a página da live escondida e lê a lista do chat. O TikTok não tem API pública de chat.

## Limitações

- Jogos em **tela cheia exclusiva** não deixam nenhuma janela ficar por cima. Use o modo **janela sem bordas** (borderless / "tela cheia em janela") no jogo.
- YouTube e Kick usam caminhos não oficiais. Funcionam hoje, mas podem quebrar se as plataformas mudarem algo.
- "Esconder da captura" só funciona no Windows 10 versão 2004 ou mais nova (e no macOS). Se estiver capturando a tela inteira no OBS e o chat aparecer, confira a versão do Windows.

## Estrutura

```
src/                       interface (HTML/CSS/JS, sem build)
  overlay.html, overlay.js   janela transparente do chat
  settings.html, settings.js configurações
  js/controller.js           conexões, bandeja, atalhos e controle da janela
  js/sources/                twitch, youtube, kick, tiktok, emotes 7TV/BTTV/FFZ
src-tauri/                 app nativo (Rust mínimo: janelas de conexão escondidas)
test/parsers.test.js       testes (npm test)
```

## Privacidade e assinatura

- [Privacidade](PRIVACY.md): nada é coletado; o app só fala com as plataformas que você configurar.
- [Code signing policy](CODE_SIGNING_POLICY.md)

## Licença

PolyForm Noncommercial 1.0.0 (veja [LICENSE](LICENSE)).

- Pode usar de graça nas suas lives, estudar o código e modificar para uso próprio.
- **Não é permitido uso comercial**: vender, revender, cobrar pelo app ou por versões modificadas, nem usar em produto ou serviço pago.

Para qualquer uso comercial, fale com o autor.
