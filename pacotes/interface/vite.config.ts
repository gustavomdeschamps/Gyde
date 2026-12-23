// Build da interface do Gyde. `npm run build` gera pacotes/interface/dist (o que o servidor entrega).
// `npm run dev:web` abre um servidor de desenvolvimento que repassa a API para o Gyde em http://127.0.0.1:3210.
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import path from 'node:path';

const raiz = import.meta.dirname;
const servidor = `http://127.0.0.1:${process.env.PORT || 3210}`;

// O CSS do Temml (fórmulas) traz uma fonte com aviso de uso não comercial gravado no arquivo: ela não vai no app.
const FONTE_DO_TEMML = /@font-face\s*\{[^}]*Temml\.woff2[^}]*\}/;
const temmlSemFonte = {
  name: 'temml-sem-fonte',
  enforce: 'pre' as const,
  transform(css: string, id: string) {
    if (!id.includes('Temml-Local.css')) return;
    if (!FONTE_DO_TEMML.test(css)) throw new Error('O CSS do Temml mudou: confira se a fonte dele continua de fora.');
    return css.replace(FONTE_DO_TEMML, '');
  },
};

export default defineConfig({
  root: raiz,
  plugins: [temmlSemFonte, svelte({ configFile: path.join(raiz, 'svelte.config.js') })],
  resolve: { alias: { $contratos: path.join(raiz, '..', 'compartilhado', 'contratos.ts') } },
  build: { outDir: path.join(raiz, 'dist'), emptyOutDir: true, target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 1500 },
  server: { port: 5173, proxy: { '/api': servidor, '/images': servidor } },
});
