import { diaOperacional } from "../lib/diaOperacional";
import { nomeExame } from "./nomeExame";
import { useState } from "react";
import type { VisaoAgenda } from "../../../components/ControleVisaoAgenda";
import { CalendarDays } from "lucide-react";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { diasDoCalendario } from "../../../lib/calendario";
import { AgendaMensal } from "../../../components/AgendaMensal";
import { navegarPara } from "../../../router";
import {
  PaginacaoLocal,
  usePaginacaoLocal,
} from "../../../components/PaginacaoLocal";
import { LinkInterno } from "../../../components/LinkInterno";
import { SecaoGeralAnimal } from "../components/SecaoGeralAnimal";
import type { PropsConsultaSanitaria } from "./HistoricoSanitario";
import type { TarefaRodada } from "./rodadas-api";
import {
  enderecoSanidadeFicha,
  useAgoraSanitario,
  useColecaoFichaSanitaria,
} from "./consultaFichaSanitaria";
import { rotuloTarefaSanitaria } from "./IndicadoresSanitarios";
import { dataSanitaria } from "./rotulos";
import "./ficha-sanitaria-consultas.css";
import { EsqueletoTabela } from "../../../components/Esqueleto";

export function AgendaSanitaria({
  animalId,
  loteId,
  abrir,
  recarregarEm,
}: PropsConsultaSanitaria) {
  const agora = useAgoraSanitario();
  const hoje = diaOperacional(agora);
  const [mes, setMes] = useState(() => hoje.slice(0, 7));
  const [modo, setModo] = useState<VisaoAgenda>("calendario");
  const dias = diasDoCalendario(mes);
  const q = new URLSearchParams({
    ...(animalId ? { animalId } : {}),
    ...(loteId ? { loteId } : {}),
    de: dias[0].data,
    ate: dias[dias.length - 1].data,
    paginado: "true",
    ordenacaoTarefas: "data",
  });
  const { dados, erro, tentar } = useColecaoFichaSanitaria<TarefaRodada>(
    `/tarefas?${q}`,
    recarregarEm,
  );
  const itens = (dados ?? [])
    .filter((t) => t.previstaPara.startsWith(mes))
    .sort(
      (a, b) =>
        a.previstaPara.localeCompare(b.previstaPara) ||
        a.id.localeCompare(b.id),
    );
  const nome = (t: TarefaRodada) =>
    t.parametros.tipoAplicacaoNomeSnapshot ??
    (t.parametros.tipoExameNomeSnapshot ? nomeExame(t.parametros.tipoExameId, t.parametros.tipoExameNomeSnapshot) : undefined) ??
    t.execucao.protocolo.nome;
  const situacao = (t: TarefaRodada) =>
    rotuloTarefaSanitaria(t.situacao, t.previstaPara, hoje);
  /** No lote, tarefas iguais do mesmo dia viram uma linha só com a contagem de animais. */
  const agrupar = (lista: TarefaRodada[]) => {
    if (!loteId) return lista.map((t) => ({ t, animais: 1 }));
    const grupos = new Map<string, { t: TarefaRodada; ids: Set<string> }>();
    for (const t of lista) {
      const chave = `${t.previstaPara.slice(0, 10)}|${nome(t)}|${situacao(t)}`;
      const grupo = grupos.get(chave) ?? { t, ids: new Set<string>() };
      grupo.ids.add(t.execucao.animalId);
      grupos.set(chave, grupo);
    }
    return [...grupos.values()].map((g) => ({ t: g.t, animais: g.ids.size }));
  };
  const linhas = agrupar(itens);
  const paginacao = usePaginacaoLocal(
    linhas,
    `${animalId}|${loteId}|${mes}`,
    10,
  );
  const abrirTarefa = (t: TarefaRodada) =>
    abrir?.("tarefa", t.id, t.execucao.propriedadeId, t);
  const tarefa = (t: TarefaRodada, animais = 1) =>
    abrir ? (
      <button
        className="ficha-sanitaria-tarefa"
        type="button"
        onClick={() => abrirTarefa(t)}
      >
        <strong>{nome(t)}</strong>
        <span>{situacao(t)}</span>
        <small>{t.execucao.protocolo.nome}</small>
      </button>
    ) : (
      <LinkInterno
        area="pecuaria"
        href={enderecoSanidadeFicha("agenda", animalId, loteId)}
      >
        {nome(t)} · {animais > 1 ? `${animais} animais · ` : ""}{situacao(t)}
      </LinkInterno>
    );
  return (
    <SecaoGeralAnimal
      id="agenda-sanitaria"
      titulo="Agenda sanitária"
      icon={CalendarDays}
      acao={
        <LinkInterno
          area="pecuaria"
          aparencia="botao-primario"
          href={enderecoSanidadeFicha("agenda", animalId, loteId)}
        >
          Ver agenda
        </LinkInterno>
      }
    >
      <AgendaMensal
        mes={mes}
        onChangeMes={setMes}
        hoje={hoje}
        eventos={agrupar(dados ?? []).map(({ t, animais }) => ({
          id: t.id,
          data: t.previstaPara,
          titulo: nome(t),
          detalhe: `${animais > 1 ? `${animais} animais · ` : ""}${t.execucao.protocolo.nome}`,
          estado: situacao(t) === "Atrasada" ? { tipo: "atraso", rotulo: "Atrasada" }
            : t.situacao === "PENDENTE" ? undefined : { tipo: "concluido", rotulo: situacao(t) },
        }))}
        onAbrir={(evento) => {
          const t = dados?.find((x) => x.id === evento.id);
          if (!t) return;
          if (abrir) abrirTarefa(t);
          else navegarPara(enderecoSanidadeFicha("agenda", animalId, loteId));
        }}
        substantivo={["tarefa", "tarefas"]}
        vazio="Nenhuma tarefa sanitária neste mês."
        rotuloRegiao="Dias do calendário sanitário"
        rotuloLista="Tarefas sanitárias do mês"
        visao={modo}
        onChangeVisao={setModo}
        substituto={erro ? <div className="p-4"><ErrorBox erro={erro} /><Button secondary onClick={tentar}>Tentar novamente</Button></div>
          : !dados ? <EsqueletoTabela label="Carregando agenda" /> : undefined}
        lista={
          <>
            <ul
              className="divide-y divide-border"
              aria-label="Tarefas sanitárias do mês"
            >
              {paginacao.itens.map(({ t, animais }) => (
                <li key={t.id} className="ficha-sanitaria-tarefa-linha">
                  <time dateTime={t.previstaPara}>
                    {dataSanitaria(t.previstaPara)}
                  </time>
                  {tarefa(t, animais)}
                </li>
              ))}
            </ul>
            <PaginacaoLocal
              controles={paginacao.controles}
              substantivo="tarefas sanitárias"
              id="pagina-agenda-sanitaria"
            />
          </>
        }
      />
    </SecaoGeralAnimal>
  );
}
