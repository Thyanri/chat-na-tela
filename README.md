# Chat na Tela

O chat da live por cima do jogo, sem segundo monitor e sem alt-tab.

Eu fazia live com um monitor só e lia o chat no celular no meio da partida. Fiz o Chat na Tela pra resolver isso e liberei pra quem quiser usar.

- **Twitch, YouTube, Kick e TikTok** no mesmo chat, sem login e sem chave de API
- **Transparente:** o clique passa direto pro jogo
- **Só você vê:** o chat não aparece na captura do OBS
- **Do seu jeito:** tamanho, posição, cores, transparência e fonte (do Windows, do Google Fonts ou qualquer uma instalada no PC), com contorno, grossura e animação
- **Emotes:** da própria plataforma, 7TV, BTTV e FFZ (inclusive os sobrepostos), cheermotes da Twitch e emojis no estilo Twemoji
- **Some quando ninguém fala:** o chat pode sumir depois de um tempo parado e volta na próxima mensagem
- **Destaques:** mensagens que citam o seu canal ou palavras que você escolher, e a primeira mensagem de alguém no canal (Twitch)
- **Avisa quando sai versão nova**, direto no app
- **Leve:** um .exe de 6 MB, sem instalação

## Baixar

Baixe o `Chat-na-Tela.exe` na página [Releases](https://github.com/Thyanri/chat-na-tela/releases/latest) e abra.

Como o arquivo ainda não tem assinatura digital, o Windows pode mostrar "O Windows protegeu o computador". Clique em **Mais informações** e depois em **Executar assim mesmo**.

Precisa de Windows 10 ou 11 atualizado.

## Como usar

1. Na primeira vez, as configurações abrem sozinhas. Coloque o seu canal em cada plataforma que você usa.
2. Aperte **Ctrl + Shift + L** para mover e redimensionar o chat. Arraste de qualquer lugar, puxe as bordas ou use os botões de encaixe. **Enter** trava.
3. Pronto. O app fica no ícone perto do relógio.

| Atalho | Ação |
| --- | --- |
| Ctrl + Shift + L | Mover e redimensionar |
| Ctrl + Shift + H | Mostrar / ocultar o chat |
| Ctrl + Shift + O | Abrir configurações |
| Ctrl + Shift + K | Limpar mensagens |

Os atalhos podem ser trocados nas configurações.

## Bom saber

- **Jogos em tela cheia:** ligue **Configurações › Janela do chat › Ficar por cima de jogos em tela cheia**. Funciona na maioria dos jogos que rodam em tela cheia na mesma resolução do Windows. Jogos em tela cheia exclusiva de verdade (como o CS2 em 4:3, que troca a resolução da tela) não deixam nenhuma janela aparecer por cima; nesses, use **tela cheia em janela** (sem bordas).
- Se um jogo mudar a resolução da tela, o chat acompanha e volta pro lugar quando o jogo fecha.
- O YouTube, a Kick e o TikTok não têm uma forma oficial e aberta de ler o chat. O app lê do mesmo jeito que o site de cada um, então pode precisar de atualização se eles mudarem algo.
- Se algo não conectar, o motivo aparece em **Configurações › Diagnóstico**.

## Privacidade

Nada é coletado. O app só se conecta às plataformas que você configurar. Detalhes em [PRIVACY.md](PRIVACY.md).

## Para quem quer mexer no código

Feito em [Tauri](https://tauri.app). Precisa de Node.js e Rust.

```
npm install
npm run dev      # abre o app em modo desenvolvimento
npm test         # testes
npm run build    # gera o .exe em src-tauri/target/release
```

## Licença

[PolyForm Noncommercial 1.0.0](LICENSE). Pode usar de graça nas suas lives, estudar e modificar para uso próprio. **Uso comercial não é permitido:** vender, revender ou cobrar pelo app ou por versões modificadas.
