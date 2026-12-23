import { useEffect, useMemo, useState } from "react";
import type { UsuarioSessao } from "@/lib/auth";
import { navegarPara } from "@/router";
import { Button } from "@/components/ui/button";
import { lerConfigUrl } from "@/pecuaria/relatorios/filtros-templates";
import type { FonteId } from "@/pecuaria/relatorios/catalogo";
import { api, itens, periodo, porFonte, secao, vazio, type Catalogo, type Definicao, type Item } from "./dados";
import { Biblioteca } from "./Biblioteca";
import { Editor } from "./Editor";
import "./central.css";

type Props = {
  propriedadeId: number | null;
  usuario: UsuarioSessao;
  locationRevision: number;
  onEdicao?: (ativo: boolean) => void;
};
export default function CentralRelatorios(props: Props) {
  return (
    <Central
      key={JSON.stringify([
        props.propriedadeId,
        props.usuario.id,
        props.usuario.dono,
        props.usuario.flags,
        props.usuario.areas,
        props.usuario.abas,
      ])}
      {...props}
    />
  );
}
function novo(c: Catalogo) {
  const d = vazio(),
    p = new URLSearchParams(window.location.search);
  const origem = p.get("fonte");
  if (!origem) return { d };
  const f = porFonte(c, origem);
  if (!f) return { d, erro: "Esta fonte não está disponível para o seu acesso." };
  if (p.has("propriedadeId") && Number(p.get("propriedadeId")) !== c.propriedadeId)
    return { d, erro: "Selecione na barra lateral o sítio do relatório original." };
  const inicio = p.get("inicio"),
    fim = p.get("fim");
  if (inicio && fim && inicio <= fim) Object.assign(d, { inicio, fim, dias: undefined });
  d.nome = f.nome;
  const s = secao(f);
  d.secoes = [s];
  const config = lerConfigUrl(origem as FonteId);
  d.animalId = p.get("animalId") || undefined;
  d.loteId = p.get("loteId") || config.loteId || undefined;
  let revisar =
    (p.has("filtrosRelatorio") && !Object.keys(config).length) ||
    Object.keys(config).some((k) => !["loteId", "filtros"].includes(k));
  for (const regra of config.filtros ?? []) {
    if (!f.campos.some((k) => k.id === regra.campo) || regra.operador === "umDe") {
      revisar = true;
      continue;
    }
    if (!s.colunas.some((k) => k.campo === regra.campo)) s.colunas.push({ fonte: origem, campo: regra.campo });
    const indice = s.colunas.findIndex((k) => k.campo === regra.campo);
    const op = regra.operador === "naoInformado" ? "vazio" : regra.operador;
    s.filtros.push({ indice, op: op === "entre" ? "maiorIgual" : op, valor: String(regra.valor ?? "") });
    if (op === "entre") s.filtros.push({ indice, op: "menorIgual", valor: String(regra.ate ?? "") });
  }
  return { d, revisar };
}
function favoritosIniciais(chave: string): string[] {
  try {
    const valor = JSON.parse(localStorage.getItem(chave) ?? "[]");
    return Array.isArray(valor) ? valor.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function Central({ usuario, propriedadeId, locationRevision, onEdicao }: Props) {
  const chave = "terrano:central:favoritos:" + usuario.id + ":" + (propriedadeId ?? "todos");
  const [favoritos, F] = useState(() => favoritosIniciais(chave));
  const [c, C] = useState<Catalogo>(),
    [aba, A] = useState(0),
    [erro, E] = useState(""),
    [tentativa, T] = useState(0);
  const [aviso, V] = useState("");
  useEffect(() => {
    const ctl = new AbortController();
    E("");
    api<Catalogo>("catalogo", undefined, ctl.signal)
      .then((x) => {
        if (!ctl.signal.aborted) C(x);
      })
      .catch((e) => {
        if (!ctl.signal.aborted) E(e.message);
      });
    return () => ctl.abort();
  }, [tentativa]);
  useEffect(() => {
    if (aviso) {
      const id = setTimeout(() => V(""), 3600);
      return () => clearTimeout(id);
    }
  }, [aviso]);
  const lista = useMemo(() => (c ? itens(c, usuario.id) : []), [c, usuario.id]);
  const caminho = window.location.pathname.replace(/\/$/, ""),
    criando = caminho.endsWith("/novo");
  const id = caminho.match(/\/relatorios\/modelos\/([^/]+)/)?.[1];
  const item = lista.find((i) => i.chave === id || (i.modelo && String(i.modelo.id) === id));
  const inicial = useMemo(() => {
    if (!c) return;
    if (criando) return novo(c);
    if (!item) return;
    const d = item.def;
    return { d: d.dias && !item.emissao ? { ...d, ...periodo(d.dias) } : d, erro: undefined, revisar: false };
  }, [c, item, criando, locationRevision]);
  const favoritar = (k: string) => {
    const a = favoritos.includes(k) ? favoritos.filter((x) => x !== k) : [...favoritos, k];
    F(a);
    try {
      localStorage.setItem(chave, JSON.stringify(a));
    } catch {
      V("Os favoritos só ficarão disponíveis nesta sessão.");
    }
  };
  function abrir(i?: Item) {
    navegarPara(i ? "/relatorios/modelos/" + (i.modelo?.id ?? i.chave) : "/relatorios/novo");
  }
  function atualizar(id: string | undefined, tab: number, msg: string) {
    A(tab);
    V(msg);
    C(undefined);
    T((t) => t + 1);
    navegarPara(id ? "/relatorios/modelos/" + id : "/relatorios");
  }
  const voltar = () => {
    T((x) => x + 1);
    navegarPara("/relatorios");
  };
  if (!c)
    return (
      <div className="cr-app">
        <h1>Relatórios</h1>
        {erro ? (
          <div role="alert">
            {erro}{" "}
            <Button variant="outline" onClick={() => T((t) => t + 1)}>
              Tentar novamente
            </Button>
          </div>
        ) : (
          <p role="status">Carregando campos e modelos…</p>
        )}
      </div>
    );
  return (
    <div className="cr-app">
      {c.propriedadeId == null && (
        <p className="cr-aviso">
          Todos os sítios · Os resultados são separados por sítio. Selecione um sítio no topo da página para
          salvar, compartilhar ou emitir.
        </p>
      )}
      <Biblioteca
        {...{ c, lista, usuario, abrir, favoritos, favoritar, aba, trocar: A }}
        oculta={!!id || criando}
      />
      {(id || criando) &&
        (!inicial || inicial.erro ? (
          <div className="cr-vazio">
            <h2>{inicial?.erro ?? "Este modelo não está disponível neste sítio."}</h2>
            <Button onClick={voltar}>Voltar aos relatórios</Button>
          </div>
        ) : (
          <Editor
            onEdicao={onEdicao}
            key={caminho + window.location.search}
            c={c}
            inicial={inicial.d as Definicao}
            revisar={!!inicial.revisar}
            item={item}
            voltar={voltar}
            atualizar={atualizar}
            favorito={!!item && favoritos.includes(item.chave)}
            favoritar={() => item && favoritar(item.chave)}
          />
        ))}
      {aviso && (
        <div role="status" className="cr-toast">
          {aviso}
        </div>
      )}
    </div>
  );
}
