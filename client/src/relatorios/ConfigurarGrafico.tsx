import { useState } from "react";
import { ChartArea, ChartColumn, ChartLine, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModalTerrano } from "@/components/ModalTerrano";
import { porFonte, tituloComUnidade, type Catalogo, type Grafico, type Secao } from "./dados";
import { calculos, coresGraficos, intervalos, tipoColuna } from "./graficos";

const tipos = [
  ["linha", "Linha", ChartLine],
  ["coluna", "Colunas", ChartColumn],
  ["area", "Área", ChartArea],
] as const;

function padrao(c: Catalogo, s: Secao): Grafico {
  const tipos = s.colunas.map((_, i) => tipoColuna(c, s, i));
  const data = tipos.indexOf("data");
  const eixo =
    data >= 0
      ? data
      : Math.max(
          0,
          tipos.findIndex((t) => t !== "numero"),
        );
  const valor = tipos.findIndex((t, i) => t === "numero" && i !== eixo);
  return {
    tipo: data >= 0 ? "linha" : "coluna",
    eixo,
    valores: [valor < 0 ? eixo : valor],
    calculo: valor < 0 ? "contagem" : "soma",
  };
}

export function ConfigurarGrafico({
  c,
  s,
  indice,
  fechar,
  aplicar,
}: {
  c: Catalogo;
  s: Secao;
  indice?: number;
  fechar: () => void;
  aplicar: (s: Secao) => void;
}) {
  const graficos = s.graficos ?? [];
  const [g, definir] = useState<Grafico>(() => (indice === undefined ? padrao(c, s) : graficos[indice]));
  const data = tipoColuna(c, s, g.eixo) === "data";
  const nomes = s.colunas.map((col) => tituloComUnidade(c, col));
  const opcoes = nomes.map((nome, i) => ({
    i,
    nome:
      nomes.indexOf(nome) === nomes.lastIndexOf(nome)
        ? nome
        : nome + " · " + porFonte(c, s.colunas[i].fonte).nome + " (" + (i + 1) + ")",
    numero: tipoColuna(c, s, i) === "numero",
  }));
  const numericas = (eixo: number) => opcoes.filter((o) => o.numero && o.i !== eixo);
  const elegiveis = g.calculo === "contagem" ? opcoes : numericas(g.eixo);
  function mudar(eixo: number, calculo: Grafico["calculo"]) {
    const op = numericas(eixo);
    if (!op.length) calculo = "contagem";
    const manter = g.valores.filter((i) => calculo === "contagem" || op.some((o) => o.i === i));
    definir({ ...g, eixo, calculo, valores: manter.length ? manter : [calculo === "contagem" ? eixo : op[0].i] });
  }
  function salvar() {
    const novo = {
      ...g,
      titulo: g.titulo?.trim() || undefined,
      intervalo: data ? (g.intervalo ?? "dia") : undefined,
    };
    aplicar({
      ...s,
      graficos: indice === undefined ? [...graficos, novo] : graficos.map((x, i) => (i === indice ? novo : x)),
    });
  }
  return (
    <ModalTerrano
      titulo={indice === undefined ? "Adicionar gráfico" : "Editar gráfico"}
      icone={ChartLine}
      className="cr-janela"
      onFechar={fechar}
      rodape={
        <>
          <Button variant="outline" onClick={fechar}>
            Cancelar
          </Button>
          <Button disabled={!g.valores.length} onClick={salvar}>
            Aplicar gráfico
          </Button>
        </>
      }
    >
      <div className="cr-form">
        <label>
          Título do gráfico (opcional)
          <input
            value={g.titulo ?? ""}
            onChange={(e) => definir({ ...g, titulo: e.target.value })}
            maxLength={100}
            placeholder="Automático a partir dos campos"
          />
        </label>
        <div className="cr-tipos" role="group" aria-label="Tipo de gráfico">
          {tipos.map(([tipo, nome, Icone]) => (
            <Button
              key={tipo}
              variant={g.tipo === tipo ? "default" : "outline"}
              aria-pressed={g.tipo === tipo}
              onClick={() => definir({ ...g, tipo })}
            >
              <Icone />
              {nome}
            </Button>
          ))}
        </div>
        <div className={data ? "cr-dupla" : undefined}>
          <label>
            Eixo horizontal
            <select value={g.eixo} onChange={(e) => mudar(+e.target.value, g.calculo)}>
              {opcoes.map(({ nome, i }) => (
                <option key={i} value={i}>
                  {nome}
                </option>
              ))}
            </select>
          </label>
          {data && (
            <label>
              Agrupar por
              <select
                value={g.intervalo ?? "dia"}
                onChange={(e) => definir({ ...g, intervalo: e.target.value as Grafico["intervalo"] })}
              >
                {Object.entries(intervalos).map(([k, nome]) => (
                  <option key={k} value={k}>
                    {nome}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <label>
          Cálculo
          <select
            aria-label="Cálculo"
            value={g.calculo}
            onChange={(e) => mudar(g.eixo, e.target.value as Grafico["calculo"])}
          >
            {Object.entries(calculos).map(([k, nome]) => (
              <option key={k} value={k} disabled={k !== "contagem" && !numericas(g.eixo).length}>
                {nome}
              </option>
            ))}
          </select>
          {!numericas(g.eixo).length && (
            <small>Adicione uma coluna numérica além do eixo para usar outros cálculos.</small>
          )}
        </label>
        <fieldset className="cr-medidas">
          <legend>
            Valores <small>· Escolha de 1 a 4 campos</small>
          </legend>
          <div>
            {elegiveis.map(({ i, nome }) => {
              const pos = g.valores.indexOf(i);
              return (
                <label key={i} className="cr-check">
                  <input
                    type="checkbox"
                    checked={pos !== -1}
                    disabled={pos === -1 && g.valores.length >= 4}
                    style={{ accentColor: coresGraficos[pos] }}
                    onChange={() =>
                      definir({ ...g, valores: pos === -1 ? [...g.valores, i] : g.valores.filter((x) => x !== i) })
                    }
                  />
                  {nome}
                </label>
              );
            })}
          </div>
        </fieldset>
        <small>
          {g.calculo === "contagem"
            ? "Conta os valores preenchidos em cada grupo. "
            : "Valores em branco ficam fora do cálculo. "}
          O gráfico usa todas as páginas desta tabela com os filtros aplicados.
        </small>
        {indice !== undefined && (
          <Button
            className="text-destructive"
            variant="ghost"
            onClick={() =>
              aplicar({
                ...s,
                graficos: graficos.length > 1 ? graficos.filter((_, i) => i !== indice) : undefined,
              })
            }
          >
            <Trash2 /> Remover gráfico
          </Button>
        )}
      </div>
    </ModalTerrano>
  );
}
