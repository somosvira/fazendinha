import { useLayoutEffect, useRef, useState } from "react";
import {
  Bell,
  Stethoscope,
  Search,
  X,
  Star,
  Users,
  History,
  LayoutGrid,
  List,
  FolderOpen,
  Plus,
  ListFilter,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  LockKeyhole,
  Tags,
  ChartNoAxesCombined,
  Scale,
  LogOut,
  Milk,
  FlaskConical,
  Dna,
  ClipboardList,
  HeartPulse,
  Wallet,
  Boxes,
  Calculator,
  FileText,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { podeAcessarTab } from "@/navegacaoAuth";
import type { UsuarioSessao } from "@/lib/auth";
import { navegarPara } from "@/router";
import { norm, titulo, definicaoModelo, horarioFazenda, type Item } from "./dados";
import type { Catalogo } from "./dados";
const icones: Record<number, LucideIcon> = {
  1004: Tags,
  64: ChartNoAxesCombined,
  1017: Scale,
  1002: LogOut,
  1011: Boxes,
  1014: ClipboardList,
  1001: FileText,
};
export function icone(e: string) {
  const nome = norm(e);
  if (nome.includes("alerta")) return Bell;
  if (nome.includes("visita")) return Stethoscope;
  if (nome.includes("bezerreiro")) return Milk;
  if (nome.includes("reprod")) return Dna;
  if (nome.includes("qualidade")) return FlaskConical;
  if (nome.includes("carne")) return Scale;
  if (nome.includes("leite") || nome.includes("producao")) return Milk;
  if (nome.includes("finance")) return Wallet;
  if (nome.includes("estoque")) return Boxes;
  if (nome.includes("custo")) return Calculator;
  if (nome.includes("sanidade")) return HeartPulse;
  if (nome.includes("pessoas") || nome.includes("admin")) return Users;
  return Tags;
}
export function Busca({
  valor,
  alterar,
  rotulo,
}: {
  valor: string;
  alterar: (s: string) => void;
  rotulo: string;
}) {
  return (
    <label className="cr-busca">
      <Search />
      <input aria-label={rotulo} value={valor} onChange={(e) => alterar(e.target.value)} placeholder={rotulo} />
      {valor && (
        <button type="button" aria-label="Limpar busca" onClick={() => alterar("")}>
          <X />
        </button>
      )}
    </label>
  );
}
export function Estrela({ ativo, onClick, nome }: { ativo: boolean; onClick: () => void; nome: string }) {
  return (
    <button
      className="cr-estrela"
      aria-pressed={ativo}
      aria-label={(ativo ? "Remover dos favoritos" : "Favoritar") + " · " + nome}
      onClick={onClick}
    >
      <Star />
    </button>
  );
}
const abas = ["Modelos", "Meus relatórios", "Favoritos", "Compartilhados", "Emissões"];
const imagens = [LayoutGrid, FolderOpen, Star, Users, History];
export function Biblioteca({
  c,
  lista,
  usuario,
  abrir,
  favoritos,
  favoritar,
  aba,
  trocar,
  oculta,
  carregandoMais,
  mais,
}: {
  carregandoMais: boolean;
  mais: () => void;
  c: Catalogo;
  lista: Item[];
  usuario: UsuarioSessao;
  abrir: (i?: Item) => void;
  favoritos: string[];
  favoritar: (k: string) => void;
  aba: number;
  trocar: (a: number) => void;
  oculta: boolean;
}) {
  const [busca, B] = useState(""),
    [eixoEscolhido, E] = useState(""),
    [listaSimples, L] = useState(false),
    [recolhidos, R] = useState<string[]>([]);
  const selecionada = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    // Ao retornar do editor a faixa é recriada com a rolagem no início.
    selecionada.current?.scrollIntoView?.({ inline: "nearest", block: "nearest" });
  }, [aba, oculta]);
  if (oculta) return null;
  function variacoesDe(i: Item): Item[] {
    const modelo = i.modelo;
    return (modelo?.variacoes ?? []).map((v) => ({
      ...i,
      chave: "modelo-" + v.id,
      def: definicaoModelo(modelo!, v),
    }));
  }
  const candidatos = aba === 2 ? lista.flatMap((i) => [i, ...variacoesDe(i)]) : lista;
  const itens = candidatos.filter(
    (i) =>
      [
        !!i.modelo,
        i.salvo?.proprio || i.antigo,
        !i.emissao && favoritos.includes(i.chave),
        i.salvo?.compartilhado,
        !!i.emissao,
      ][aba],
  );
  const faltaFavorito = aba === 2 && favoritos.some((chave) => !candidatos.some((item) => item.chave === chave));
  const temMais = aba === 4 ? c.proxima : (aba === 1 || aba === 3 || faltaFavorito) && c.proximosModelos;
  const eixos = [...new Set(itens.map((x) => x.eixo))];
  const eixo = eixos.includes(eixoEscolhido) ? eixoEscolhido : "";
  const termos = norm(busca).split(/\s+/).filter(Boolean);
  function corresponde(i: Item) {
    const indice = norm(
      [
        i.def.modelo,
        i.eixo,
        i.def.nome,
        i.def.descricao,
        ...i.def.secoes.flatMap((s) => s.colunas.map((x) => titulo(c, x))),
      ].join(" "),
    );
    return termos.every((p) => indice.includes(p));
  }
  // Uma busca específica deve abrir a variação com seu filtro, sem passar pelo modelo geral.
  const filtrados = termos.length
    ? itens.flatMap((i) => {
        if (aba !== 0 || !i.modelo?.variacoes?.length) return corresponde(i) ? [i] : [];
        const variacoes = variacoesDe(i).filter(corresponde);
        if (!corresponde(i)) return variacoes;
        return [
          i,
          ...variacoes.filter((v) => norm(v.def.nome) === norm(busca) || String(v.def.modelo) === norm(busca)),
        ];
      })
    : itens;
  const grupos = eixos.filter(
    (a) => (!eixo || eixo === a) && filtrados.some((i) => i.eixo === a),
  );
  const selecionar = (i: number) => {
    B("");
    E("");
    trocar(i);
  };
  return (
    <div>
      <div className="cr-topo">
        <h1>Relatórios</h1>
        <Button onClick={() => abrir()}>
          <Plus />
          Criar do zero
        </Button>
      </div>
      <div className="cr-abas">
        {abas.map((a, i) => {
          const Icone = imagens[i];
          return (
            <button key={a} ref={aba === i ? selecionada : undefined} aria-pressed={aba === i} onClick={() => selecionar(i)}>
              <Icone />
              {a}
              {i === 0 && <span>{c.modelos.length}</span>}
            </button>
          );
        })}
      </div>
      <div className="cr-acoes cr-ferramentas">
        <Busca valor={busca} alterar={B} rotulo="Buscar modelo ou campo" />
        <div className="cr-eixo">
          <ListFilter />
          <SelectCampo aria-label="Filtrar por eixo" value={eixo} onValueChange={E} pesquisavel={false}>
            <option value="">Todos os eixos</option>
            {eixos.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </SelectCampo>
        </div>
        <div className="cr-alternar">
          <button aria-pressed={!listaSimples} aria-label="Ver em grade" onClick={() => L(false)}>
            <LayoutGrid />
          </button>
          <button aria-pressed={listaSimples} aria-label="Ver em lista" onClick={() => L(true)}>
            <List />
          </button>
        </div>
      </div>
      {temMais && (
        <p className="cr-nota" role="status">
          {grupos.length
            ? "A busca considera os itens já carregados."
            : "Nenhum resultado entre os itens carregados. Carregue a próxima página para continuar a busca."}
        </p>
      )}
      {!temMais && !grupos.length && (
        <div className="cr-vazio">
          <FolderOpen />
          <h2>
            {itens.length
              ? "Nenhum relatório encontrado"
              : [
                  "Nenhum modelo disponível",
                  "Nenhum relatório salvo",
                  "Nenhum favorito",
                  "Nenhum modelo compartilhado",
                  "Nenhuma emissão disponível",
                ][aba]}
          </h2>
          <p>
            {itens.length
              ? "Tente outro nome, campo ou eixo."
              : [
                  "Comece escolhendo seus campos.",
                  "Personalize um modelo e salve sua versão.",
                  "Marque uma estrela ao lado de um modelo.",
                  "Ao salvar, você pode compartilhar o modelo com o sítio.",
                  "Os resultados gerados ficam guardados aqui.",
                ][aba]}
          </p>
          <Button variant="outline" onClick={() => selecionar(itens.length ? aba : 0)}>
            {itens.length ? "Limpar filtros" : "Ver modelos"}
          </Button>
        </div>
      )}
      {grupos.map((a) => {
        const modelos = filtrados.filter((m) => m.eixo === a),
          fechado = !busca && !eixo && recolhidos.includes(a);
        return (
          <section key={a} className="cr-grupo">
            <button
              className="cr-cabGrupo"
              aria-expanded={!fechado}
              onClick={() => {
                if (busca || eixo) return;
                R(fechado ? recolhidos.filter((k) => k !== a) : [...recolhidos, a]);
              }}
            >
              {a}
              <span>{modelos.length}</span>
              {!busca && !eixo && (fechado ? <ChevronDown /> : <ChevronUp />)}
            </button>
            {!fechado && (
              <div className={"cr-cartoes" + (listaSimples ? " lista" : "")}>
                {modelos.map((m) => {
                  const Icone = icones[m.modelo?.id ?? 0] || icone(a);
                  return (
                    <article key={m.chave + ":" + m.def.modelo}>
                      <button className="cr-cartao" onClick={() => abrir(m)}>
                        <span className="cr-icone">
                          <Icone />
                        </span>
                        <span>
                          <b>{m.def.nome}</b>
                          {m.salvo && (
                            <small className="cr-privado">
                              {m.salvo.compartilhado ? <Users /> : <LockKeyhole />}
                              {m.salvo.compartilhado ? "Compartilhado com o sítio" : "Somente eu"}
                            </small>
                          )}
                          <small>
                            {m.emissao
                              ? horarioFazenda.format(new Date(m.emissao.criadoEm))
                              : m.def.descricao ||
                                m.def.secoes.reduce((n, s) => n + s.colunas.length, 0) + " colunas"}
                          </small>
                        </span>
                        {listaSimples && <ChevronRight />}
                      </button>
                      {!m.emissao && (
                        <Estrela
                          ativo={favoritos.includes(m.chave)}
                          nome={m.def.nome}
                          onClick={() => favoritar(m.chave)}
                        />
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
      {temMais && (
        <div className="cr-legado">
          <Button variant="outline" disabled={carregandoMais} onClick={mais}>
            {carregandoMais ? "Carregando…" : aba === 4 ? "Carregar emissões anteriores" : "Carregar mais modelos"}
          </Button>
        </div>
      )}
      <div className="cr-legado">
        {podeAcessarTab(usuario, "relatorio") && (
          <Button variant="outline" onClick={() => navegarPara("/financeiro/relatorios")}>
            Relatórios financeiros em PDF
            <ChevronRight />
          </Button>
        )}
        {podeAcessarTab(usuario, "pec-relatorios") && (
          <Button variant="outline" onClick={() => navegarPara("/pecuaria/relatorios?tipo=partos")}>
            Consultas de Pecuária
            <ChevronRight />
          </Button>
        )}
      </div>
    </div>
  );
}
