// Cena da abertura: é toda função do tempo, então dá para conferir as contas sem abrir o navegador. O que importa:
// nenhuma palavra sai da tela, a luz segue a trilha do logo e a cena termina exatamente em cima do logo de verdade.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DURACAO, MARCA_ENTRA, PALAVRAS, camera, logoNoFim, naTrilha, palavraEm, progresso } from '../src/abertura-cena.ts';

const TELAS = [[320, 568], [390, 844], [844, 390], [768, 1024], [1024, 640], [1440, 900], [1920, 1080], [3440, 1440]].map(([largura, altura]) => ({ largura, altura }));
const perto = (a, b, folga, msg) => assert.ok(Math.abs(a - b) <= folga, `${msg}: ${a} e ${b}`);

test('cada palavra aparece inteira em qualquer tamanho de tela, uma de cada vez', () => {
  for (const tela of TELAS) for (let i = 0; i < PALAVRAS.length; i++) {
    let maior = 0;
    for (let t = 0; t <= DURACAO; t += 20) {
      const p = palavraEm(i, t, tela);
      if (p.forca <= 0) continue;
      maior = Math.max(maior, p.forca);
      const nome = `${PALAVRAS[i].texto} em ${tela.largura}x${tela.altura}, ${t} ms`;
      assert.ok(p.x >= 0 && p.x + p.largura <= tela.largura, `${nome}: cortada na lateral`);
      assert.ok(p.y - p.tamanho * 0.6 >= 0 && p.y + p.tamanho * 0.6 <= tela.altura, `${nome}: cortada em cima ou embaixo`);
      const outras = PALAVRAS.filter((_, j) => j !== i && palavraEm(j, t, tela).forca > 0.3);
      if (p.forca > 0.3) assert.equal(outras.length, 0, `${nome}: duas palavras ao mesmo tempo`);
    }
    assert.ok(maior > 0.98, `${PALAVRAS[i].texto} nunca fica nítida`);
  }
});

test('a luz sai do ponto e chega à estrela sem voltar', () => {
  const inicio = naTrilha(0), fim = naTrilha(1);
  assert.deepEqual([inicio.x, inicio.y], [15, 50]);
  assert.deepEqual([fim.x, fim.y], [46, 17]);
  for (let t = 0, antes = 0; t <= DURACAO; t += 16) { const p = progresso(t); assert.ok(p >= antes, `voltou em ${t} ms`); antes = p; }
  assert.equal(progresso(0), 0); assert.equal(progresso(DURACAO), 1);
});

test('a trilha é a mesma do logo.svg', () => {
  const logo = readFileSync(new URL('../public/logo.svg', import.meta.url), 'utf8');
  assert.match(logo, /M15 50C15 38 31 42 31 31S47 24 46 17/, 'o logo mudou: ajuste CURVAS em abertura-cena.ts');
});

test('a câmera não dá salto e termina com o logo onde o de verdade assume', () => {
  for (const tela of TELAS) {
    for (let t = 16; t <= DURACAO; t += 16) {
      const a = camera(t - 16, tela), b = camera(t, tela);
      // quanto um ponto do logo anda na tela entre dois quadros: o recuo é o trecho mais rápido
      const anda = Math.hypot((46 - b.x) * b.zoom - (46 - a.x) * a.zoom, (15.5 - b.y) * b.zoom - (15.5 - a.y) * a.zoom);
      assert.ok(anda < Math.max(tela.largura, tela.altura) * 0.06, `salto de ${Math.round(anda)} px em ${t} ms (${tela.largura}x${tela.altura})`);
    }
    const c = camera(DURACAO, tela), alvo = logoNoFim(tela);
    perto(c.zoom, alvo.lado / 64, 1e-9, 'tamanho');
    perto(tela.largura / 2 + (0 - c.x) * c.zoom, alvo.x, 1e-6, 'esquerda');
    perto(tela.altura / 2 + (0 - c.y) * c.zoom, alvo.y, 1e-6, 'topo');
    assert.ok(alvo.x >= 0 && alvo.y >= 0 && alvo.y + alvo.lado < tela.altura * 0.8, 'sobra lugar para o nome embaixo');
  }
  assert.ok(MARCA_ENTRA < DURACAO - 900, 'dá tempo de ler o nome');
});
