import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  campo,
  operacoes,
  opcoesFiltro,
  titulo,
  valorDoFiltro,
  type Catalogo,
  type Definicao,
  type Filtro,
} from "./dados";

type FiltroDaSecao = Filtro & { i: number };

export function FiltrosRelatorio({ c, d, indice, filtros, atualizar }: {
  c: Catalogo;
  d: Definicao;
  indice: number;
  filtros: FiltroDaSecao[];
  atualizar: (filtros: FiltroDaSecao[]) => void;
}) {
  const modificar = (posicao: number, r: Partial<FiltroDaSecao>) =>
    atualizar(filtros.map((f, j) => (posicao === j ? { ...f, ...r } : f)));
  return (
    <>
      <p>Mostrar os registros que atendem a todos os critérios de cada seção.</p>
      {filtros.map((f, n) => {
        const col = d.secoes[f.i].colunas[f.indice],
          tipo = col.agregacao === "contagem" ? "numero" : campo(c, col).tipo,
          opcoes = opcoesFiltro(col);
        const escolha = opcoes && ["igual", "diferente"].includes(f.op);
        return (
          <div key={n} className="cr-filtro">
            <select
              aria-label="Campo"
              value={f.i + ":" + f.indice}
              onChange={(e) => {
                const [i, j] = e.target.value.split(":").map(Number);
                modificar(n, { i, indice: j, op: "igual", valor: "" });
              }}
            >
              {d.secoes.flatMap((s, i) =>
                s.colunas.map((x, j) => (
                  <option key={i + ":" + j} value={i + ":" + j}>
                    {d.secoes.length > 1 ? "Seção " + (i + 1) + " · " : ""}
                    {titulo(c, x)}
                  </option>
                )),
              )}
            </select>
            <select
              aria-label="Condição"
              value={f.op}
              onChange={(e) => modificar(n, { op: e.target.value as Filtro["op"], valor: "" })}
            >
              {Object.entries(operacoes)
                .filter(
                  ([a]) =>
                    a === f.op ||
                    tipo !== "booleano" ||
                    ["igual", "diferente", "informado", "vazio"].includes(a),
                )
                .map(([a, t]) => (
                  <option key={a} value={a}>
                    {t}
                  </option>
                ))}
            </select>
            {f.op !== "informado" && f.op !== "vazio" ? (
              escolha && opcoes ? (
                <select
                  aria-label="Valor do filtro"
                  value={valorDoFiltro(tipo, f)}
                  onChange={(e) => modificar(n, { valor: e.target.value })}
                >
                  <option value="">Escolha</option>
                  {f.valor && !Object.hasOwn(opcoes, f.valor) && <option value={valorDoFiltro(tipo, f)}>{f.valor}</option>}
                  {Object.entries(opcoes).map(([codigo, rotulo]) => (
                    <option key={codigo} value={codigo}>
                      {rotulo}
                    </option>
                  ))}
                </select>
              ) : tipo === "booleano" && f.op !== "contem" ? (
                <select
                  aria-label="Valor do filtro"
                  value={valorDoFiltro(tipo, f)}
                  onChange={(e) => modificar(n, { valor: e.target.value })}
                >
                  <option value="">Escolha</option>
                  <option>Sim</option>
                  <option>Não</option>
                </select>
              ) : (
                <input
                  aria-label="Valor do filtro"
                  type={tipo === "data" && f.op !== "contem" ? "date" : "text"}
                  inputMode={tipo === "numero" ? "decimal" : undefined}
                  maxLength={300}
                  placeholder="Valor do filtro"
                  value={valorDoFiltro(tipo, f)}
                  onChange={(e) => modificar(n, { valor: e.target.value })}
                />
              )
            ) : (
              <span />
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label="Remover filtro"
              onClick={() => atualizar(filtros.filter((_, i) => i !== n))}
            >
              <Trash2 />
            </Button>
          </div>
        );
      })}
      <div className="cr-intervalos">
        <Button
          variant="outline"
          onClick={() => atualizar([...filtros, { i: indice, indice: 0, op: "igual", valor: "" }])}
        >
          <Plus />
          Adicionar filtro
        </Button>
        {filtros.length > 0 && (
          <Button variant="ghost" onClick={() => atualizar([])}>
            Limpar todos
          </Button>
        )}
      </div>
    </>
  );
}
