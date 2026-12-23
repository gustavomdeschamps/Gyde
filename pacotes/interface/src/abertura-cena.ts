// A cena da abertura, desenhada em canvas e sem nada externo. A câmera começa dentro do próprio ícone do Gyde, no ponto
// de partida da trilha, e segue a luz até a estrela. Depois ela se afasta e o caminho inteiro vira o logo.
// Tudo é função do tempo: dá para pular, repetir e conferir qualquer instante. As medidas são as do logo.svg (64 x 64).

export interface Tela { largura: number; altura: number }
export interface Camera { x: number; y: number; zoom: number } // centro (medidas do logo) e pixels por unidade
interface Ponto { x: number; y: number }

const PONTO_INICIAL: Ponto = { x: 15, y: 50 };
const ESTRELA: Ponto = { x: 46, y: 15.5 };
const ALTURA_ESTRELA = 19;
const LOGO_NA_ALTURA = 0.42; // onde o centro do logo fica no fim, a partir do alto da tela
// a trilha do logo.svg: duas curvas de Bézier seguidas
const CURVAS: Ponto[][] = [[[15, 50], [15, 38], [31, 42], [31, 31]], [[31, 31], [31, 20], [47, 24], [46, 17]]].map((c) => c.map(([x, y]) => ({ x: x!, y: y! })));

// em milissegundos, um depois do outro
const FIM_PONTO = 450, FIM_VIAGEM = 3000, FIM_ESTRELA = 3350, FIM_RECUO = 4400;
export const MARCA_ENTRA = 4100; // o nome aparece quando o logo está quase no lugar
export const DURACAO = 5500;

// as palavras ficam presas à tela, no canto por onde a trilha nunca passa (embaixo, à direita)
export const PALAVRAS = [{ texto: 'Pergunte', de: 620, ate: 1420 }, { texto: 'Pesquise', de: 1420, ate: 2220 }, { texto: 'Construa', de: 2220, ate: 3350 }] as const;
const LETRA = 0.62; // largura média de uma letra, em relação ao tamanho da fonte (com folga)

const limitar = (v: number): number => Math.min(1, Math.max(0, v));
const trecho = (t: number, de: number, ate: number): number => limitar((t - de) / (ate - de));
const misturar = (a: number, b: number, k: number): number => a + (b - a) * k;
const suave = (k: number): number => k * k * (3 - 2 * k);
const freia = (k: number): number => 1 - (1 - k) ** 3;
const acelerarFrear = (k: number): number => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
const passaDoPonto = (k: number): number => 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2;

// pontos da trilha separados pela mesma distância: a luz anda sempre na mesma velocidade
const TRILHA: Ponto[] = (() => {
  const brutos = CURVAS.flatMap(([a, b, c, d]) => Array.from({ length: 200 }, (_, i) => {
    const t = i / 199, u = 1 - t;
    const eixo = (k: 'x' | 'y'): number => u ** 3 * a![k] + 3 * u * u * t * b![k] + 3 * u * t * t * c![k] + t ** 3 * d![k];
    return { x: eixo('x'), y: eixo('y') };
  }));
  const distancia = [0];
  for (let i = 1; i < brutos.length; i++) distancia.push(distancia[i - 1]! + Math.hypot(brutos[i]!.x - brutos[i - 1]!.x, brutos[i]!.y - brutos[i - 1]!.y));
  const total = distancia.at(-1)!;
  return Array.from({ length: 121 }, (_, i) => {
    const alvo = (total * i) / 120, j = Math.max(1, distancia.findIndex((v) => v >= alvo - 1e-9));
    const k = limitar((alvo - distancia[j - 1]!) / (distancia[j]! - distancia[j - 1]! || 1));
    return { x: misturar(brutos[j - 1]!.x, brutos[j]!.x, k), y: misturar(brutos[j - 1]!.y, brutos[j]!.y, k) };
  });
})();
export function naTrilha(parte: number): Ponto {
  const i = limitar(parte) * (TRILHA.length - 1), j = Math.min(TRILHA.length - 2, Math.floor(i));
  return { x: misturar(TRILHA[j]!.x, TRILHA[j + 1]!.x, i - j), y: misturar(TRILHA[j]!.y, TRILHA[j + 1]!.y, i - j) };
}

