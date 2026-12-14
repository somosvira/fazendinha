/* Texto da resposta da IA com uma formatação leve e segura (sem HTML vindo do
 * modelo): parágrafos, listas numeradas ("1. ") e com marcador ("- "), e
 * **negrito**. No item de lista, o que vem antes de " — ", " - " ou ": " (o
 * brinco, o produto, a conta) fica em destaque e um valor curto vai à direita,
 * para achar cada um de relance. */

import { Fragment, type CSSProperties, type ReactNode } from "react";

type Bloco =
  | { tipo: "paragrafo"; linhas: string[] }
  | { tipo: "numerada"; inicio: number; itens: string[] }
  | { tipo: "marcadores"; itens: string[] };

const NUMERADO = /^\s*(\d{1,3})[.)]\s+(.+)$/;
const MARCADOR = /^\s*[-•*]\s+(.+)$/;
const TITULO = /^\s*#{1,6}\s+(.+)$/;

export function blocosDoTexto(texto: string): Bloco[] {
  const blocos: Bloco[] = [];
  for (const bruta of texto.replace(/\r\n?/g, "\n").split("\n")) {
    const linha = bruta.trimEnd();
    const ultimo = blocos.at(-1);
    if (!linha.trim()) { if (ultimo?.tipo === "paragrafo") blocos.push({ tipo: "paragrafo", linhas: [] }); continue; }
    const numero = NUMERADO.exec(linha);
    if (numero) {
      if (ultimo?.tipo === "numerada") ultimo.itens.push(numero[2]);
      else blocos.push({ tipo: "numerada", inicio: Number(numero[1]), itens: [numero[2]] });
      continue;
    }
    const marcador = MARCADOR.exec(linha);
    if (marcador) {
      if (ultimo?.tipo === "marcadores") ultimo.itens.push(marcador[1]);
      else blocos.push({ tipo: "marcadores", itens: [marcador[1]] });
      continue;
    }
    const texto = TITULO.exec(linha)?.[1] ?? linha.trim();
    // Linha solta logo depois de um item continua esse item (resposta quebrada em duas linhas).
    if ((ultimo?.tipo === "numerada" || ultimo?.tipo === "marcadores") && /^\s{2,}/.test(bruta)) { ultimo.itens[ultimo.itens.length - 1] += ` ${texto}`; continue; }
    if (ultimo?.tipo === "paragrafo") ultimo.linhas.push(texto);
    else blocos.push({ tipo: "paragrafo", linhas: [texto] });
  }
  return blocos.filter((b) => b.tipo !== "paragrafo" || b.linhas.length > 0);
}

/** **negrito** vira destaque; asteriscos soltos somem. */
function comNegrito(texto: string): ReactNode {
  const partes = texto.split(/\*\*(.+?)\*\*/g);
  return partes.map((parte, i) => i % 2 ? <strong key={i}>{parte}</strong> : <Fragment key={i}>{parte.replace(/\*+/g, "")}</Fragment>);
}

/** Texto sem marcações, para títulos de uma linha (resumo da resposta). */
export function textoSemMarcacao(texto: string): string {
  return texto.replace(/\*\*(.+?)\*\*/g, "$1").replace(/^\s*(#{1,6}|[-•*]|\d{1,3}[.)])\s+/, "").replace(/\*+/g, "");
}

function Item({ texto }: { texto: string }) {
  if (texto.trimStart().startsWith("**")) return <>{comNegrito(texto)}</>;
  const separador = /^(.{1,60}?)(\s[—–-]\s|:\s)(.+)$/.exec(texto);
  if (!separador) return <>{comNegrito(texto)}</>;
  // Resto curto é um valor (15 L/dia, R$ 300,00): vai alinhado à direita, como nas listas de dados.
  if (separador[3].length <= 24) return <><strong>{separador[1]}</strong><span className="resposta-texto-item-valor">{comNegrito(separador[3])}</span></>;
  return <><strong>{separador[1]}</strong><span className="resposta-texto-item-resto">{separador[2].trim() === ":" ? " " : " — "}{comNegrito(separador[3])}</span></>;
}

export function TextoResposta({ texto }: { texto: string }) {
  return <div className="resposta-texto-formatado">
    {blocosDoTexto(texto).map((bloco, i) => {
      if (bloco.tipo === "paragrafo") return <p key={i}>{bloco.linhas.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{comNegrito(l)}</Fragment>)}</p>;
      if (bloco.tipo === "numerada") return <ol key={i} start={bloco.inicio} style={{ "--inicio": bloco.inicio } as CSSProperties}>{bloco.itens.map((item, j) => <li key={j}><Item texto={item} /></li>)}</ol>;
      return <ul key={i}>{bloco.itens.map((item, j) => <li key={j}><Item texto={item} /></li>)}</ul>;
    })}
  </div>;
}
