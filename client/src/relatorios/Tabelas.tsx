import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronsUpDown, GripVertical, Plus, Rows3, X } from "lucide-react";
import { PaginacaoTerrano } from "@/components/PaginacaoTerrano";
import { GraficoRelatorio } from "./GraficoRelatorio";
import { apresentarGrafico } from "./graficos";
import { arrastavel } from "./Campos";
import {
  porLinha,
  campo,
  resumoFiltro,
  criterios,
  contextoPeriodo,
  horarioFazenda,
  porFonte,
  titulo,
  tituloComUnidade,
  valor,
  type Catalogo,
  type Definicao,
  type Tabela,
  type Secao,
} from "./dados";

function Totais({ t, s, c }: { t?: Tabela; s: Secao; c: Catalogo }) {
  if (!t?.somas?.length) return null;
  return (
    <p className="cr-nota">
      Total do período, contando cada animal uma vez ·{" "}
      {t.somas
        .map(({ indice, valor: n }) => {
          const col = s.colunas[indice];
          return titulo(c, col) + " " + valor(n, campo(c, col), col);
        })
        .join(" · ")}
    </p>
  );
}
function Notas({ avisos }: { avisos: string[] }) {
  const [aberta, mostrar] = useState(false);
  return avisos.length ? (
    <div className="cr-notas">
      <button aria-expanded={aberta} onClick={() => mostrar(!aberta)}>
        {avisos.length} {avisos.length === 1 ? "nota" : "notas"} sobre os dados <ChevronDown />
      </button>
      {aberta && (
        <ul>
          {avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}
    </div>
  ) : null;
}
export function Tabelas({
  c,
  d,
  tabelas,
  carregando,
  editor,
  emitido,
  paginas,
  tamanho,
  ir,
  ajustarTamanho,
  mover,
  configurar,
  grafico,
  alterar,
}: {
  c: Catalogo;
  d: Definicao;
  tabelas: Tabela[];
  carregando: boolean;
  editor: boolean;
  emitido: boolean;
  paginas: number[];
  tamanho: number;
  ir: (i: number, p: number) => void;
  ajustarTamanho: (t: number) => void;
  mover: (i: number, de: number, para?: number) => void;
  grafico: (i: number, j?: number) => void;
  configurar: (i: number, j: number) => void;
  alterar: (i: number, s: Secao) => void;
}) {
  return (
    <>
      {c.sitios.flatMap((sitio, n) =>
        d.secoes.map((s, i) => {
          const f = porFonte(c, s.fonte),
            indice = n * d.secoes.length + i,
            t = tabelas[indice],
            pagina = paginas[indice] ?? 1;
          if (n > 0 && tabelas[i]?.fazenda) return null;
          const campos = s.colunas.map((col) => campo(c, col));
          const alinhamento = s.colunas.map((col, j) =>
            col.agregacao === "contagem" || campos[j].tipo === "numero" ? "cr-numero" : undefined,
          );
          const linhas = emitido ? t?.linhas.slice((pagina - 1) * tamanho, pagina * tamanho) : t?.linhas;
          const cabecalho = (j: number) => {
            if (editor) return configurar(i, j);
            const atual = s.ordem?.indice === j ? s.ordem.direcao : undefined;
            alterar(i, {
              ...s,
              ordem: atual === "desc" ? undefined : { indice: j, direcao: atual === "asc" ? "desc" : "asc" },
            });
          };
          return (
            <section className="cr-tabela" key={sitio.id + "-" + i} data-tabela={indice}>
              {s.filtros.length > 0 && (
                <div className="cr-chips">
                  {s.filtros.map((x, j) => (
                    <button
                      key={j}
                      disabled={emitido}
                      onClick={() => alterar(i, { ...s, filtros: s.filtros.filter((_, k) => j !== k) })}
                    >
                      {resumoFiltro(c, s, x)}
                      {!emitido && <X />}
                    </button>
                  ))}
                </div>
              )}
              <Notas avisos={t?.avisos ?? []} />
              <div className="cr-linha">
                <span>
                  <Rows3 />
                  {t?.fazenda ? "Toda a fazenda · " : c.sitios.length > 1 ? sitio.nome + " · " : ""}
                  {d.secoes.length > 1 ? "Seção " + (i + 1) + " · " : ""}
                  {porLinha(f)}
                </span>
                <span>
                  {t && (
                    <span>
                      {t.total.toLocaleString("pt-BR")} {t.total === 1 ? "registro" : "registros"}
                    </span>
                  )}
                  {editor && (s.graficos?.length ?? 0) < 4 && (
                    <button className="cr-novo-grafico" aria-label="Adicionar gráfico" onClick={() => grafico(i)}>
                      <Plus /> Gráfico
                    </button>
                  )}
                </span>
              </div>
              {s.graficos?.map((g, j) => {
                const dados = t?.graficos?.[j];
                return (
                  <GraficoRelatorio
                    key={j}
                    g={apresentarGrafico(c, s, g, dados ?? { semEixo: 0, pontos: [] })}
                    pendente={!t}
                    editar={editor ? () => grafico(i, j) : undefined}
                  />
                );
              })}
              <div className="cr-scroll" tabIndex={0} aria-label={"Tabela de " + f.nome}>
                <table aria-busy={carregando}>
                  <thead>
                    <tr>
                      {s.colunas.map((col, j) => {
                        const ord = s.ordem?.indice === j ? s.ordem.direcao : undefined;
                        const Ordenar =
                          ord === "asc"
                            ? ArrowUp
                            : ord === "desc"
                              ? ArrowDown
                              : editor
                                ? ChevronDown
                                : ChevronsUpDown;
                        return (
                          <th
                            scope="col"
                            key={j}
                            className={alinhamento[j]}
                            aria-sort={ord === "asc" ? "ascending" : ord === "desc" ? "descending" : undefined}
                            {...(editor ? arrastavel(j, (de, para) => mover(i, de, para), i) : {})}
                          >
                            <button
                              disabled={emitido}
                              title={porFonte(c, col.fonte).nome + " · " + (campos[j].ajuda ?? campos[j].nome)}
                              onClick={() => cabecalho(j)}
                            >
                              {editor && <GripVertical />}
                              {titulo(c, col)}
                              {!emitido && <Ordenar />}
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {linhas?.map((r, k) => (
                      <tr key={k}>
                        {s.colunas.map((col, j) => (
                          <td key={j} className={alinhamento[j]}>
                            {valor(r[j], campos[j], col)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Totais t={t} s={s} c={c} />
              {t?.total === 0 && (
                <p className="cr-nota">Nenhum registro neste recorte. Confira os filtros e o período.</p>
              )}
              {t && t.total > 5 && (
                <PaginacaoTerrano
                  className="cr-paginacao"
                  pagina={pagina}
                  totalPaginas={Math.ceil(t.total / tamanho)}
                  total={t.total}
                  porPagina={tamanho}
                  rotulo={"Página de " + f.nome}
                  onPagina={(p) => ir(indice, p)}
                  onPorPagina={ajustarTamanho}
                  compacta
                  ocultarControlesPaginaUnica
                />
              )}
            </section>
          );
        }),
      )}
    </>
  );
}
// Uma tabela de 100 colunas em A4 deixa poucos milímetros por valor.
// Nos blocos seguintes repita a primeira coluna e o número da linha.
function blocosDeImpressao(s: Secao) {
  const indices = s.colunas.map((_, i) => i);
  if (indices.length <= 9) return [indices];
  const blocos: number[][] = [];
  for (let inicio = 1; inicio < indices.length; inicio += 8)
    blocos.push([0, ...indices.slice(inicio, inicio + 8)]);
  return blocos;
}
export function Impressao({
  c,
  d,
  tabelas,
  criadoEm,
}: {
  c: Catalogo;
  d: Definicao;
  tabelas: Tabela[];
  criadoEm: string;
}) {
  return (
    <article className="cr-papel">
      <h1>{d.nome}</h1>
      <p>
        {tabelas.every((t) => t.fazenda) ? "Toda a fazenda" : c.sitios[0].nome} · {contextoPeriodo(c, d)} ·{" "}
        {horarioFazenda.format(new Date(criadoEm))}
      </p>
      {d.secoes.map((s, i) => (
        <div key={i}>
          <h2>
            {tabelas[i].fazenda ? "Toda a fazenda · " : ""}
            {porFonte(c, s.fonte).linha}
          </h2>
          {criterios(c, d, s, tabelas[i]).map((a) => (
            <p key={a}>{a}</p>
          ))}
          {s.graficos?.map((g, j) => {
            const dados = tabelas[i].graficos?.[j];
            return dados && <GraficoRelatorio imprimir key={j} g={apresentarGrafico(c, s, g, dados)} />;
          })}
          {blocosDeImpressao(s).map((indices, bloco, blocos) => {
            const colunas = indices.map((j) => ({ j, col: s.colunas[j], k: campo(c, s.colunas[j]) }));
            const dividida = blocos.length > 1;
            return (
              <table key={bloco}>
                {dividida && (
                  <caption>
                    Parte {bloco + 1} de {blocos.length} · {porFonte(c, s.fonte).nome}
                  </caption>
                )}
                <thead>
                  <tr>
                    {dividida && <th scope="col">Linha</th>}
                    {colunas.map(({ j, col }) => (
                      <th scope="col" key={j}>
                        {tituloComUnidade(c, col)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tabelas[i].linhas.map((l, n) => (
                    <tr key={n}>
                      {dividida && <th scope="row">{n + 1}</th>}
                      {colunas.map(({ j, k, col }) => (
                        <td key={j}>{valor(l[j], k, col)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          })}
          <Totais t={tabelas[i]} s={s} c={c} />
        </div>
      ))}
    </article>
  );
}
