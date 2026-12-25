// Banner em Configurações e faixa de retorno nas telas abertas pelo assistente (#412).
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button } from "../ui/button";
import { navegarPara } from "../../router";
import { ouvirStatus, statusConfiguracaoInicial, type StatusConfiguracaoInicial } from "./api";
import { EIXOS_TEXTO, ROTA_CONFIGURACAO_INICIAL, esquecerRetorno, lerRetorno } from "./catalogo";
import "./configuracao-inicial.css";

/** Undefined durante a leitura, null nas telas sem banner ou se a leitura opcional falhar. */
export function useStatusConfiguracaoInicial(ativo: boolean) {
  const [status, setStatus] = useState<StatusConfiguracaoInicial | null>();
  useEffect(() => {
    if (!ativo) {
      setStatus(undefined);
      return;
    }
    let vivo = true;
    const parar = ouvirStatus((s) => { if (vivo) setStatus(s); });
    statusConfiguracaoInicial().then((s) => { if (vivo) setStatus(s); }).catch(() => { if (vivo) setStatus(null); });
    return () => { vivo = false; parar(); };
  }, [ativo]);
  return ativo ? status : null;
}

export function BannerConfiguracaoInicial({ status }: { status: StatusConfiguracaoInicial | null }) {
  if (!status?.podeConfigurar || !status.pendente) return null;
  const pendentes = status.eixos.filter((e) => !e.concluido);
  const faltam = pendentes.length;
  return <section className="ci-banner" aria-labelledby="ci-banner-titulo">
    <div>
      <h2 id="ci-banner-titulo">Configuração inicial: {faltam === 1 ? "falta 1 eixo" : `faltam ${faltam} eixos`}</h2>
      <p>Os lançamentos já funcionam; estes itens deixam relatórios e alertas corretos.</p>
      <div className="ci-banner-eixos">{pendentes.map((e) => {
        const sitios = e.porSitio && e.escopos.length > 1 ? e.escopos.filter((s) => !s.concluido).map((s) => s.sitio?.nome).filter(Boolean) : [];
        const nomes = sitios.length > 2 ? `${sitios.slice(0, 2).join(", ")} e mais ${sitios.length - 2}` : sitios.join(", ");
        return <span key={e.id} className="ci-tag pend">{EIXOS_TEXTO[e.id].nome}{nomes ? ` · ${nomes}` : ""}</span>;
      })}</div>
    </div>
    <div className="ci-banner-acao">
      <Button onClick={() => navegarPara(ROTA_CONFIGURACAO_INICIAL)}>Continuar configuração</Button>
      <div className="ci-barra" aria-hidden><i style={{ width: `${(status.concluidos / status.total) * 100}%` }} /></div>
      <span className="ci-nota">{status.concluidos} de {status.total} eixos</span>
    </div>
  </section>;
}

/** Faixa no topo das telas abertas a partir do assistente. Some ao voltar ou ao fechar. */
export function FaixaRetornoConfiguracaoInicial() {
  const [path, setPath] = useState(window.location.pathname);
  const [retorno, setRetorno] = useState(lerRetorno);
  useEffect(() => {
    const sync = () => { setPath(window.location.pathname); setRetorno(lerRetorno()); };
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  if (!retorno || path.startsWith(ROTA_CONFIGURACAO_INICIAL)) return null;
  const voltar = () => {
    const params = new URLSearchParams({ eixo: retorno.eixo, ...(retorno.sitio != null ? { sitio: String(retorno.sitio) } : {}) });
    navegarPara(`${ROTA_CONFIGURACAO_INICIAL}?${params}`);
  };
  return <div className="ci-retorno" role="region" aria-label="Configuração inicial">
    <span><strong>Configuração inicial</strong> · {EIXOS_TEXTO[retorno.eixo].nome}{retorno.sitioNome ? ` · ${retorno.sitioNome}` : ""}<br /><span className="ci-nota">Ao salvar, o item é marcado no assistente.</span></span>
    <span className="ci-retorno-acoes">
      <Button onClick={voltar}>Voltar à configuração inicial</Button>
      <Button variant="ghost" size="icon" aria-label="Fechar aviso da configuração inicial" onClick={() => { esquecerRetorno(); setRetorno(null); }}><X /></Button>
    </span>
  </div>;
}
