(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const mod = factory(isNode ? require('./base') : root.CNT, root);
  if (isNode) module.exports = mod;
  else Object.assign(root.CNT, mod);
})(typeof self !== 'undefined' ? self : this, function (CNT, root) {
  'use strict';
  const { Connector, colorFromName } = CNT;

const KAPPA = {
  type: 'emote',
  name: 'Kappa',
  url: 'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/2.0',
  staticUrl: 'https://static-cdn.jtvnw.net/emoticons/v2/25/static/dark/2.0',
  source: 'twitch'
};
const LUL = {
  type: 'emote',
  name: 'LUL',
  url: 'https://static-cdn.jtvnw.net/emoticons/v2/425618/default/dark/2.0',
  source: 'twitch'
};

const SCRIPT = [
  { p: 'twitch', n: 'Thyan', b: ['broadcaster'], s: [{ type: 'text', text: 'Bem-vindo ao Chat na Tela! Isto é uma prévia' }] },
  { p: 'youtube', n: 'PixelPanda', b: [], s: [{ type: 'text', text: 'que jogada absurda ' }, LUL] },
  { p: 'kick', n: 'ana_gamer', b: ['subscriber'], s: [{ type: 'text', text: '@thyan agora dá pra ler o chat sem alt-tab 💜' }] },
  { p: 'twitch', n: 'ModDoCanal', b: ['moderator'], s: [{ type: 'text', text: 'lembrem de seguir o canal ' }, KAPPA] },
  { p: 'youtube', n: 'Larissa Souza', b: ['subscriber'], s: [{ type: 'text', text: 'boa noite chat!!' }] },
  { p: 'twitch', n: 'vip_do_rolê', b: ['vip'], s: [{ type: 'text', text: 'GG demais' }] },
  { p: 'twitch', n: 'novato_br', b: [], first: true, s: [{ type: 'text', text: 'opa, cheguei agora! que live boa' }] },
  { p: 'tiktok', n: 'luana.tt', b: [], s: [{ type: 'text', text: 'vim do tiktok 🔥' }] },
  { p: 'kick', n: 'Rafa_K', b: [], s: [{ type: 'text', text: 'primeira vez aqui, que overlay bonito' }] },
  { p: 'youtube', n: 'Caio', b: [], kind: 'superchat', amount: 'R$ 10,00', s: [{ type: 'text', text: 'manda um salve!' }] }
];

let counter = 0;

function nextSample() {
  const item = SCRIPT[counter % SCRIPT.length];
  counter++;
  return {
    id: `sample-${Date.now()}-${counter}`,
    platform: item.p,
    sample: true,
    author: {
      name: item.n,
      login: item.n.toLowerCase(),
      color: item.b.includes('broadcaster') ? '#ff5fa2' : colorFromName(item.n),
      badges: item.b.map((type) => ({ type }))
    },
    segments: item.s,
    action: false,
    firstMessage: !!item.first,
    kind: item.kind || 'chat',
    amount: item.amount || '',
    ts: Date.now()
  };
}

function sampleBatch(n = 3) {
  counter = 0;
  return Array.from({ length: n }, () => nextSample());
}

return { nextSample, sampleBatch };
});
