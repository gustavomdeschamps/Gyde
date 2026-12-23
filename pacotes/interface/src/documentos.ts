// Documento do Word, Excel ou PowerPoint anexado na conversa: vira texto, como o PDF. A leitura fica em office.ts.
import type { TextoDoOffice } from './office.ts';
import type { PedidoDeLeitura, RespostaDaLeitura } from './documentos-leitor.ts';

const PRAZO = 20_000; // arquivo feito para travar: depois disso a leitura é encerrada
/** Os formatos novos e também os antigos, para explicar como salvar no novo. */
export const EXTENSOES_OFFICE = ['docx', 'xlsx', 'pptx', 'docm', 'dotx', 'xlsm', 'xltx', 'pptm', 'ppsx', 'potx', 'doc', 'xls', 'xlsb', 'ppt', 'pps'];
export const ehOffice = (nome: string): boolean => EXTENSOES_OFFICE.includes(nome.split('.').pop()!.toLowerCase());

export async function lerDocumento(arquivo: File): Promise<{ text: string; sub: string }> {
  const bytes = await arquivo.arrayBuffer().catch(() => { throw new Error(`Não consegui abrir ${arquivo.name}. Se ele estiver aberto em outro programa, feche e tente de novo.`); });
  const { tipo, texto, partes } = await lerNoWorker({ bytes, nome: arquivo.name });
  const conta = tipo === 'Excel' ? ` · ${partes} planilha${partes === 1 ? '' : 's'}` : tipo === 'PowerPoint' ? ` · ${partes} slide${partes === 1 ? '' : 's'}` : '';
  return { text: texto, sub: tipo + conta };
}

function lerNoWorker(pedido: PedidoDeLeitura): Promise<TextoDoOffice> {
  const leitor = new Worker(new URL('./documentos-leitor.ts', import.meta.url), { type: 'module' });
  return new Promise<TextoDoOffice>((resolve, reject) => {
    const falhar = (frase: string) => reject(new Error(frase));
    setTimeout(() => falhar(`${pedido.nome} demorou demais para abrir. Divida em arquivos menores e anexe de novo.`), PRAZO);
    leitor.onerror = () => falhar(`Não consegui ler ${pedido.nome}. Tente salvar o arquivo de novo e anexar.`);
    leitor.onmessage = (e: MessageEvent<RespostaDaLeitura>) => { if ('lido' in e.data) resolve(e.data.lido); else falhar(e.data.erro); };
    leitor.postMessage(pedido, [pedido.bytes]);
  }).finally(() => leitor.terminate());
}
