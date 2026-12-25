import "./rebanho-layout.css";
// A aba "pec-rebanho" é única. As telas
// abaixo vivem todas sob o mesmo path canônico /pecuaria/rebanho e a navegação
// entre elas é só pushState + popstate (mesmo padrão de OperacoesFinanceiras),
// sem depender de react-router. App.tsx preserva a sub-rota via
// isSubrotaRebanho ao trocar de aba.

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { EsqueletoFormulario, EsqueletoPagina } from "../../components/Esqueleto";
import {
  isCadastrosRebanho,
  isListaAnimaisRebanho,
  isListaLotesRebanho,
  isNovoAnimalRebanho,
  navegarPara,
  parseAnimalId,
  parseLoteId,
} from "../../router";
import { VisaoGeral } from "./telas/VisaoGeral";
import { ListaAnimais } from "./telas/ListaAnimais";
import { abrirNovoAnimal, fecharNovoAnimal, linkFichaAnimal, linkFichaLote, retornoRebanhoDaUrl, rotuloRetornoRebanho } from "./lib/navegacao";

// Lista e visão geral são entradas frequentes. As demais rotinas carregam na primeira abertura.
const ParticipantesAlertas = lazy(() => import("./alertas/ParticipantesAlertas").then(m => ({ default: m.ParticipantesAlertas })));
const CentralAlertas = lazy(() => import("./alertas/CentralAlertas").then(m => ({ default: m.CentralAlertas })));
const NovoAnimal = lazy(() => import("./telas/NovoAnimal").then(m => ({ default: m.NovoAnimal })));
const DetalheAnimal = lazy(() => import("./telas/DetalheAnimal").then(m => ({ default: m.DetalheAnimal })));
const ListaLotes = lazy(() => import("./telas/ListaLotes").then(m => ({ default: m.ListaLotes })));
const DetalheLote = lazy(() => import("./telas/DetalheLote").then(m => ({ default: m.DetalheLote })));
const Cadastros = lazy(() => import("./telas/Cadastros").then(m => ({ default: m.Cadastros })));
const Sanidade = lazy(() => import("./sanidade/Sanidade").then(m => ({ default: m.Sanidade })));
const Nutricao = lazy(() => import("./nutricao/Nutricao").then(m => ({ default: m.Nutricao })));

type Tela =
  | { tipo: "visao-geral" }
  | { tipo: "animais" }
  | { tipo: "novo-animal" }
  | { tipo: "detalhe-animal"; id: string }
  | { tipo: "lotes" }
  | { tipo: "detalhe-lote"; id: string }
  | { tipo: "cadastros" };
type TelaV3 = Tela | { tipo: "sanidade" | "nutricao" | "alertas" };

function telaDaUrl(pathname: string): TelaV3 {
  if (pathname.startsWith("/pecuaria/rebanho/alertas")) return { tipo: "alertas" };
  if (pathname === "/pecuaria/rebanho/sanidade") return { tipo: "sanidade" };
  if (pathname === "/pecuaria/rebanho/nutricao") return { tipo: "nutricao" };
  const animalId = parseAnimalId(pathname);
  if (animalId) return { tipo: "detalhe-animal", id: animalId };
  if (isNovoAnimalRebanho(pathname)) return { tipo: "novo-animal" };
  if (isListaAnimaisRebanho(pathname)) return { tipo: "animais" };
  const loteId = parseLoteId(pathname);
  if (loteId) return { tipo: "detalhe-lote", id: loteId };
  if (isListaLotesRebanho(pathname)) return { tipo: "lotes" };
  if (isCadastrosRebanho(pathname)) return { tipo: "cadastros" };
  return { tipo: "visao-geral" };
}

const URL_ANIMAIS = "/pecuaria/rebanho/animais";
const URL_LOTES = "/pecuaria/rebanho/lotes";

/** `podeLancar`: sem a flag `lancar` o módulo é só consulta — as telas escondem toda ação de escrita. */
function TelasRebanho({ podeLancar = true }: { podeLancar?: boolean }) {
  const [tela, setTela] = useState<TelaV3>(() => telaDaUrl(window.location.pathname));
  const anterior = useRef<TelaV3 | null>(null);

  useEffect(() => {
    const aoNavegar = () => setTela(atual => { const proxima = telaDaUrl(window.location.pathname); if (proxima.tipo === "novo-animal" && atual.tipo !== "novo-animal") anterior.current = window.history.state?.cadastroAnimalOrigem ? atual : null; return proxima; });
    window.addEventListener("popstate", aoNavegar);
    return () => window.removeEventListener("popstate", aoNavegar);
  }, []);

  const cadastro = tela.tipo === "novo-animal" && (
    <Suspense fallback={<EsqueletoFormulario label="Carregando cadastro do animal" />}>
      <NovoAnimal podeLancar={podeLancar} onVoltar={fecharNovoAnimal} />
    </Suspense>
  );
  if (tela.tipo === "animais" || tela.tipo === "novo-animal" && anterior.current?.tipo === "animais") {
    return <>
      <ListaAnimais podeLancar={podeLancar} onAbrirAnimal={(id) => navegarPara(linkFichaAnimal(id))} onNovoAnimal={abrirNovoAnimal} />
      {cadastro}
    </>;
  }
  if (tela.tipo === "novo-animal" || tela.tipo === "visao-geral") {
    return <>
      {(tela.tipo === "visao-geral" || anterior.current?.tipo === "visao-geral") && <VisaoGeral podeLancar={podeLancar} />}
      {cadastro}
    </>;
  }
  if (tela.tipo === "detalhe-animal") {
    return <DetalheAnimal id={tela.id} podeLancar={podeLancar} rotuloVoltar={rotuloRetornoRebanho(retornoRebanhoDaUrl(URL_ANIMAIS))} onVoltar={() => navegarPara(retornoRebanhoDaUrl(URL_ANIMAIS))} />;
  }
  if (tela.tipo === "lotes") {
    return <ListaLotes podeLancar={podeLancar} onAbrirLote={(id) => navegarPara(linkFichaLote(id))} />;
  }
  if (tela.tipo === "detalhe-lote") {
    return <DetalheLote id={tela.id} podeLancar={podeLancar} rotuloVoltar={rotuloRetornoRebanho(retornoRebanhoDaUrl(URL_LOTES))} onVoltar={() => navegarPara(retornoRebanhoDaUrl(URL_LOTES))} />;
  }
  if (tela.tipo === "cadastros") {
    return <Cadastros podeLancar={podeLancar} />;
  }
  if (tela.tipo === "alertas") return window.location.pathname.endsWith("/participantes") ? <ParticipantesAlertas /> : <CentralAlertas />;
  if (tela.tipo === "sanidade") return <Sanidade podeLancar={podeLancar} />;
  if (tela.tipo === "nutricao") return <Nutricao podeLancar={podeLancar} />;
  return <VisaoGeral podeLancar={podeLancar} />;
}

export function RebanhoContent(props: { podeLancar?: boolean }) {
  return <div className="rebanho-content">
    <Suspense fallback={<EsqueletoPagina label="Carregando rebanho" />}>
      <TelasRebanho {...props} />
    </Suspense>
  </div>;
}
