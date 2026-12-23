// No Excel, data e hora são números (dias desde 1900 ou 1904); só o formato da célula diz que é uma data.
const PRONTOS: Record<string, string> = { 14: 'd/m/y', 15: 'd-m-y', 16: 'd-m', 17: 'm-y', 18: 'h:m', 19: 'h:m:s', 20: 'h:m', 21: 'h:m:s', 22: 'd/m/y h:m', 45: 'm:s', 46: '[h]:m:s', 47: 'm:s' };
const DIA = 86_400;
const ULTIMO_DIA = 2_958_466; // depois de 31/12/9999

/** A data em AAAA-MM-DD, a hora em HH:MM ou os dois; undefined se o formato não for de data. */
export function dataDoExcel(valor: number, formato: string, de1904: boolean): string | undefined {
  const codigo = /^\d+$/.test(formato) ? PRONTOS[formato] ?? '' : formato;
  const horasSomadas = /\[h+\]/i.test(codigo); // [h] passa de 24: é duração
  const letras = codigo.replace(/"[^"]*"|\[[^\]]*\]|[\\_*]./g, '').split(';')[0]!; // sem os textos, as cores e o idioma do formato
  if (!(horasSomadas || /[dmyhs]/i.test(letras)) || valor < 0 || valor >= ULTIMO_DIA) return undefined;
  const segundos = Math.round(valor * DIA), dois = (n: number) => String(n).padStart(2, '0');
  const relogio = (total: number) => `${dois(Math.floor(total / 3600))}:${dois(Math.floor(total / 60) % 60)}${total % 60 ? `:${dois(total % 60)}` : ''}`;
  if (horasSomadas) return relogio(segundos);
  const hora = relogio(segundos % DIA);
  if (!/[dy]/i.test(letras) && /[hs]/i.test(letras)) return hora;
  const dias = Math.floor(segundos / DIA) + (!de1904 && valor < 60 ? 1 : 0); // o Excel conta um 29/02/1900 que não existiu
  const data = new Date((dias - (de1904 ? 24_107 : 25_569)) * DIA * 1000).toISOString().slice(0, 10);
  return segundos % DIA ? `${data} ${hora}` : data;
}