export const ladoDoLogo = ({ largura, altura }: Tela): number => Math.min(260, Math.max(120, Math.min(largura, altura) * 0.24));
export const progresso = (t: number): number => suave(trecho(t, FIM_PONTO, FIM_VIAGEM));
const recuo = (t: number): number => acelerarFrear(trecho(t, FIM_ESTRELA, FIM_RECUO));

export function camera(t: number, tela: Tela): Camera {
  const perto = Math.min(tela.largura, tela.altura * 1.3) / 11.5, chegada = perto * 0.72, fim = ladoDoLogo(tela) / 64;
  const p = progresso(t), luz = naTrilha(p), adiante = naTrilha(p + 0.09);
  const viagem = { x: misturar(luz.x, adiante.x, 0.6), y: misturar(luz.y, adiante.y, 0.6), zoom: misturar(perto, chegada, p) };
  const k = recuo(t);
  if (!k) return viagem;
  // a estrela sai do centro e vai em linha reta até o lugar dela no logo, enquanto a câmera se afasta
  const zoom = chegada * (fim / chegada) ** k, final = { x: 32, y: 32 + ((0.5 - LOGO_NA_ALTURA) * tela.altura) / fim };
  return { x: viagem.x - ((viagem.x - final.x) * fim * k) / zoom, y: viagem.y - ((viagem.y - final.y) * fim * k) / zoom, zoom };
}

// o logo no último quadro, em pixels da tela: é dali que o logo de verdade voa para o lugar dele
export function logoNoFim(tela: Tela): { x: number; y: number; lado: number } {
  const lado = ladoDoLogo(tela);
  return { x: tela.largura / 2 - lado / 2, y: tela.altura * LOGO_NA_ALTURA - lado / 2, lado };
}

export function palavraEm(i: number, t: number, { largura, altura }: Tela): { x: number; y: number; tamanho: number; forca: number; largura: number } {
  const { texto, de, ate } = PALAVRAS[i]!, entra = freia(trecho(t, de, de + 320)), sai = trecho(t, ate - 160, ate);
  const x = largura * 0.54, cabe = (largura - x - 24) / (texto.length * LETRA);
  const tamanho = Math.min(cabe, Math.max(30, Math.min(largura * 0.062, altura * 0.11, 92)));
  // desliza um pouco para o lado contrário do da câmera, como algo mais perto de quem olha
  const passo = tamanho * 0.5 * (trecho(t, de, ate) - 0.5);
  return { x: x - passo, y: altura * 0.77 + (1 - entra) * tamanho * 0.4 + passo * 0.4, tamanho, forca: entra * (1 - sai), largura: texto.length * LETRA * tamanho };
}

// pontinhos do céu, sempre os mesmos: posição, distância (quanto a câmera os move) e brilho
const CEU = Array.from({ length: 130 }, (_, i) => {
  const sorte = (n: number): number => { const v = Math.sin((i + 1) * 127.1 + n * 311.7) * 43758.5453; return v - Math.floor(v); };
  return { x: sorte(1), y: sorte(2), fundo: 0.08 + sorte(3) * 0.3, raio: 0.6 + sorte(4) * 1.3, brilho: 0.18 + sorte(5) * 0.5, fase: sorte(6) * 6.28 };
});

