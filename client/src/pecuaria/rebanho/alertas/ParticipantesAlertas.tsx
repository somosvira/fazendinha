import { EsqueletoTabela } from "@/components/Esqueleto";
import { useConsultaCuidados } from "./useConsultaCuidados";
import { podeLancarPecuaria } from "../../../lib/areas";
import { ConsultaOperacional } from "@/components/ConsultaOperacional";
import { AplicacaoColetivaAlertas } from "./AplicacaoColetivaAlertas";
import { alternarSelecao } from "./coletivo";
import { getUsuario } from "../../../lib/auth";
import { avisarAlteracaoAlertas } from "./api";
import { useEffect, useState, useCallback } from "react";
import {
  Button,
  ErrorBox,
  PageHeader,
  PaginaFinanceira,
  Panel,
  Paginacao,
  Pill,
  type ColunaTabela,
  Empty,
} from "@/financeiro/financeiro-ui";
import { BarraConsulta } from "@/financeiro/BarraConsulta";
import { BuscaLista } from "@/components/BuscaLista";
import { CampoFiltro } from "@/financeiro/PainelFiltros";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { useRascunhoConsulta } from "@/financeiro/useRascunhoConsulta";
import { navegarPara } from "../../../router";
import { listarLotes } from "../api";
import { consultarParticipantes, type ParticipanteAlerta, type FiltrosAlertas, type DisposicaoAlertas } from "./api";
import { filtrosDaUrl, retornoAlertas, rotuloSituacao } from "./consulta";
import { DetalheAlerta } from "./DetalheAlerta";
import { ICONES_TABELA } from "../../../components/iconesTabela";
export function ParticipantesAlertas() {
  const usuario = getUsuario(),
    podeLancar = podeLancarPecuaria(usuario);
  const [selecionados, setSelecionados] = useState<string[]>([]),
    [aplicando, setAplicando] = useState(false),
    [erroSelecao, setErroSelecao] = useState<string | null>(null);
  const parametros = new URLSearchParams(window.location.search),
    chave = parametros.get("cuidado") ?? "",
    retorno = retornoAlertas();
  const [f, setF] = useState<FiltrosAlertas>(filtrosDaUrl),
    [versao, setVersao] = useState(0),
    [detalhe, setDetalhe] = useState<ParticipanteAlerta | null>(null),
    [lotes, setLotes] = useState<{ id: string; nome: string }[]>([]);
  useEffect(() => {
    setSelecionados([]);
    setAplicando(false);
    setErroSelecao(null);
  }, [chave, f, versao]);
  const aplicar = (v: FiltrosAlertas) => {
    setF(v);
    const u = new URL(window.location.href);
    for (const k of ["busca", "loteId", "disposicao", "pagina"]) {
      const valor = v[k as keyof FiltrosAlertas];
      if (valor !== undefined && valor !== "") u.searchParams.set(k, String(valor));
      else u.searchParams.delete(k);
    }
    window.history.replaceState(window.history.state, "", u.pathname + u.search);
  };
  const r = useRascunhoConsulta(
    { loteId: f.loteId ?? "", disposicao: f.disposicao ?? "ATENCAO" },
    { loteId: "", disposicao: "ATENCAO" },
    (v) => aplicar({ ...f, ...v, disposicao: v.disposicao as DisposicaoAlertas, pagina: 1 }),
  );
  const DISPOSICOES = [
    { valor: "ATENCAO", texto: "Pendentes" },
    { valor: "PROXIMOS", texto: "Próximos" },
    { valor: "PROGRAMADOS", texto: "Programados / adiados" },
    { valor: "HISTORICO", texto: "Atendidos / encerrados" },
  ];
  const consultar = useCallback(
    (filtros: FiltrosAlertas, signal: AbortSignal) => consultarParticipantes(chave, filtros, signal),
    [chave],
  );
  const { dados, erro } = useConsultaCuidados(f, versao, consultar);
  const [erroLotes, setErroLotes] = useState<string | null>(null);
  useEffect(() => {
    let ativo = true;
    listarLotes()
      .then((v) => {
        if (ativo) setLotes(v);
      })
      .catch(() => {
        if (ativo) setErroLotes("Não foi possível carregar os lotes.");
      });
    const restaurar = () => setF(filtrosDaUrl());
    window.addEventListener("popstate", restaurar);
    return () => {
      ativo = false;
      window.removeEventListener("popstate", restaurar);
    };
  }, []);
  const colunas: ColunaTabela<ParticipanteAlerta>[] = [
    ...(podeLancar
      ? [
          {
            chave: "selecionar",
            titulo: "Selecionar",
            larguraMinima: 80,
            celula: (i: ParticipanteAlerta) => (
              <input
                type="checkbox"
                aria-label={`Selecionar ${i.brinco}`}
                checked={selecionados.includes(i.id)}
                disabled={!["PENDENTE", "PROXIMO", "ADIADO", "ATRASADO"].includes(i.situacao)}
                onChange={() => {
                  try {
                    setSelecionados(alternarSelecao(selecionados, i.id));
                    setErroSelecao(null);
                  } catch (e) {
                    setErroSelecao((e as Error).message);
                  }
                }}
              />
            ),
          },
        ]
      : []),
    {
      chave: "animal",
      titulo: "Animal",
      principal: true,
      larguraMinima: 180,
      celula: (i) => (
        <strong>
          {i.brinco}
          {i.nome ? ` · ${i.nome}` : ""}
        </strong>
      ),
    },
    { chave: "lote", titulo: "Lote", larguraMinima: 140, celula: (i) => i.loteNome ?? "Sem lote atual" },
    { chave: "motivo", titulo: "Motivo", larguraMinima: 240, larguraFlexivel: true, celula: (i) => i.motivo },
    {
      chave: "situacao",
      titulo: "Situação",
      larguraMinima: 150,
      celula: (i) => <Pill>{rotuloSituacao(i.situacao)}</Pill>,
    },
    {
      chave: "acoes",
      titulo: "Ações",
      larguraMinima: 140,
      acoes: true,
      celula: (i) => (
        <Button secondary onClick={() => setDetalhe(i)}>
          Ver detalhes
        </Button>
      ),
    },
  ];
  return (
    <PaginaFinanceira>
      <PageHeader
        titulo={dados?.itens[0]?.titulo ?? "Participantes do cuidado"}
        acao={
          <Button secondary onClick={() => navegarPara(retorno)}>
            {retorno.includes("/historico") ? "Voltar ao histórico" : "Voltar aos cuidados"}
          </Button>
        }
      />
      <Panel className="overflow-hidden">
        <BarraConsulta
          acao={
            podeLancar ? (
              <>
                <span>{selecionados.length} selecionados</span>
                <Button disabled={!selecionados.length || !dados} onClick={() => setAplicando(true)}>
                  Registrar seleção
                </Button>
                {selecionados.length > 0 && (
                  <Button secondary onClick={() => setSelecionados([])}>
                    Limpar seleção
                  </Button>
                )}
              </>
            ) : undefined
          }
          erroFiltros={erroLotes}
          edicaoFiltros={r}
          criterios={[
            ...(f.disposicao && f.disposicao !== "ATENCAO"
              ? [
                  {
                    id: "disposicao",
                    rotulo: DISPOSICOES.find((o) => o.valor === f.disposicao)?.texto ?? "Situação",
                    limpar: () => aplicar({ ...f, disposicao: "ATENCAO", pagina: 1 }),
                  },
                ]
              : []),
            ...(f.loteId
              ? [
                  {
                    id: "lote",
                    rotulo: lotes.find((l) => l.id === f.loteId)?.nome ?? "Lote selecionado",
                    limpar: () => aplicar({ ...f, loteId: "", pagina: 1 }),
                  },
                ]
              : []),
          ]}
          adicionais={
            <>
              <CampoFiltro rotulo="Situação">
                <SelectCampo
                  aria-label="Situação"
                  value={r.rascunho.disposicao}
                  onValueChange={(v) => r.editar("disposicao", v)}
                >
                  {DISPOSICOES.map((o) => (
                    <option key={o.valor} value={o.valor}>
                      {o.texto}
                    </option>
                  ))}
                </SelectCampo>
              </CampoFiltro>
              <CampoFiltro rotulo="Lote">
                <SelectCampo aria-label="Lote" value={r.rascunho.loteId} onValueChange={(v) => r.editar("loteId", v)}>
                  <option value="">Todos os lotes</option>
                  {lotes.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.nome}
                    </option>
                  ))}
                </SelectCampo>
              </CampoFiltro>
            </>
          }
        >
          <BuscaLista
            maxLength={120}
            rotulo="Buscar animal neste cuidado"
            placeholder="Buscar identificação ou nome"
            valor={f.busca ?? ""}
            onChange={(busca) => aplicar({ ...f, busca, pagina: 1 })}
          />
        </BarraConsulta>
        {erroSelecao && (
          <div className="p-4">
            <ErrorBox erro={erroSelecao} />
          </div>
        )}
        {erro ? (
          <div className="p-5">
            <ErrorBox erro={erro} />
            <Button secondary onClick={() => setVersao((v) => v + 1)}>
              Tentar novamente
            </Button>
          </div>
        ) : !dados ? (
          <EsqueletoTabela label="Consultando participantes" className="p-5" />
        ) : (
          <>
            {dados.itens.length ? (
              <ConsultaOperacional
                icone={ICONES_TABELA.animal}
                colunas={colunas}
                itens={dados.itens}
                chaveDe={(i) => i.id}
                onAbrir={setDetalhe}
                rotulo="Participantes do cuidado"
              />
            ) : (
              <Empty>
                Nenhum participante neste recorte.
                {f.busca && (
                  <Button secondary onClick={() => aplicar({ ...f, busca: "", pagina: 1 })}>
                    Limpar busca
                  </Button>
                )}
              </Empty>
            )}
            <Paginacao
              pagina={dados.pagina}
              totalPaginas={Math.max(1, Math.ceil(dados.total / dados.tamanho))}
              total={dados.total}
              porPagina={dados.tamanho}
              substantivo="participantes"
              rotulo="Paginação dos participantes"
              idSelect="pagina-participantes-alertas"
              onPagina={(pagina) => aplicar({ ...f, pagina })}
            />
          </>
        )}
      </Panel>
      {detalhe && (
        <DetalheAlerta
          id={detalhe.id}
          propriedadeId={detalhe.propriedadeId ?? undefined}
          onFechar={() => setDetalhe(null)}
          onAtualizado={() => setVersao((v) => v + 1)}
        />
      )}
      {aplicando && dados && (
        <AplicacaoColetivaAlertas
          participantes={dados.itens.filter((i) => selecionados.includes(i.id))}
          onFechar={() => setAplicando(false)}
          onSalvo={() => {
            setAplicando(false);
            setSelecionados([]);
            setVersao((v) => v + 1);
            avisarAlteracaoAlertas();
          }}
        />
      )}
    </PaginaFinanceira>
  );
}
