// Worker: abre o arquivo do Word, Excel ou PowerPoint fora da tela, para um arquivo grande não travar o app.
import { lerOffice, type TextoDoOffice } from './office.ts';

export interface PedidoDeLeitura { bytes: ArrayBuffer; nome: string }
export type RespostaDaLeitura = { lido: TextoDoOffice } | { erro: string };

self.onmessage = (e: MessageEvent<PedidoDeLeitura>) => {
  let resposta: RespostaDaLeitura;
  try { resposta = { lido: lerOffice(new Uint8Array(e.data.bytes), e.data.nome) }; } catch (erro) { resposta = { erro: erro instanceof Error ? erro.message : String(erro) }; }
  self.postMessage(resposta);
};
