import { useState, type ReactNode } from "react";
import {
  CalendarDays,
  Columns3,
  Trash2,
  Save,
  LockKeyhole,
  Users,
  ListFilter,
  Plus,
  ArrowUp,
  ArrowDown,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Table2,
  PanelsTopLeft,
  Rows3,
  Info,
  SquarePen,
  type LucideIcon,
} from "lucide-react";
import { ModalTerrano } from "@/components/ModalTerrano";
import { Button } from "@/components/ui/button";
import {
  agregacoes,
  campo,
  titulo,
  operacoes,
  opcoesFiltro,
  contextoPeriodo,
  periodo,
  porFonte,
  reorganizar,
  secao,
  type Agregacao,
  type Campo,
  type Catalogo,
  type Definicao,
  type Filtro,
  type Fonte,
  type Salvo,
  type Secao,
} from "./dados";

import { ConfigurarGrafico } from "./ConfigurarGrafico";
import { usadaEmGrafico } from "./graficos";
import type { FormatoArquivo } from "./exportacao";

export type Janela =
  | { tipo: "grafico"; i: number; j?: number }
  | { tipo: "salvar" | "periodo" | "excluir" | "emitir" | "sair" | "titulo" | "filtros" | "ampliar" | "linhas" }
  | { tipo: "info" | "vinculo"; fonte: Fonte; campo: Campo }
  | { tipo: "coluna"; i: number; j: number };
