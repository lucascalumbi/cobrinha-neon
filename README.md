# Cobrinha Neon

Jogo da cobrinha clássico feito com **HTML, CSS e JavaScript puro** — sem frameworks, sem build, sem dependências. Roda direto no navegador e funciona bem no desktop e no celular.

## Jogar

Depois de publicado, o jogo fica em:

> **https://lucascalumbi.github.io/cobrinha-neon/**

Rodando localmente: abra `index.html` ou use um servidor local (recomendado):

```sh
python3 -m http.server 8000
# http://localhost:8000
```

## Controles

| Ação | Desktop | Celular |
| --- | --- | --- |
| Mover | Setas ou WASD | Deslizar no tabuleiro ou direcional na tela |
| Pausar / continuar | Espaço, P ou Esc | Botão de pausa no topo |
| Reiniciar | R | Botão "Jogar de novo" |
| Som | Botão de alto-falante | Botão de alto-falante |

O recorde fica salvo no `localStorage` do navegador.

## Estrutura

```
.
├── index.html              # marcação e telas (início, pausa, fim)
├── style.css               # tema neon, layout responsivo
├── game.js                 # lógica, renderização em canvas, áudio, input
├── .github/workflows/pages.yml  # deploy automático no GitHub Pages
└── README.md
```

## Como o jogo funciona

- Tabuleiro de 20×20 células desenhado em `<canvas>`.
- Loop com `requestAnimationFrame` e acumulador de tempo: a velocidade não depende do FPS.
- A cada fruta a cobra cresce, ganha 10 pontos e o passo fica ~6 ms mais rápido (limite de 70 ms).
- Colisão com parede ou com o próprio corpo encerra a partida; a cauda pode ser ocupada quando ela está saindo do lugar.
- Recorde persistido em `localStorage` e partículas/efeitos sonoros gerados em tempo real (sem assets).

Para ajustar a dificuldade, edite as constantes no topo de `game.js`:

```js
const START_TICK = 150; // ms por passo no início
const MIN_TICK = 70;    // velocidade máxima
const TICK_STEP = 6;    // aceleração por fruta
```

## Publicar (acesso fora da rede local)

O jogo é 100% estático: **não precisa abrir portas no roteador**. Qualquer hospedagem estática serve.

### GitHub Pages (configurado)

1. Crie o repositório e envie o projeto:

   ```sh
   gh repo create cobrinha-neon --public --source=. --remote=origin --push
   ```

2. Em **Settings → Pages**, selecione **Source: GitHub Actions**.
   O workflow `.github/workflows/pages.yml` roda a cada push na `main` e publica em
   `https://<usuario>.github.io/cobrinha-neon/`.

### Cloudflare Pages / Netlify / Vercel

- **Cloudflare Pages:** `npx wrangler pages deploy .`
- **Netlify Drop:** arraste a pasta do projeto em <https://app.netlify.com/drop>.
- **Vercel:** `npx vercel --prod` (framework: "Other", sem build).

### Expor a máquina local (temporário)

Sem conta de hospedagem, um túnel resolve para demonstrações:

```sh
python3 -m http.server 8000
npx cloudflared tunnel --url http://localhost:8000
# ou: ngrok http 8000
```

O link só funciona enquanto o computador e o túnel estiverem ativos. Evite usar isso para algo sensível.
