import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { obterRelatorioFinanceiro, type RelatorioFinanceiroDetalhe as Detalhe } from "./novo-api";
import { conferindoModoRelatorio, erroPrivacidadeFinanceira, modoFinanceiroRelatorio, revisaoFinanceira, usePrivacidadeFinanceira } from "./privacidadeFinanceira";
import { PaginaSemDados } from "./financeiro-ui";

// O histórico fica leve e a consulta começa em paralelo com o módulo de visualização.
const Conteudo = lazy(() => import("./RelatorioFinanceiroConteudo"));

export function RelatorioFinanceiroDetalhe({ id, podeExportar, onVoltar }: { id: string; podeExportar: boolean; onVoltar: () => void }) {
  const privacidade = usePrivacidadeFinanceira();
  const usuario = privacidade?.usuario;
  const [consulta, setConsulta] = useState<{ id: string; usuario?: string; revisao: number; dados: Detalhe } | null>(null);
  const dados = consulta?.id === id && consulta.usuario === usuario ? consulta.dados : null;
  const revisao = revisaoFinanceira(privacidade, dados?.propriedadeId);
  const revisaoAtual = revisaoFinanceira(privacidade);
  const revisaoPedido = useRef(revisaoAtual);
  revisaoPedido.current = revisaoAtual;
  const atualizar = !dados ? 0 : revisao > (consulta?.revisao ?? 0) ? revisao : 0;
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    if (dados && !atualizar) return;
    let atual = true;
    const revisaoDaConsulta = revisaoPedido.current;
    setErro(null);
    obterRelatorioFinanceiro(id).then(dados => { if (atual) setConsulta({ id, usuario, revisao: revisaoDaConsulta, dados }); }).catch(e => { if (atual) setErro(e instanceof Error ? e.message : String(e)); });
    return () => { atual = false; };
  }, [id, usuario, atualizar]);
  const modoVigente = dados ? modoFinanceiroRelatorio(privacidade, dados.propriedadeId) : undefined;
  const semModo = dados && privacidade && !modoVigente && !conferindoModoRelatorio(privacidade, dados.propriedadeId);
  const falha = erro ?? erroPrivacidadeFinanceira(privacidade, dados?.propriedadeId) ?? (semModo ? "Não foi possível confirmar o modo financeiro deste sítio." : null);
  const carregando = <PaginaSemDados titulo="Relatório financeiro" label="Carregando relatório" erro={falha} />;
  return <Suspense fallback={carregando}>
    <Conteudo key={`${usuario}-${id}`} dados={privacidade && (!modoVigente || atualizar) ? null : dados} carregando={carregando}
      modoGastos={modoVigente === "GASTOS"} podeExportar={podeExportar} onVoltar={onVoltar} />
  </Suspense>;
}