type Props = {
  c: Catalogo;
  d: Definicao;
  salvo?: Salvo;
  janela: Janela;
  indice: number;
  ocupado: boolean;
  erro: string;
  fechar: () => void;
  alterar: (d: Definicao) => void;
  selecionar: (f: Fonte, k: Campo) => void;
  adicionar: (s: Secao) => void;
  salvar: (d: Definicao, compartilhar: boolean, copia: boolean) => void;
  excluir: () => void;
  emitir: (formato?: FormatoArquivo) => void;
  sair: () => void;
  abrangencia: string;
  ampliada: ReactNode;
};
export function Janelas({
  c,
  d,
  salvo,
  janela: w,
  indice,
  ocupado,
  erro,
  fechar,
  alterar,
  selecionar,
  adicionar,
  salvar,
  excluir,
  emitir,
  sair,
  ampliada,
  abrangencia,
}: Props) {
  const [def, D] = useState(d),
    [copia, C] = useState(!salvo?.proprio),
    [share, S] = useState(!!(salvo?.proprio && salvo.compartilhado));
  const [nome, N] = useState(
    d.nome === "Relatório sem título"
      ? ""
      : w.tipo === "salvar" && !salvo?.proprio && d.modelo
        ? (d.nome + " · Minha versão").slice(0, 120)
        : d.nome,
  );
  const [msg, M] = useState("");
  const [filtros, F] = useState(d.secoes.flatMap((s, i) => s.filtros.map((f) => ({ ...f, i }))));
  const [pos, P] = useState(w.tipo === "coluna" ? w.j : 0);
  const aplicar = (r: Definicao) => {
    alterar(r);
    fechar();
  };
  const alterarSecao = (i: number, s: Secao) => D({ ...def, secoes: def.secoes.map((x, j) => (i === j ? s : x)) });
  function modal(
    t: string,
    icone: LucideIcon,
    corpo: ReactNode,
    botao?: string,
    acao?: () => void,
    perigo = false,
  ) {
    return (
      <ModalTerrano
        aberto
        titulo={t}
        icone={icone}
        largura={w.tipo === "ampliar" ? "maxima" : w.tipo === "filtros" ? "ampla" : "padrao"}
        className="cr-janela"
        bloqueado={ocupado}
        onFechar={fechar}
        rodape={
          <>
            <Button variant="outline" disabled={ocupado} onClick={fechar}>
              {botao ? "Cancelar" : "Voltar"}
            </Button>
            {botao && (
              <Button variant={perigo ? "destructive" : "default"} disabled={ocupado} onClick={acao}>
                {ocupado ? "Aguarde…" : botao}
              </Button>
            )}
          </>
        }
      >
        <div className="cr-form">
          {corpo}
          {(msg || erro) && <p role="alert">{msg || erro}</p>}
        </div>
      </ModalTerrano>
    );
  }
  const nomeCampo = (
    <label>
      Nome do relatório
      <input
        autoFocus
        aria-label="Nome do relatório"
        value={nome}
        maxLength={120}
        onChange={(e) => {
          N(e.target.value);
          M("");
        }}
      />
    </label>
  );
  switch (w.tipo) {
    case "grafico":
      return (
        <ConfigurarGrafico
          c={c}
          s={d.secoes[w.i]}
          indice={w.j}
          fechar={fechar}
          aplicar={(s) => aplicar({ ...d, secoes: d.secoes.map((x, i) => (i === w.i ? s : x)) })}
        />
      );
    case "sair":
      return modal(
        "Sair da edição?",
        SquarePen,
        <p>Há alterações que ainda não foram salvas. Para mantê-las, volte à edição e salve o modelo.</p>,
        "Descartar alterações",
        sair,
        true,
      );
    case "excluir":
      return modal(
        "Excluir modelo?",
        Trash2,
        <p>O modelo “{d.nome}” deixará de estar disponível. As emissões já geradas continuarão no histórico.</p>,
        "Excluir modelo",
        excluir,
        true,
      );
    case "emitir":
      return modal(
        "Gerar relatório",
        FileCheck2,
        <>
          <h3>{d.nome}</h3>
          <p>
            {abrangencia} · {contextoPeriodo(c, d)}
          </p>
          <p>Escolha um formato para baixar. O relatório completo ficará salvo em Emissões.</p>
          <div className="cr-formatos">
            {(
              [
                ["xlsx", "Excel editável", "Tabelas e gráficos editáveis (.xlsx)", FileSpreadsheet],
                ["pdf", "PDF", "Relatório pronto para imprimir (.pdf)", FileText],
                ["csv", "CSV", "Somente os dados das tabelas (.csv)", Table2],
              ] as const
            ).map(([id, nome, descricao, Icone]) => (
              <button key={id} className="cr-opcao" disabled={ocupado} onClick={() => emitir(id)}>
                <Icone />
                <span>
                  <b>{nome}</b>
                  <small>{descricao}</small>
                </span>
              </button>
            ))}
          </div>
        </>,
        "Guardar em Emissões",
        () => emitir(),
      );
    case "titulo":
      return modal("Título do relatório", SquarePen, nomeCampo, "Aplicar", () =>
        nome.trim() ? aplicar({ ...d, nome: nome.trim() }) : M("Informe um título."),
      );
    case "salvar":
      return modal(
        "Salvar modelo",
        Save,
        <>
          {nomeCampo}
          <label>
            Para que serve? (opcional)
            <input
              value={def.descricao}
              placeholder="Qual decisão este relatório ajuda a tomar?"
              maxLength={360}
              onChange={(e) => D({ ...def, descricao: e.target.value })}
            />
          </label>
          {salvo?.proprio && (
            <label className="cr-check">
              <input
                type="checkbox"
                checked={copia}
                onChange={(e) => {
                  C(e.target.checked);
                  S(e.target.checked ? false : salvo.compartilhado);
                  N(e.target.checked ? (d.nome + " · Cópia").slice(0, 120) : d.nome);
                }}
              />
              Salvar como nova cópia
            </label>
          )}
          <h3>Quem pode usar o modelo?</h3>
          <button className="cr-opcao" aria-pressed={!share} onClick={() => S(false)}>
            <LockKeyhole />
            <span>
              <b>Somente eu</b>
              <small>Disponível em Meus relatórios.</small>
            </span>
          </button>
          <button className="cr-opcao" aria-pressed={share} onClick={() => S(true)}>
            <Users />
            <span>
              <b>Compartilhar com o sítio</b>
              <small>{c.sitios[0].nome} · Cada pessoa acessa apenas os dados autorizados.</small>
            </span>
          </button>
          <small>
            O modelo guarda a configuração e consulta os dados novamente ao abrir. O compartilhamento inclui o
            título, a descrição e os filtros.
          </small>
        </>,
        "Salvar modelo",
        () => (nome.trim() ? salvar({ ...def, nome: nome.trim() }, share, copia) : M("Informe um nome.")),
      );
    case "periodo": {
      const abc = d.secoes.some((s) => s.fonte.includes("abc")) || d.modelo === 1027;
      const ha = d.modelo === 62 || d.secoes.some((s) => s.fonte.includes("arroba"));
      return modal(
        "Período da consulta",
        CalendarDays,
        <>
          <div className="cr-intervalos">
            {[7, 30, 90, 365].map((n) => (
              <Button
                key={n}
                variant={def.dias === n ? "default" : "outline"}
                onClick={() => D({ ...def, ...periodo(n) })}
              >
                {n} dias
              </Button>
            ))}
          </div>
          <div className="cr-dupla">
            {(["inicio", "fim"] as const).map((k) => (
              <label key={k}>
                {k === "inicio" ? "Início" : "Fim"}
                <input
                  type="date"
                  value={def[k]}
                  onChange={(e) => D({ ...def, dias: undefined, [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <small>
            {def.dias
              ? "Ao reabrir, o período acompanha a data de hoje."
              : "Estas datas ficam fixas ao salvar o modelo."}{" "}
            As fontes de cadastro podem refletir a situação atual.
          </small>
          {abc && (
            <div className="cr-dupla">
              {(["classeA", "classeB"] as const).map((k) => (
                <label key={k}>
                  Classe {k.slice(-1)} até (%)
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={def[k] ?? (k === "classeA" ? 80 : 95)}
                    onChange={(e) => D({ ...def, [k]: Number(e.target.value) })}
                  />
                </label>
              ))}
            </div>
          )}
          {ha && (c.propriedadeId == null ? (
            <small>Selecione um sítio para informar a área e calcular a produção por hectare.</small>
          ) : (
            <label>
              Área considerada (ha)
              <input
                type="number"
                min="0"
                step="any"
                value={def.areaHa ?? ""}
                onChange={(e) => D({ ...def, areaHa: e.target.value ? Number(e.target.value) : undefined })}
              />
            </label>
          ))}
        </>,
        "Aplicar período",
        () => {
          if (!def.inicio || !def.fim || def.inicio > def.fim) return M("Informe um período válido.");
          if (
            (def.classeA ?? 80) < 1 ||
            (def.classeA ?? 80) > 98 ||
            (def.classeB ?? 95) < 2 ||
            (def.classeB ?? 95) > 99
          )
            return M("Informe limites de 1 a 98% para A e de 2 a 99% para B.");
          if ((def.classeA ?? 80) >= (def.classeB ?? 95)) return M("O limite A deve ser menor que B.");
          if (def.areaHa != null && def.areaHa <= 0) return M("Informe uma área positiva.");
          aplicar(def);
        },
      );
    }
    case "ampliar":
      return modal(
        d.nome,
        Columns3,
        <>
          <p>
            {abrangencia} · {contextoPeriodo(c, d)}
          </p>
          {ampliada}
        </>,
      );
    case "linhas": {
      const s = d.secoes[indice],
        base = porFonte(c, s.fonte);
      const opcoes = c.fontes.filter(
        (f) => f.id === base.id || (base.porAnimal && f.porAnimal && s.colunas.some((x) => x.fonte === f.id)),
      );
      return modal(
        "O que aparece em cada linha?",
        Rows3,
        <>
          <p>
            Escolha o registro que organiza a tabela. Os outros históricos serão resumidos por animal. O último
            valor informado de cada campo pode vir de uma data diferente.
          </p>
          {opcoes.map((f) => (
            <button
              key={f.id}
              className="cr-opcao"
              aria-pressed={f.id === s.fonte}
              onClick={() => {
                if (f.id === base.id) return fechar();
                if (
                  s.filtros.some((regra) => {
                    const col = s.colunas[regra.indice];
                    return col.fonte === f.id && col.agregacao && col.agregacao !== "ultimo";
                  })
                )
                  return M("Remova o filtro sobre o cálculo antes de usar essa fonte como origem das linhas.");
                if (
                  s.colunas.some(
                    (col, j) =>
                      col.fonte === f.id && col.agregacao && col.agregacao !== "ultimo" && usadaEmGrafico(s, j),
                  )
                )
                  return M("Edite ou remova o gráfico que usa o cálculo desta fonte antes de mudar as linhas.");
                const novo = {
                  ...s,
                  fonte: f.id,
                  colunas: s.colunas.map((col) => ({
                    ...col,
                    agregacao: col.fonte === f.id ? undefined : (col.agregacao ?? ("ultimo" as const)),
                  })),
                };
                aplicar({ ...d, secoes: d.secoes.map((x, i) => (i === indice ? novo : x)) });
              }}
            >
              <Rows3 />
              <span>
                <b>{f.nome}</b>
                <small>{f.linha}</small>
              </span>
            </button>
          ))}
          {opcoes.length === 1 && (
            <small>
              Inclua uma coluna de outro histórico vinculado ao animal para alternar a origem das linhas.
            </small>
          )}
        </>,
      );
    }
    case "vinculo": {
      const f = w.fonte,
        k = w.campo;
      const chaves = [...new Set([...f.padrao.slice(0, 2), k.id])];
      return modal(
        "Como combinar estes dados?",
        PanelsTopLeft,
        <>
          <p>
            <b>{k.nome}</b> pertence a {f.nome}. {f.linha}.
          </p>
          <p>
            A seção atual não tem um vínculo direto com esses registros. Crie uma segunda tabela no mesmo relatório
            para evitar a repetição de valores.
          </p>
          <small>
            As colunas iniciais serão{" "}
            {chaves
              .map((id) => f.campos.find((x) => x.id === id)?.nome)
              .filter(Boolean)
              .join(", ")}
            . Você poderá ajustá-las.
          </small>
        </>,
        "Adicionar seção",
        () => {
          adicionar(secao(f, chaves));
          fechar();
        },
      );
    }
    case "info": {
      const f = w.fonte,
        k = w.campo,
        existe = d.secoes[indice]?.colunas.some((x) => x.fonte === f.id && x.campo === k.id);
      return modal(
        k.nome,
        Info,
        <>
          <small>
            {f.eixo} · {f.nome}
          </small>
          <p>{k.ajuda || k.nome}</p>
          <p>
            {f.linha}
            {k.unidade ? " · " + k.unidade : ""}
          </p>
          {f.aviso && <small>{f.aviso}</small>}
        </>,
        existe ? undefined : "Adicionar coluna",
        () => {
          fechar();
          selecionar(f, k);
        },
      );
    }
    case "coluna": {
      const { i, j } = w,
        s = def.secoes[i],
        col = s.colunas[j],
        f = porFonte(c, col.fonte),
        k = campo(c, col);
      const alterarColuna = (nova: typeof col) =>
        alterarSecao(i, { ...s, colunas: s.colunas.map((x, t) => (t === j ? nova : x)) });
      return modal(
        k.nome,
        Columns3,
        <>
          <small>
            {f.eixo} · {f.nome} · {f.linha}
          </small>
          <p>{k.ajuda || k.nome}</p>
          <label>
            Título da coluna
            <input
              maxLength={100}
              placeholder={k.nome}
              value={col.titulo ?? ""}
              onChange={(e) => alterarColuna({ ...col, titulo: e.target.value })}
            />
          </label>
          {col.fonte !== s.fonte && (
            <label>
              Como mostrar
              <select
                disabled={usadaEmGrafico(s, j)}
                value={col.agregacao ?? "ultimo"}
                onChange={(e) => alterarColuna({ ...col, agregacao: e.target.value as Agregacao })}
              >
                {Object.entries(agregacoes)
                  .filter(([a]) => k.tipo === "numero" || a === "ultimo" || a === "contagem")
                  .map(([a, n]) => (
                    <option value={a} key={a}>
                      {a === "ultimo" && !f.temData ? "Primeiro valor informado" : n}
                    </option>
                  ))}
              </select>
              <small>
                Apenas registros com vínculo individual. Valores ausentes ficam fora do cálculo.{" "}
                {f.temData &&
                  (col.agregacao ?? "ultimo") === "ultimo" &&
                  "O último valor de cada campo pode vir de uma data diferente."}
              </small>
            </label>
          )}
          <label>
            Posição
            <select value={pos} onChange={(e) => P(+e.target.value)}>
              {s.colunas.map((_, n) => (
                <option key={n} value={n}>
                  {n + 1} de {s.colunas.length}
                </option>
              ))}
            </select>
          </label>
          <div className="cr-intervalos">
            {(["asc", "desc"] as const).map((o) => {
              const ativo = s.ordem?.indice === j && s.ordem.direcao === o;
              return (
                <Button
                  key={o}
                  variant={ativo ? "default" : "outline"}
                  onClick={() => alterarSecao(i, { ...s, ordem: ativo ? undefined : { indice: j, direcao: o } })}
                >
                  {o === "asc" ? (
                    <>
                      <ArrowUp />
                      Crescente
                    </>
                  ) : (
                    <>
                      <ArrowDown />
                      Decrescente
                    </>
                  )}
                </Button>
              );
            })}
          </div>
          {usadaEmGrafico(s, j) && (
            <small role="status">
              Para remover esta coluna ou mudar o cálculo, edite ou remova o gráfico que a utiliza.
            </small>
          )}
          <Button
            variant="ghost"
            className="text-destructive"
            disabled={usadaEmGrafico(s, j)}
            onClick={() =>
              aplicar({
                ...d,
                secoes: d.secoes.map((x, t) => (t === i ? reorganizar(x, j) : x)).filter((x) => x.colunas.length),
              })
            }
          >
            <Trash2 />
            Remover coluna
          </Button>
        </>,
        "Aplicar",
        () => {
          if (d.secoes[i].colunas[j].agregacao !== col.agregacao && s.filtros.some((x) => x.indice === j))
            return M("Remova o filtro desta coluna antes de alterar o cálculo.");
          aplicar({ ...def, secoes: def.secoes.map((x, n) => (i === n ? reorganizar(x, j, pos) : x)) });
        },
      );
    }
    case "filtros": {
      const modificar = (indice: number, r: Partial<Filtro & { i: number }>) =>
        F(filtros.map((f, j) => (indice === j ? { ...f, ...r } : f)));
      return modal(
        "Filtros do relatório",
        ListFilter,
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
                      value={f.valor}
                      onChange={(e) => modificar(n, { valor: e.target.value })}
                    >
                      <option value="">Escolha</option>
                      {f.valor && !Object.hasOwn(opcoes, f.valor) && <option value={f.valor}>{f.valor}</option>}
                      {Object.entries(opcoes).map(([codigo, rotulo]) => (
                        <option key={codigo} value={codigo}>
                          {rotulo}
                        </option>
                      ))}
                    </select>
                  ) : tipo === "booleano" ? (
                    <select
                      aria-label="Valor do filtro"
                      value={f.valor}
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
                      value={f.valor}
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
                  onClick={() => F(filtros.filter((_, i) => i !== n))}
                >
                  <Trash2 />
                </Button>
              </div>
            );
          })}
          <div className="cr-intervalos">
            <Button
              variant="outline"
              onClick={() => F([...filtros, { i: indice, indice: 0, op: "igual", valor: "" }])}
            >
              <Plus />
              Adicionar filtro
            </Button>
            {filtros.length > 0 && (
              <Button variant="ghost" onClick={() => F([])}>
                Limpar todos
              </Button>
            )}
          </div>
        </>,
        "Aplicar filtros",
        () => {
          if (filtros.some((f) => !["informado", "vazio"].includes(f.op) && !f.valor.trim()))
            return M("Preencha os valores ou remova os critérios vazios.");
          aplicar({
            ...d,
            secoes: d.secoes.map((s, i) => ({
              ...s,
              filtros: filtros.filter((x) => x.i === i).map(({ indice, op, valor }) => ({ indice, op, valor })),
            })),
          });
        },
      );
    }
  }
}
