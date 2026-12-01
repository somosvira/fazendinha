// Configuração inicial (#412): assistente por eixo com o que configurar, por que e onde é usado.
// O progresso vem do servidor (calculado dos cadastros + conferências), então sair e voltar não perde nada.
import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "../ui/button";
import { ConfirmacaoCiencia } from "../ConfirmacaoCiencia";
import { navegarPara } from "../../router";
import { SelectCampo } from "../../financeiro/SelectCampo";
import { dispensarConfiguracaoInicial, marcarConfiguracaoInicial, publicarStatus, statusConfiguracaoInicial, type EixoStatus, type ItemStatus, type StatusConfiguracaoInicial } from "./api";
import { EIXOS_TEXTO, ITENS_TEXTO, esquecerRetorno, lembrarRetorno } from "./catalogo";
import { SituacaoTag, resumoEixo } from "./SituacaoTag";
import "./configuracao-inicial.css";

const formatarData = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

export function ConfiguracaoInicial({ onSelecionarSitio }: { onSelecionarSitio?: (id: number | null) => void }) {
  const [status, setStatus] = useState<StatusConfiguracaoInicial | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [eixoId, setEixoId] = useState<string | null>(() => new URLSearchParams(window.location.search).get("eixo"));
  const [sitioId, setSitioId] = useState<number | null>(() => Number(new URLSearchParams(window.location.search).get("sitio")) || null);
  const [salvando, setSalvando] = useState<string | null>(null);

  useEffect(() => {
    esquecerRetorno();
    let vivo = true;
    statusConfiguracaoInicial(true).then((s) => { if (vivo) setStatus(s); }).catch((e: Error) => { if (vivo) setErro(e.message); });
    return () => { vivo = false; };
  }, []);

  const eixos = status?.eixos ?? [];
  // Sem eixo escolhido, começa no primeiro pendente.
  const eixo: EixoStatus | undefined = eixos.find((e) => e.id === eixoId) ?? eixos.find((e) => !e.concluido) ?? eixos[0];
  const escopo = eixo?.escopos.find((s) => s.sitio?.id === sitioId) ?? eixo?.escopos.find((s) => !s.concluido) ?? eixo?.escopos[0];
  const indice = eixo ? eixos.indexOf(eixo) : -1;
  const proximo = eixos[indice + 1];
  const anterior = eixos[indice - 1];
  // No celular os eixos viram uma faixa rolável: mantém o atual à vista.
  useEffect(() => { document.querySelector<HTMLElement>(".ci-passo.atual")?.scrollIntoView?.({ block: "nearest", inline: "nearest" }); }, [eixo?.id]);
  const [essenciais, opcionais] = useMemo(() => [escopo?.itens.filter((i) => i.essencial) ?? [], escopo?.itens.filter((i) => !i.essencial) ?? []], [escopo]);

  if (erro) return <div className="ci-pagina"><h1 className="ci-titulo">Configuração inicial</h1><p role="alert" className="ci-erro">Não foi possível carregar a configuração inicial. {erro}</p></div>;
  if (!status) return <div className="ci-pagina"><h1 className="ci-titulo">Configuração inicial</h1><p role="status" className="ci-sub">Carregando…</p></div>;
  if (!status.podeConfigurar || !eixo || !escopo) return <div className="ci-pagina"><h1 className="ci-titulo">Configuração inicial</h1><p className="ci-sub">Seu perfil não pode alterar as configurações da fazenda. Quem administra a fazenda conclui esta etapa.</p></div>;

  const irPara = (id: string) => { setEixoId(id); setSitioId(null); const url = new URL(window.location.href); url.searchParams.set("eixo", id); url.searchParams.delete("sitio"); window.history.replaceState(window.history.state, "", url.pathname + url.search); };
  const escolherSitio = (id: number) => { setSitioId(id); const url = new URL(window.location.href); url.searchParams.set("eixo", eixo.id); url.searchParams.set("sitio", String(id)); window.history.replaceState(window.history.state, "", url.pathname + url.search); };
  const sitio = escopo.sitio?.id ?? null;

  async function marcar(chave: string, m: Parameters<typeof marcarConfiguracaoInicial>[0]) {
    setSalvando(chave); setErro(null);
    try { const s = await marcarConfiguracaoInicial(m); publicarStatus(s); setStatus(s); }
    catch (e) { setErro((e as Error).message); }
    finally { setSalvando(null); }
  }
  function abrir(item: ItemStatus) {
    const texto = ITENS_TEXTO[item.id];
    lembrarRetorno({ eixo: eixo!.id, sitio, sitioNome: escopo!.sitio?.nome });
    if (sitio != null) onSelecionarSitio?.(sitio);
    navegarPara(texto.href(sitio));
  }
  async function sair() {
    try { await dispensarConfiguracaoInicial(); } catch { /* sair não depende de gravar a dispensa */ }
    publicarStatus({ ...status!, dispensado: true });
    navegarPara("/configuracoes");
  }

  const linha = (item: ItemStatus) => {
    const texto = ITENS_TEXTO[item.id];
    if (!texto) return null;
    const conferivel = item.situacao === "conferir" || item.situacao === "conferido";
    const destaque = item.situacao === "pendente";
    return <tr key={item.id}>
      <td>
        <div className="ci-item-nome">{texto.nome}</div>
        <div className="ci-item-porque">{texto.porque}</div>
        {texto.usadoEm && <div className="ci-item-usado">Usado em {texto.usadoEm.map((u, i) => <span key={u}>{i > 0 && (i === texto.usadoEm!.length - 1 ? " e " : ", ")}<b>{u}</b></span>)}.</div>}
      </td>
      <td className="ci-col-situacao">
        <SituacaoTag situacao={item.situacao} />
        {item.detalhe && <div className="ci-nota">{item.detalhe}</div>}
        {item.situacao === "conferido" && item.conferidoEm && <div className="ci-nota">Conferido{item.conferidoPor ? ` por ${item.conferidoPor}` : ""} em {formatarData(item.conferidoEm)}</div>}
      </td>
      <td className="ci-col-acoes">
        {item.situacao !== "nao_se_aplica" && <Button variant={destaque ? "default" : "secondary"} size="sm" onClick={() => abrir(item)}>{item.situacao === "configurado" || item.situacao === "conferido" ? "Revisar" : texto.acao}</Button>}
        {conferivel && <Button variant="ghost" size="sm" className="ci-acao-leve" disabled={salvando === item.id}
          onClick={() => void marcar(item.id, { tipo: "CONFERIDO", item: item.id, propriedadeId: sitio, marcado: item.situacao === "conferir" })}>
          {item.situacao === "conferir" ? "Marcar como conferido" : "Desfazer conferência"}
        </Button>}
      </td>
    </tr>;
  };

  return <div className="ci-pagina">
    <h1 className="ci-titulo">Configuração inicial</h1>
    <p className="ci-sub">Conheça e ajuste o que a fazenda precisa para os lançamentos saírem certos. Você pode sair a qualquer momento; o progresso fica salvo para a fazenda toda.</p>
    <div className="ci-assistente">
      <nav className="ci-passos" aria-label="Eixos da configuração">
        <div className="ci-resumo"><span className="ci-nota">Essenciais concluídos</span><strong>{status.concluidos} de {status.total} eixos</strong>
          <div className="ci-barra" role="progressbar" aria-valuemin={0} aria-valuemax={status.total} aria-valuenow={status.concluidos} aria-label="Eixos concluídos"><i style={{ width: `${status.total ? (status.concluidos / status.total) * 100 : 0}%` }} /></div></div>
        <ol>
          {eixos.map((e, i) => <li key={e.id}><button type="button" className={`ci-passo${e.concluido ? " feito" : ""}${e === eixo ? " atual" : ""}`} aria-current={e === eixo ? "step" : undefined} onClick={() => irPara(e.id)}>
            <span className="ci-passo-n" aria-hidden>{e.concluido ? <Check size={13} /> : i + 1}</span>
            <span>{EIXOS_TEXTO[e.id].nome}<small>{resumoEixo(e)}</small></span>
          </button></li>)}
        </ol>
      </nav>
      <section className="ci-conteudo" aria-labelledby="ci-eixo-titulo">
        <header className="ci-cab">
          <div className="ci-cab-linha">
            <div><h2 id="ci-eixo-titulo">{EIXOS_TEXTO[eixo.id].nome}</h2><p>{EIXOS_TEXTO[eixo.id].descricao}</p></div>
            {(() => { const n = essenciais.filter((i) => i.situacao === "pendente" || i.situacao === "conferir").length; return n ? <span className="ci-tag pend">{n} {n === 1 ? "essencial pendente" : "essenciais pendentes"}</span> : <span className="ci-tag ok">Essenciais concluídos</span>; })()}
          </div>
          {eixo.porSitio && eixo.escopos.length > 4 && <div className="ci-sitios-lista">
            <label htmlFor="ci-sitio">Sítio</label>
            <SelectCampo id="ci-sitio" className="ci-sitio-select" value={String(sitio)} onValueChange={(v) => escolherSitio(Number(v))}>
              {eixo.escopos.map((s) => <option key={s.sitio!.id} value={String(s.sitio!.id)}>{`${s.sitio!.nome} · ${s.naoSeAplica ? "não produz leite" : s.concluido ? "concluído" : "pendente"}`}</option>)}
            </SelectCampo>
            <span className="ci-nota">{eixo.escopos.filter((s) => s.concluido).length} de {eixo.escopos.length} sítios concluídos</span>
          </div>}
          {eixo.porSitio && eixo.escopos.length > 1 && eixo.escopos.length <= 4 && <div className="ci-sitios" role="group" aria-label="Sítio">
            {eixo.escopos.map((s) => <button key={s.sitio!.id} type="button" aria-pressed={s === escopo} onClick={() => escolherSitio(s.sitio!.id)}>
              {s.sitio!.nome} <span className={`ci-tag ${s.naoSeAplica ? "na" : s.concluido ? "ok" : "pend"}`}>{s.naoSeAplica ? "Não produz leite" : s.concluido ? "Concluído" : "Pendente"}</span>
            </button>)}
          </div>}
        </header>
        <div className="ci-corpo">
          {erro && <p role="alert" className="ci-erro">{erro}</p>}
          {eixo.podeNaoSeAplicar && escopo.sitio && <div className="ci-aplica">
            <ConfirmacaoCiencia id={`ci-aplica-${eixo.id}-${sitio}`} checked={!escopo.naoSeAplica} disabled={salvando === "aplica"} centralizado
              descricao="Desligue para sítios só de recria ou corte. O eixo deixa de cobrar itens deste sítio."
              onChange={(produz) => void marcar("aplica", { tipo: "NAO_SE_APLICA", item: eixo.id, propriedadeId: sitio, marcado: !produz })}>
              <strong>{escopo.sitio.nome} produz leite</strong>
            </ConfirmacaoCiencia>
          </div>}
          {!escopo.naoSeAplica && <>
            {essenciais.length > 0 && <table className="ci-tabela"><thead><tr><th>O que configurar</th><th>Situação</th><th><span className="sr-only">Ações</span></th></tr></thead><tbody>{essenciais.map(linha)}</tbody></table>}
            {opcionais.length > 0 && <><h3 className="ci-secao">Opcional — pode deixar para depois</h3><table className="ci-tabela"><tbody>{opcionais.map(linha)}</tbody></table></>}
          </>}
        </div>
        <footer className="ci-rodape">
          <Button variant="ghost" className="ci-acao-leve" onClick={() => void sair()}>Sair e continuar depois</Button>
          <div className="ci-rodape-dir">
            {anterior && <Button variant="secondary" onClick={() => irPara(anterior.id)}>Voltar</Button>}
            {proximo ? <Button onClick={() => irPara(proximo.id)}>Próximo eixo: {EIXOS_TEXTO[proximo.id].nome}</Button> : <Button onClick={() => navegarPara("/configuracoes")}>Concluir</Button>}
          </div>
        </footer>
      </section>
    </div>
  </div>;
}
