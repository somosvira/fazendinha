import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import type { UsuarioSessao } from "@/lib/auth";
import { navegarPara } from "@/router";
import { Button } from "@/components/ui/button";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { lerConfigUrl } from "@/pecuaria/relatorios/filtros-templates";
import type { FonteId } from "@/pecuaria/relatorios/catalogo";
import {
  api,
  definicaoModelo,
  itens,
  periodo,
  porFonte,
  secao,
  vazio,
  type Catalogo,
  type Definicao,
  type Item,
} from "./dados";
import { Biblioteca } from "./Biblioteca";
import "./central.css";

// Os gráficos entram junto com o editor, inclusive na impressão. A biblioteca
// não precisa baixar nem executar o código de visualização das séries.
const Editor = lazy(() => import("./Editor").then(({ Editor }) => ({ default: Editor })));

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
function dataValida(valor: string | null): valor is string {
  return (
    !!valor &&
    !valor.startsWith("0000") &&
    /^\d{4}-\d{2}-\d{2}$/.test(valor) &&
    Number.isFinite(Date.parse(valor)) &&
    new Date(valor).toISOString().slice(0, 10) === valor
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
  if (p.has("inicio") || p.has("fim")) {
    if (!dataValida(inicio) || !dataValida(fim) || inicio > fim)
      return { d, erro: "O período do relatório original é inválido. Confira as datas na consulta de origem." };
    Object.assign(d, { inicio, fim, dias: undefined });
  }
  d.nome = f.nome;
  // As consultas especializadas enviam as colunas visíveis, na ordem escolhida.
  const campos = [...new Set(p.getAll("campo"))];
  const s = secao(f, campos.length ? campos.slice(0, 200) : f.padrao);
  if (!s.colunas.length) return { d, erro: "Nenhuma coluna do relatório original está disponível neste sítio." };
  d.secoes = [s];
  const config = lerConfigUrl(origem as FonteId);
  d.animalId = p.get("animalId") || undefined;
  d.loteId = p.get("loteId") || config.loteId || undefined;
  let revisar =
    p.get("revisar") === "1" ||
    (campos.length > 0 && s.colunas.length !== campos.length) ||
    (p.has("filtrosRelatorio") && !Object.keys(config).length) ||
    Object.keys(config).some((k) => !["loteId", "filtros"].includes(k));
  for (const regra of config.filtros ?? []) {
    if (!f.campos.some((k) => k.id === regra.campo) || regra.operador === "umDe") {
      revisar = true;
      continue;
    }
    if (!s.colunas.some((k) => k.campo === regra.campo)) {
      if (s.colunas.length >= 200) {
        revisar = true;
        continue;
      }
      s.colunas.push({ fonte: origem, campo: regra.campo });
    }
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
function unir<T extends { id: string }>(atuais: T[], mais: T[]) {
  return [...new Map([...atuais, ...mais].map((x) => [x.id, x])).values()];
}
function Central({ usuario, propriedadeId, locationRevision, onEdicao }: Props) {
  const chave = "terrano:central:favoritos:" + usuario.id + ":" + (propriedadeId ?? "todos");
  const [favoritos, F] = useState(() => favoritosIniciais(chave));
  const [c, C] = useState<Catalogo>(),
    [aba, A] = useState(0),
    [erro, E] = useState(""),
    [tentativa, T] = useState(0);
  const [aviso, V] = useState("");
  const lista = useMemo(() => (c ? itens(c, usuario.id) : []), [c, usuario.id]);
  const caminho = window.location.pathname.replace(/\/$/, ""),
    criando = caminho.endsWith("/novo");
  const id = caminho.match(/\/relatorios\/modelos\/([^/]+)/)?.[1];
  const endereco = useMemo(() => caminho + window.location.search, [caminho, locationRevision]);
  const item = lista.find((i) => i.chave === id || (i.modelo && String(i.modelo.id) === id));
  const [pagina, solicitar] = useState<{ cursor: string; tipo: "emissoes" | "modelos" }>();
  useEffect(() => {
    if (!pagina || !c) return;
    const ctl = new AbortController();
    const { tipo, cursor } = pagina;
    const url = tipo + "?cursor=" + encodeURIComponent(cursor);
    async function carregar(catalogo: Catalogo) {
      if (tipo === "emissoes") {
        const { emissoes, proxima } = await api<Pick<Catalogo, "emissoes" | "proxima">>(
          catalogo,
          url,
          undefined,
          ctl.signal,
        );
        if (!ctl.signal.aborted) C({ ...catalogo, proxima, emissoes: unir(catalogo.emissoes, emissoes) });
      } else {
        const { salvos, proximosModelos } = await api<Pick<Catalogo, "salvos" | "proximosModelos">>(
          catalogo,
          url,
          undefined,
          ctl.signal,
        );
        if (!ctl.signal.aborted) C({ ...catalogo, proximosModelos, salvos: unir(catalogo.salvos, salvos) });
      }
    }
    carregar(c)
      .catch((e) => {
        if (!ctl.signal.aborted) V(e.message);
      })
      .finally(() => {
        if (!ctl.signal.aborted) solicitar(undefined);
      });
    return () => ctl.abort();
  }, [pagina]);
  useEffect(() => {
    const ctl = new AbortController();
    E("");
    // Voltar pelo navegador também precisa atualizar o histórico. Na direção
    // oposta reutilize o catálogo, exceto para um ID antigo fora da página atual.
    if (c && (criando || item)) return;
    const incluir = id && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ? "?incluir=" + id : "";
    solicitar(undefined);

    api<Catalogo>(usuario.id, "catalogo" + incluir, undefined, ctl.signal)
      .then((x) => {
        if (!ctl.signal.aborted) C(x);
      })
      .catch((e) => {
        if (!ctl.signal.aborted) {
          C(undefined);
          E(e.message);
        }
      });
    return () => ctl.abort();
  }, [tentativa, locationRevision]);
  useEffect(() => {
    if (aviso) {
      const id = setTimeout(() => V(""), 3600);
      return () => clearTimeout(id);
    }
  }, [aviso]);
  const inicial = useMemo(() => {
    if (!c) return;
    if (criando) return novo(c);
    if (!item) return;
    const variacao = new URLSearchParams(window.location.search).get("variacao");
    const selecionada = item.modelo?.variacoes?.find((v) => String(v.id) === variacao);
    if (variacao && !selecionada)
      return { d: item.def, erro: "Esta variação não está disponível para o seu acesso." };
    const d = item.modelo && selecionada ? definicaoModelo(item.modelo, selecionada) : item.def;
    return { d: d.dias && !item.emissao ? { ...d, ...periodo(d.dias) } : d, erro: undefined, revisar: false };
  }, [c, item, criando, locationRevision]);
  useEffect(() => {
    // Se o link ou o catálogo falhar, o editor não monta para liberar o trilho.
    if (criando && (erro || inicial?.erro)) onEdicao?.(false);
  }, [criando, erro, inicial?.erro, onEdicao]);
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
    const variacao = i?.modelo && i.def.modelo !== i.modelo.id ? "?variacao=" + i.def.modelo : "";
    navegarPara(i ? "/relatorios/modelos/" + (i.modelo?.id ?? i.chave) + variacao : "/relatorios/novo");
  }
  function atualizar(id: string | undefined, tab: number, msg: string) {
    A(tab);
    V(msg);
    C(undefined);
    T((t) => t + 1);
    navegarPara(id ? "/relatorios/modelos/" + id : "/relatorios");
  }
  const voltar = () => navegarPara("/relatorios");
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
        carregandoMais={!!pagina}
        mais={() => {
          const cursor = aba === 4 ? c.proxima : c.proximosModelos;
          if (cursor) solicitar({ cursor, tipo: aba === 4 ? "emissoes" : "modelos" });
        }}
      />
      {(id || criando) &&
        (!inicial || inicial.erro ? (
          <div className="cr-vazio">
            <h2>{inicial?.erro ?? "Este modelo não está disponível neste sítio."}</h2>
            <Button onClick={voltar}>Voltar aos relatórios</Button>
          </div>
        ) : (
          <Suspense fallback={<EsqueletoPagina label="Carregando editor de relatórios" />}>
            <Editor
              onEdicao={onEdicao}
              key={endereco}
              c={c}
              inicial={inicial.d as Definicao}
              revisar={!!inicial.revisar}
              item={item}
              voltar={voltar}
              atualizar={atualizar}
              favoritos={favoritos}
              favoritar={favoritar}
            />
          </Suspense>
        ))}
      {aviso && (
        <div role="status" className="cr-toast">
          {aviso}
        </div>
      )}
    </div>
  );
}
