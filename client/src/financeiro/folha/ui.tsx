import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { codigoOperacao } from "../../estoque/navegacao";
import { navegarPara } from "../../router";
import { ErrorBox, Paginacao } from "../financeiro-ui";
import { linkOperacaoFinanceira } from "../navegacao";
import type { ResultadoPaginado } from "./api";

export const mensagemFalha = (erro: unknown) => erro instanceof Error ? erro.message : String(erro);
export { nomeMes as competenciaPorExtenso } from "../lib/calendario";

export function useConsultaFolha<T>(consultar: (signal: AbortSignal) => Promise<T>, ativa = true) {
  const [revisao, setRevisao] = useState(0);
  const [estado, setEstado] = useState<{ consulta: typeof consultar; revisao: number; dados: T | null; erro: string | null }>();
  useEffect(() => {
    if (!ativa) return;
    const controle = new AbortController();
    consultar(controle.signal)
      .then(dados => {
        if (!controle.signal.aborted) setEstado({ consulta: consultar, revisao, dados, erro: null });
      })
      .catch(erro => {
        if (!controle.signal.aborted) setEstado({ consulta: consultar, revisao, dados: null, erro: mensagemFalha(erro) });
      });
    return () => controle.abort();
  }, [consultar, revisao, ativa]);
  const atual = ativa && estado?.consulta === consultar && estado.revisao === revisao ? estado : undefined;
  return {
    dados: atual?.dados ?? null,
    erro: atual?.erro ?? null,
    carregando: ativa && !atual,
    recarregar: () => setRevisao(n => n + 1),
  };
}

/** Uma tentativa pendente bloqueia cliques e a mesma intenção conserva a chave nos reenvios. */
export function useGravacaoFolha() {
  const emCurso = useRef(false);
  const ultimaIntencao = useRef<{ assinatura: string; chave: string }>();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function chavePara(dados: unknown) {
    const assinatura = JSON.stringify(dados);
    if (ultimaIntencao.current?.assinatura !== assinatura) {
      ultimaIntencao.current = { assinatura, chave: crypto.randomUUID() };
    }
    return ultimaIntencao.current.chave;
  }

  async function executar<T>(comando: () => Promise<T>, aoFalhar?: (erro: unknown) => void) {
    if (emCurso.current) return null;
    emCurso.current = true;
    setOcupado(true);
    setErro(null);
    try {
      return await comando();
    } catch (falha) {
      setErro(mensagemFalha(falha));
      aoFalhar?.(falha);
      return null;
    } finally {
      emCurso.current = false;
      setOcupado(false);
    }
  }

  return { ocupado, erro, setErro, executar, chavePara, emCurso };
}

export function EstadoLeitura({ erro, carregando, recarregar }: { erro: string | null; carregando: boolean; recarregar: () => void }) {
  if (carregando) return <p className="p-5 text-sm text-muted-foreground" role="status">Carregando…</p>;
  if (!erro) return null;
  return <div className="space-y-3 p-5"><ErrorBox erro={erro} /><Button variant="outline" onClick={recarregar}>Tentar novamente</Button></div>;
}

export function PaginacaoFolha<T>({ dados, rotulo, onPagina }: { dados: ResultadoPaginado<T>; rotulo: string; onPagina: (pagina: number) => void }) {
  return <Paginacao pagina={dados.pagina} porPagina={dados.porPagina} total={dados.total} totalPaginas={Math.ceil(dados.total / dados.porPagina)}
    onPagina={onPagina} rotulo={rotulo} ocultarResumoPaginaUnica className="px-4" />;
}

export function abrirLink(evento: MouseEvent<HTMLAnchorElement>, acao: () => void) {
  if (evento.button || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return;
  evento.preventDefault();
  acao();
}

export function LinkOperacaoFolha({ id, numero, retorno, sitio, children, rotuloAcessivel }: { id: string; numero: number; retorno: string; sitio: number; children?: ReactNode; rotuloAcessivel?: string }) {
  const href = enderecoOperacaoFolha(id, retorno, sitio);
  return <Button variant="outline" asChild className="min-h-10">
    <a href={href} aria-label={rotuloAcessivel ?? `Abrir ${codigoOperacao(numero)}`} onClick={e => abrirLink(e, () => navegarPara(href))}>
      {children ?? codigoOperacao(numero)}
    </a>
  </Button>;
}

export function enderecoOperacaoFolha(id: string, retorno: string, sitio: number) {
  const destino = linkOperacaoFinanceira(id, retorno);
  return `${destino}${destino.includes("?") ? "&" : "?"}${new URLSearchParams({ propriedadeId: String(sitio) })}`;
}
