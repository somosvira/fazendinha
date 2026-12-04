import { useEffect, useState } from "react";
import { listarPropriedades } from "../api/propriedades";
import { obterConfiguracaoGastos, type CoberturaModosFinanceiros, type ConfiguracaoGastos } from "./novo-api";
import { modoDoSitio } from "./lib/modo-financeiro";

type Consulta = { sitio: number | null; dados: ConfiguracaoGastos | null; erro: string | null };

export function useConfiguracaoLiquidacao(cobertura: CoberturaModosFinanceiros, sitio: number | null) {
  const ids = Object.keys(cobertura.modosPorPropriedade ?? {});
  const sitioUnico = ids.length === 1 ? Number(ids[0]) : null;
  const [principal, setPrincipal] = useState<number | null>(null);
  const [erroSitio, setErroSitio] = useState<string | null>(null);
  const precisaPrincipal = sitio == null && ids.length > 1;
  useEffect(() => {
    if (!precisaPrincipal) return;
    let vigente = true;
    listarPropriedades().then(sitios => {
      if (!vigente) return;
      setPrincipal(sitios.find(item => item.principal)?.id ?? [...sitios].sort((a, b) => a.id - b.id)[0]?.id ?? null);
    }).catch(erro => { if (vigente) setErroSitio(erro instanceof Error ? erro.message : String(erro)); });
    return () => { vigente = false; };
  }, [precisaPrincipal]);

  const sitioResolvido = sitio ?? sitioUnico ?? principal;
  const modoConhecido = modoDoSitio(cobertura, sitioResolvido);
  const [consulta, setConsulta] = useState<Consulta | null>(null);
  useEffect(() => {
    if (modoConhecido === "CONTAS" || (precisaPrincipal && sitioResolvido == null)) return;
    const controle = new AbortController();
    obterConfiguracaoGastos(sitioResolvido ?? undefined, controle.signal)
      .then(dados => { if (!controle.signal.aborted) setConsulta({ sitio: sitioResolvido, dados, erro: null }); })
      .catch(erro => { if (!controle.signal.aborted) setConsulta({ sitio: sitioResolvido, dados: null, erro: erro instanceof Error ? erro.message : String(erro) }); });
    return () => controle.abort();
  }, [modoConhecido, sitioResolvido, precisaPrincipal]);
  const atual = modoConhecido !== "CONTAS" && consulta?.sitio === sitioResolvido ? consulta : null;
  return {
    modo: precisaPrincipal && sitioResolvido == null ? undefined : atual?.dados?.modo ?? modoConhecido,
    bancos: atual?.dados?.bancos ?? [],
    erro: (precisaPrincipal ? erroSitio : null) ?? atual?.erro ?? null,
    sitio: sitioResolvido,
  };
}
