import { useEffect, useState } from "react";
import { listarPropriedades } from "../api/propriedades";
import { EVENTO_CONFIGURACAO_GASTOS, obterConfiguracaoGastos, obterConfiguracoesFinanceiras, type CoberturaModosFinanceiros, type ConfiguracaoGastos, type Conta } from "./novo-api";
import { modoDoSitio } from "./lib/modo-financeiro";
import { contasVisiveis, erroPrivacidadeFinanceira, modoFinanceiroVigente, revisaoFinanceira, usePrivacidadeFinanceira } from "./privacidadeFinanceira";

type Consulta = { sitio: number | null; versaoConsulta: string; dados: ConfiguracaoGastos | null; erro: string | null };

export function useConfiguracaoLiquidacao(cobertura: CoberturaModosFinanceiros, sitio: number | null, habilitada = true) {
  const privacidade = usePrivacidadeFinanceira();
  const ids = Object.keys(cobertura.modosPorPropriedade ?? {});
  const sitioUnico = ids.length === 1 ? Number(ids[0]) : null;
  const [principal, setPrincipal] = useState<number | null>(null);
  const [erroSitio, setErroSitio] = useState<string | null>(null);
  const [revisao, setRevisao] = useState(0);
  const precisaPrincipal = habilitada && sitio == null && ids.length > 1;
  useEffect(() => {
    if (!precisaPrincipal) return;
    let vigente = true;
    listarPropriedades().then(sitios => {
      if (!vigente) return;
      setPrincipal(sitios.find(item => item.principal)?.id ?? [...sitios].sort((a, b) => a.id - b.id)[0]?.id ?? null);
    }).catch(erro => { if (vigente) setErroSitio(erro instanceof Error ? erro.message : String(erro)); });
    return () => { vigente = false; };
  }, [precisaPrincipal, revisao]);

  const sitioResolvido = sitio ?? sitioUnico ?? principal;
  const modoConhecido = modoFinanceiroVigente(privacidade, sitioResolvido, modoDoSitio(cobertura, sitioResolvido));
  const revisaoModo = revisaoFinanceira(privacidade, sitioResolvido);
  const versaoConsulta = `${revisao}:${revisaoModo}`;
  const revisaoCatalogo = sitioResolvido == null ? 0 : privacidade?.revisoesCatalogos[sitioResolvido] ?? 0;
  const [consulta, setConsulta] = useState<Consulta | null>(null);
  const ultimoModo = sitioResolvido == null ? undefined : privacidade?.modos?.[sitioResolvido];
  const consultarCatalogo = habilitada && (privacidade ? ultimoModo === "GASTOS" : modoConhecido !== "CONTAS") && (!precisaPrincipal || sitioResolvido != null);
  useEffect(() => {
    if (!consultarCatalogo) return;
    const controle = new AbortController();
    obterConfiguracaoGastos(sitioResolvido ?? undefined, controle.signal)
      .then(dados => { if (!controle.signal.aborted) setConsulta({ sitio: sitioResolvido, versaoConsulta, dados, erro: null }); })
      .catch(erro => { if (!controle.signal.aborted) setConsulta({ sitio: sitioResolvido, versaoConsulta, dados: null, erro: erro instanceof Error ? erro.message : String(erro) }); });
    return () => controle.abort();
  }, [consultarCatalogo, sitioResolvido, versaoConsulta, revisaoCatalogo]);
  const atual = consultarCatalogo && (!privacidade || modoConhecido === "GASTOS") && consulta?.sitio === sitioResolvido && consulta.versaoConsulta === versaoConsulta ? consulta : null;
  const erroModo = erroPrivacidadeFinanceira(privacidade, sitioResolvido);
  return {
    modo: !habilitada || (precisaPrincipal && sitioResolvido == null) ? undefined : privacidade ? modoConhecido : atual?.dados?.modo ?? modoConhecido,
    bancos: atual?.dados?.modo === "GASTOS" ? atual.dados.bancos : [],
    erro: (precisaPrincipal ? erroSitio : null) ?? erroModo ?? atual?.erro ?? null,
    sitio: habilitada ? sitioResolvido : null,
    catalogoCarregado: !!atual?.dados,
    revisaoModo,
    recarregar: () => {
      if (erroModo) window.dispatchEvent(new Event(EVENTO_CONFIGURACAO_GASTOS));
      setErroSitio(null);
      setRevisao(valor => valor + 1);
    },
  };
}

export function useContasParaLiquidacao(contas: Conta[], sitio: number | null, modo: ReturnType<typeof useConfiguracaoLiquidacao>["modo"]) {
  const privacidade = usePrivacidadeFinanceira();
  const revisao = revisaoFinanceira(privacidade, sitio);
  const usuario = privacidade?.usuario;
  const [tentativa, setTentativa] = useState(0);
  const [consulta, setConsulta] = useState<{ sitio: number | null; usuario?: string; revisao: number; tentativa: number; contas: Conta[]; erro: string | null } | null>(null);
  const consultar = modo === "CONTAS" && revisao > 0;
  useEffect(() => {
    if (!consultar) return;
    const controle = new AbortController();
    obterConfiguracoesFinanceiras(sitio, controle.signal, "nenhum").then(dados => {
      if (!Array.isArray(dados.contas)) throw new Error("Resposta inválida ao consultar contas financeiras");
      if (!controle.signal.aborted) setConsulta({ sitio, usuario, revisao, tentativa, contas: dados.contas, erro: null });
    }).catch(() => {
      if (!controle.signal.aborted) setConsulta({ sitio, usuario, revisao, tentativa, contas: [], erro: "Não foi possível carregar as contas financeiras." });
    });
    return () => controle.abort();
  }, [consultar, sitio, usuario, revisao, tentativa]);
  const atual = consultar && consulta?.sitio === sitio && consulta.usuario === usuario && consulta.revisao === revisao && consulta.tentativa === tentativa ? consulta : null;
  return {
    contas: contasVisiveis(revisao ? atual?.contas ?? [] : contas, privacidade, sitio, revisao),
    erro: atual?.erro ?? null,
    carregando: consultar && !atual,
    recarregar: () => setTentativa(valor => valor + 1),
  };
}
