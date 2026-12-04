import { useEffect, useState } from "react";
import { listarPropriedades } from "../api/propriedades";
import { obterConfiguracaoGastos, type CoberturaModosFinanceiros, type ConfiguracaoGastos } from "./novo-api";
import { modoDoSitio } from "./lib/modo-financeiro";

type Consulta = { sitio: number | null; revisao: number; dados: ConfiguracaoGastos | null; erro: string | null };

export function useConfiguracaoLiquidacao(cobertura: CoberturaModosFinanceiros, sitio: number | null, habilitada = true) {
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
  const modoConhecido = modoDoSitio(cobertura, sitioResolvido);
  const [consulta, setConsulta] = useState<Consulta | null>(null);
  const consultarCatalogo = habilitada && modoConhecido !== "CONTAS" && (!precisaPrincipal || sitioResolvido != null);
  useEffect(() => {
    setConsulta(null);
    if (!consultarCatalogo) return;
    const controle = new AbortController();
    obterConfiguracaoGastos(sitioResolvido ?? undefined, controle.signal)
      .then(dados => { if (!controle.signal.aborted) setConsulta({ sitio: sitioResolvido, revisao, dados, erro: null }); })
      .catch(erro => { if (!controle.signal.aborted) setConsulta({ sitio: sitioResolvido, revisao, dados: null, erro: erro instanceof Error ? erro.message : String(erro) }); });
    return () => controle.abort();
  }, [consultarCatalogo, sitioResolvido, revisao]);
  const atual = consultarCatalogo && consulta?.sitio === sitioResolvido && consulta.revisao === revisao ? consulta : null;
  return {
    modo: !habilitada || (precisaPrincipal && sitioResolvido == null) ? undefined : atual?.dados?.modo ?? modoConhecido,
    bancos: atual?.dados?.bancos ?? [],
    erro: (precisaPrincipal ? erroSitio : null) ?? atual?.erro ?? null,
    sitio: habilitada ? sitioResolvido : null,
    catalogoCarregado: !!atual?.dados,
    recarregar: () => {
      setErroSitio(null);
      setRevisao(valor => valor + 1);
    },
  };
}