function desenharEstrela(ctx: CanvasRenderingContext2D, x: number, y: number, escala: number): void {
  // as mesmas quatro pontas do logo.svg, em volta do centro
  const p = (dx: number, dy: number): [number, number] => [x + dx * escala, y + dy * escala];
  ctx.beginPath();
  ctx.moveTo(...p(0, -9.5));
  ctx.quadraticCurveTo(...p(1.3, -1.3), ...p(8, 0));
  ctx.quadraticCurveTo(...p(1.3, 1.3), ...p(0, 9.5));
  ctx.quadraticCurveTo(...p(-1.3, 1.3), ...p(-8, 0));
  ctx.quadraticCurveTo(...p(-1.3, -1.3), ...p(0, -9.5));
  ctx.fill();
}

function brilho(ctx: CanvasRenderingContext2D, x: number, y: number, raio: number, forca: number): void {
  if (forca <= 0 || raio <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, raio);
  // some aos poucos, sem uma borda redonda visível
  for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgb(${i < 2 ? '219 234 254' : '147 197 253'} / ${forca * (1 - i / 8) ** 3.2})`);
  ctx.fillStyle = g;
  ctx.fillRect(x - raio, y - raio, raio * 2, raio * 2);
}

export function desenhar(ctx: CanvasRenderingContext2D, t: number, tela: Tela, fonte: string): void {
  const { largura, altura } = tela, cam = camera(t, tela), z = cam.zoom, k = recuo(t), p = progresso(t);
  const X = (x: number): number => largura / 2 + (x - cam.x) * z, Y = (y: number): number => altura / 2 + (y - cam.y) * z;
  // medidas que são grandes de perto e viram as do logo de longe (em pixels)
  const px = (perto: number, noLogo: number): number => misturar(perto * z, noLogo * z, k);
  ctx.clearRect(0, 0, largura, altura);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  // o fundo é o próprio ícone, visto por dentro; ele clareia conforme a luz sobe. As bordas só chegam quando a câmera se afasta
  const sobra = 60 * (1 - k) ** 3;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(X(-sobra), Y(-sobra), (64 + sobra * 2) * z, (64 + sobra * 2) * z, (16 + sobra) * z); ctx.clip();
  const azul = ctx.createLinearGradient(X(0), Y(64), X(64), Y(0));
  azul.addColorStop(0, '#1e3a8a'); azul.addColorStop(1, '#3b82f6');
  ctx.fillStyle = azul; ctx.fillRect(0, 0, largura, altura);
  const noite = 0.72 * (1 - p) ** 1.2 + 0.1 * p * (1 - k);
  if (noite > 0.001) { ctx.fillStyle = `rgb(3 8 30 / ${noite})`; ctx.fillRect(0, 0, largura, altura); }
  if (k < 1) {
    for (const s of CEU) {
      const passo = Math.min(largura, altura) / 11.5, girar = (v: number, max: number): number => ((v % max) + max) % max;
      const sx = girar(s.x * largura * 1.1 - cam.x * passo * s.fundo, largura * 1.1), sy = girar(s.y * altura * 1.1 - cam.y * passo * s.fundo, altura * 1.1);
      ctx.fillStyle = `rgb(219 234 254 / ${s.brilho * (0.75 + 0.25 * Math.sin(t / 700 + s.fase)) * (1 - k) * trecho(t, 0, 500)})`;
      ctx.beginPath(); ctx.arc(sx, sy, s.raio, 0, 6.2832); ctx.fill();
    }
  }

  // o caminho que falta, pontilhado, e o que a luz já fez
  const linha = (ate: number): void => {
    ctx.beginPath();
    const fim = ate * (TRILHA.length - 1), ponta = naTrilha(ate);
    TRILHA.forEach((q, i) => { if (i <= fim) { if (i) ctx.lineTo(X(q.x), Y(q.y)); else ctx.moveTo(X(q.x), Y(q.y)); } });
    ctx.lineTo(X(ponta.x), Y(ponta.y));
  };
  if (k < 1) {
    linha(1); ctx.setLineDash([z * 0.05, z * 0.42]); ctx.lineWidth = z * 0.09;
    ctx.strokeStyle = `rgb(191 219 254 / ${0.4 * (1 - k) * trecho(t, 150, 650)})`; ctx.stroke(); ctx.setLineDash([]);
  }
  if (p > 0) {
    linha(p);
    if (k < 1) for (const [largo, forca] of [[1.7, 0.1], [0.85, 0.2]] as const) { ctx.lineWidth = largo * z; ctx.strokeStyle = `rgb(147 197 253 / ${forca * (1 - k)})`; ctx.stroke(); }
    const claro = ctx.createLinearGradient(X(15), Y(50), X(46), Y(17));
    claro.addColorStop(0, '#93c5fd'); claro.addColorStop(1, '#ffffff');
    ctx.strokeStyle = claro; ctx.lineWidth = px(0.26, 5); ctx.stroke();
  }

  // ponto de partida: nasce, solta uma onda e vira o ponto do logo
  const nasce = passaDoPonto(trecho(t, 0, 420)), onda = trecho(t, 120, 900);
  if (onda > 0 && onda < 1) { ctx.lineWidth = z * 0.07; ctx.strokeStyle = `rgb(191 219 254 / ${0.7 * (1 - onda)})`; ctx.beginPath(); ctx.arc(X(PONTO_INICIAL.x), Y(PONTO_INICIAL.y), z * (0.5 + 2.4 * freia(onda)), 0, 6.2832); ctx.stroke(); }
  ctx.fillStyle = '#93c5fd'; ctx.beginPath(); ctx.arc(X(PONTO_INICIAL.x), Y(PONTO_INICIAL.y), Math.max(0, px(0.46, 4.5) * nasce), 0, 6.2832); ctx.fill();
  ctx.fillStyle = '#1e3a8a'; ctx.beginPath(); ctx.arc(X(PONTO_INICIAL.x), Y(PONTO_INICIAL.y), Math.max(0, px(0.18, 1.8) * nasce), 0, 6.2832); ctx.fill();

  ctx.textBaseline = 'middle';
  PALAVRAS.forEach((palavra, i) => {
    const w = palavraEm(i, t, tela);
    if (w.forca <= 0) return;
    ctx.font = `700 ${w.tamanho}px ${fonte}`; ctx.letterSpacing = `${-0.02 * w.tamanho}px`;
    ctx.fillStyle = `rgb(255 255 255 / ${w.forca})`; ctx.fillText(palavra.texto, w.x, w.y);
  });

  // a luz que anda; na chegada ela se abre na estrela
  const chegou = trecho(t, FIM_VIAGEM - 60, FIM_VIAGEM + 420), luz = naTrilha(p), andando = trecho(t, 300, 560) * (1 - trecho(t, FIM_VIAGEM, FIM_VIAGEM + 200));
  brilho(ctx, X(luz.x), Y(luz.y), z * 2.6, 0.95 * andando);
  if (andando > 0) { ctx.fillStyle = `rgb(255 255 255 / ${andando})`; ctx.beginPath(); ctx.arc(X(luz.x), Y(luz.y), z * 0.27, 0, 6.2832); ctx.fill(); }
  if (chegou > 0) {
    const ex = X(ESTRELA.x), ey = Y(ESTRELA.y), clarao = (1 - trecho(t, FIM_VIAGEM, FIM_RECUO - 250));
    brilho(ctx, ex, ey, z * 7 * freia(chegou), 0.85 * clarao);
    const aro = trecho(t, FIM_VIAGEM, FIM_VIAGEM + 700);
    if (aro > 0 && aro < 1) { ctx.lineWidth = Math.max(1, z * 0.09 * (1 - aro)); ctx.strokeStyle = `rgb(255 255 255 / ${0.65 * (1 - aro)})`; ctx.beginPath(); ctx.arc(ex, ey, z * (2 + 4.4 * freia(aro)), 0, 6.2832); ctx.stroke(); }
    ctx.fillStyle = '#fff';
    desenharEstrela(ctx, ex, ey, (px(3.6, ALTURA_ESTRELA) / ALTURA_ESTRELA) * Math.max(0, passaDoPonto(chegou)));
  }
  ctx.restore();
}
