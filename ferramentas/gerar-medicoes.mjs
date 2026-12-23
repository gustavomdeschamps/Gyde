// Junta rodadas de ferramentas/avaliar-modelos.mjs no arquivo que o orquestrador lê (pacotes/servidor/ia/medicoes.json).
//   node ferramentas/gerar-medicoes.mjs docs/avaliacao/modelos-AAAA-MM-DD.json [outra-rodada.json ...]
// Só conta o que foi medido: nenhuma nota é escrita à mão.
// - No mesmo dia as rodadas somam. Um dia mais novo substitui o antigo, modelo por modelo e categoria por categoria.
// - O mesmo modelo no mesmo provedor vale pelos dois caminhos: medido direto, serve para o nome do FreeLLMAPI, e o contrário.
// - "<modelo>#direto" (sem raciocinar antes) é medido à parte e também vale pelos dois caminhos.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { RAIZ, mediana } from './ambiente.mjs';
import { PROVEDORES_GRATIS } from '../pacotes/servidor/ia/provedores-gratis.ts';

const DIRETOS = new Set(PROVEDORES_GRATIS.map((p) => p.id));
const direto = (rota) => { const i = rota.indexOf('/'), provedor = rota.slice(0, i); return DIRETOS.has(provedor) ? `${provedor}:${rota.slice(i + 1)}` : null; };
const agrupar = (itens, chave) => { const m = new Map(); for (const x of itens) { const k = chave(x); if (k !== null) m.set(k, [...(m.get(k) ?? []), x]); } return m; };

function maisNovos(rodadas) {
  const todos = rodadas.flatMap((j) => j.resultados.map((r) => ({ ...r, dia: j.em.slice(0, 10) })));
  return [...agrupar(todos, (r) => `${r.modelo}\n${r.categoria}`).values()].flatMap((rs) => {
    const ultimo = rs.map((r) => r.dia).sort().at(-1);
    return rs.filter((r) => r.dia === ultimo);
  });
}

export function juntarRodadas(rodadas) {
  const resultados = maisNovos(rodadas);
  // por onde cada nome respondeu: "nvidia:a/b" é sempre "nvidia/a/b"; nome do FreeLLMAPI, o que o x-routed-via contou
  const rotasDe = new Map([...agrupar(resultados, (r) => r.modelo)].map(([id, rs]) => [id, [...new Set(id.includes(':') ? [id.replace(':', '/')] : rs.flatMap((r) => (r.via ? [r.via] : [])))]]));
  const unica = (id) => { const rotas = rotasDe.get(id); return rotas.length === 1 ? rotas[0] : null; };
  const porRota = agrupar(resultados, (r) => unica(r.modelo));

  const nomes = new Map([...rotasDe.keys()].map((id) => [id, unica(id)]));
  for (const rota of porRota.keys()) { const id = direto(rota); if (id && !nomes.has(id)) nomes.set(id, rota); }
  for (const [id, rota] of [...nomes]) if (rota && porRota.has(`${rota}#direto`)) nomes.set(`${id}#direto`, `${rota}#direto`);

  const modelos = Object.fromEntries([...nomes].map(([id, rota]) => {
    const rs = rota ? porRota.get(rota) : resultados.filter((r) => r.modelo === id);
    const categorias = Object.fromEntries([...agrupar(rs, (r) => r.categoria)].map(([c, x]) => {
      const respondidas = x.filter((r) => !r.erro);
      return [c, { acertos: respondidas.filter((r) => r.ok).length, respondidas: respondidas.length, semResposta: x.length - respondidas.length, ms: mediana(respondidas.map((r) => r.ms)) }];
    }));
    return [id, { via: rota ? [rota.replace(/#direto$/, '')] : rotasDe.get(id), categorias }];
  }));
  return { em: rodadas.map((j) => j.em).sort().at(-1) ?? null, modelos };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const arquivos = process.argv.slice(2);
  if (!arquivos.length) { console.error('Diga quais rodadas juntar.'); process.exit(1); }
  const medicoes = juntarRodadas(arquivos.map((a) => JSON.parse(readFileSync(a, 'utf8'))));
  const saida = path.join(RAIZ, 'pacotes', 'servidor', 'ia', 'medicoes.json');
  writeFileSync(saida, `${JSON.stringify(medicoes, null, 1)}\n`);
  console.log(`${Object.keys(medicoes.modelos).length} modelos em ${path.relative(process.cwd(), saida)} (rodada de ${medicoes.em})`);
}
