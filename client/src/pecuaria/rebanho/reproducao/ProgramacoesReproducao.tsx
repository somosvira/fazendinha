import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { EsqueletoTabela } from "@/components/Esqueleto";
import { Button, ErrorBox } from "@/financeiro/financeiro-ui";
import { navegarPara } from "@/router";
import { obterMatrizesProgramacao, type MatrizProgramacao } from "./api";
import { urlConsultaComSitio } from "./contexto-consulta";
import { Iatf } from "./Iatf";

type Props = Pick<ComponentProps<typeof Iatf>,
  "podeLancar" | "programacaoId" | "paginaProgramacao" | "onCancelarProgramacao" | "onFecharDetalhe"
> & { propriedadeId: number | null };

/** A prévia do protocolo valida as regras. Aqui só precisamos identificar as
 * candidatas e sinalizar se a seleção tem alguma restrição vigente. */
export function ProgramacoesReproducao({ propriedadeId, ...props }: Props) {
  const [animais, setAnimais] = useState<MatrizProgramacao[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const atual = useRef<AbortController>();
  const carregar = useCallback(async () => {
    atual.current?.abort();
    const controller = new AbortController();
    atual.current = controller;
    setErro(null);
    setAnimais(null);
    try {
      const dados = await obterMatrizesProgramacao(propriedadeId, controller.signal);
      if (!controller.signal.aborted) setAnimais(dados);
    } catch (falha) {
      if (!controller.signal.aborted) setErro(falha instanceof Error ? falha.message : "Não foi possível consultar as matrizes.");
    }
  }, [propriedadeId]);
  useEffect(() => {
    void carregar();
    return () => atual.current?.abort();
  }, [carregar]);

  function abrir(id: string) {
    const retorno = props.paginaProgramacao
      ? new URLSearchParams(window.location.search).get("retorno")
      : window.location.pathname + window.location.search;
    const origem = retorno?.startsWith("/pecuaria/") ? retorno : "/pecuaria/reproducao?rotina=programacoes";
    navegarPara(urlConsultaComSitio(`/pecuaria/reproducao/programacoes/${id}?retorno=${encodeURIComponent(origem)}`, propriedadeId ?? undefined));
  }
  return <div className="space-y-5">
    <ErrorBox erro={erro} />
    {erro && <Button secondary onClick={() => void carregar()}>Tentar novamente</Button>}
    {!erro && !animais && <EsqueletoTabela label="Carregando programações" />}
    {animais && <Iatf {...props} propriedadeId={propriedadeId ?? undefined}
      solicitarProgramacao={props.paginaProgramacao} acaoProgramarNoCabecalho={!props.programacaoId}
      animais={animais} onMudou={carregar} onAbrirProgramacao={abrir} />}
  </div>;
}
