import { nomeExame, camposExameParaExibicao } from "../sanidade/nomeExame";
import { CustosDiretos } from "../custos/CustosDiretos";
import { ColostroCria } from "./ColostroCria";
import { nomeCampoExame } from "../sanidade/CamposExame";
import { CorrigirFato } from "./CorrigirFato";
import { getUsuario } from "../../../lib/auth";
import { temAcessoArea } from "../../../lib/areas";
import { useState } from "react";
import { AnularFato } from "./AnularFato";
import { Button, brl, Modal, Pill } from "../../../financeiro/financeiro-ui";
import { navegarPara } from "../../../router";
import { LinkHistorico, materialDaTentativa, textoOrigemManejo } from "./HistoricoReprodutivo";
import { rotulosReprodutivos, type FatoHistorico } from "./fatos-historico";
import { urlParticipacaoReprodutiva } from "./ProtocolosReprodutivosAnimal";

const origens: Record<string, string> = { ESTOQUE: "Estoque do sítio", DOCUMENTADA: "Origem documentada", SERVICO: "Incluído em serviço", MANUAL: "Registro manual" };
export function DetalheFato({
  fato,
  onFechar,
  podeLancar,
  onMudou,
  naFicha = false,
}: {
  fato: FatoHistorico;
  onFechar: () => void;
  podeLancar: boolean;
  onMudou: () => void;
  naFicha?: boolean;
}) {
  const [corrigindo, setCorrigindo] = useState(false);
  const [custosAbertos, setCustosAbertos] = useState(false);
  const [anulando, setAnulando] = useState(false);
  const usuario = getUsuario();
  const podeFinanceiro =
    !!usuario && temAcessoArea(usuario.areas, "financeiro", !!usuario.dono);
  const podeVerValores =
    podeFinanceiro &&
    (!!usuario?.dono || !!usuario?.flags.includes("verValores"));
  const tentativa = fato.grupo === "Tentativa";
  const origem = fato.origemMaterial ?? (tentativa ? undefined : fato.origem);
  const procedimento = fato.tipo ?? fato.resultado;
  const snapshot = fato.geneticaSnapshot;
  const usouEstoque = fato.origemMaterial === "ESTOQUE" || !!fato.movimentoEstoqueId;
  const material = materialDaTentativa(fato);
  const partidaId = fato.materialUtilizado?.partida?.id ?? snapshot?.material?.partida?.id ?? fato.partidaId;
  const vinculo = fato.vinculoProtocolo;
  const participacaoId = vinculo?.participacaoId ?? fato.participacao?.id;
  const participacao = fato.participacao?.id === participacaoId ? fato.participacao : undefined;
  const etapa = participacao && (!vinculo?.tarefaId || fato.etapa?.tarefaId === vinculo.tarefaId) ? fato.etapa : undefined;
  const sitioDoRegistro = fato.propriedadeId ?? vinculo?.propriedadeId ?? participacao?.propriedadeId ?? undefined;
  const destinoParticipacao = participacaoId && urlParticipacaoReprodutiva(
    { id: participacaoId, programacao: null }, sitioDoRegistro, etapa?.id, vinculo?.tarefaId ?? etapa?.tarefaId ?? undefined,
  );
  const produtoId = snapshot?.material?.produtoId;
  const rotuloGenitor = (g: NonNullable<typeof snapshot>["pai"], ausente: string) =>
    g?.nome || g?.brinco || g?.codigo || (g?.id ? (g.externo ? "Genitor externo" : "Animal da fazenda") : ausente);
  if (custosAbertos && fato.propriedadeId != null && podeVerValores)
    return <Modal titulo="Custos da tentativa" eyebrow="" width="max-w-4xl" onClose={() => setCustosAbertos(false)}>
      <div className="min-w-0 p-4"><CustosDiretos tentativaId={fato.id} propriedadeId={fato.propriedadeId} podeLancar={podeLancar} secoesEstaticas={naFicha} /></div>
    </Modal>;
  if (corrigindo)
    return (
      <CorrigirFato
        tipo="parto"
        id={fato.id}
        animalId={fato.animalId}
        propriedadeId={fato.propriedadeId}
        tipoPartoInicial={fato.tipo}
        gestacaoInicial={fato.gestacaoId}
        onFechar={() => setCorrigindo(false)}
        onSalvo={onMudou}
      />
    );
  if (anulando)
    return (
      <AnularFato
        tipo={
          {
            Tentativa: "tentativas",
            Avaliação: "avaliacoes",
            Parto: "partos",
            "Situação inicial": "situacoes-iniciais",
            Restrição: "restricoes",
          }[fato.grupo] ?? "tentativas"
        }
        id={fato.id}
        propriedadeId={fato.propriedadeId}
        onFechar={() => setAnulando(false)}
        onSalvo={onMudou}
      />
    );
  return (
    <Modal
      titulo={`${fato.grupo} · ${fato.data.slice(0, 10).split("-").reverse().join("/")}`}
      width="max-w-3xl"
      eyebrow=""
      onClose={onFechar}
    >
      <div className="p-5 space-y-4">
        <Pill>{fato.status === "VALIDO" ? "Válido" : rotulosReprodutivos[fato.status ?? ""] ?? fato.status ?? "Registrado"}</Pill>
        {(snapshot || (tentativa && (material.nome || material.produto || material.partida || partidaId))) && <section className="grid min-w-0 gap-3 rounded-lg border border-border bg-surface-2 p-4">
          <h3 className="font-semibold">{snapshot ? "Genética na data da tentativa" : "Material utilizado"}</h3>
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            {[
              ["Material do catálogo", material.nome ?? (!usouEstoque ? material.produto : null)],
              ["Produto utilizado", usouEstoque && material.produto !== material.nome ? material.produto : null],
              ["Lote / partida", material.partida ?? (partidaId ? "Partida registrada" : null)],
              ["Pai genético", snapshot && rotuloGenitor(snapshot.pai, "Não informado")],
              ["Mãe genética", snapshot && rotuloGenitor(snapshot.mae, "Não informada")],
              ["Receptora", snapshot?.receptora?.brinco || (snapshot?.receptoraId === fato.animalId ? "Animal desta ficha" : null)],
              ["Origem documentada", snapshot?.justificativaSemOrigem],
            ].filter(([, valor]) => valor).map(([rotulo, valor]) => <div key={rotulo} className="min-w-0 break-words"><dt className="text-ink-3">{rotulo}</dt><dd>{valor}</dd></div>)}
          </dl>
        </section>}
        {fato.grupo === "Parto" && fato.tentativaConfirmadaId && <Button type="button" secondary onClick={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete("fatoId");
          url.searchParams.set("tentativaId", fato.tentativaConfirmadaId!);
          navegarPara(`/pecuaria/rebanho/animais/${fato.animalId}${url.search}#reproducao`);
        }}>Abrir tentativa vinculada</Button>}
        {fato.exame && <section className="rounded-lg border border-border p-4"><h3 className="font-semibold">{nomeExame(fato.exame.tipoExameId, fato.exame.formatoSnapshot.nome ?? "Exame reprodutivo")}</h3><p className="text-sm">Finalidades: {fato.exame.finalidades.map(f => ({APTIDAO_REPRODUTIVA:"Aptidão",DIAGNOSTICO:"Diagnóstico",RECONFIRMACAO:"Reconfirmação",SEXAGEM:"Sexagem"} as Record<string,string>)[f] ?? f).join(" · ")}</p><p className="text-sm">{fato.exame.realizacao === "NAO_REALIZADO" ? "Exame não realizado" : "Exame realizado"}</p><dl className="grid gap-3 mt-3">{fato.exame.resultados.map(r => { const campo=camposExameParaExibicao(fato.exame?.tipoExameId, fato.exame?.formatoSnapshot.campos ?? []).find(c => c.codigo===r.campo); const rotulos:Record<string,string>={POSITIVO:"Gestação confirmada",NEGATIVO:"Gestação não confirmada",INCONCLUSIVO:"Inconclusivo",M:"Macho",F:"Fêmea"}; return <div key={r.campo}><dt className="text-sm text-ink-3">{nomeCampoExame(campo ?? {codigo:r.campo})}</dt><dd>{typeof r.valor === "boolean" ? r.valor ? "Sim" : "Não" : ["CONCLUSAO_GESTACIONAL","SEXO_FETAL"].includes(r.campo) ? rotulos[String(r.valor)] ?? String(r.valor) : String(r.valor)}{r.unidade ? ` ${r.unidade}` : ""}</dd></div>; })}</dl></section>}
        {fato.resultadoAptidao && <section><h3>Aptidão no exame</h3><p>{({ APTO: "Apta", NAO_APTO: "Não apta", INCONCLUSIVO: "Inconclusiva" } as Record<string,string>)[fato.resultadoAptidao]}</p>{fato.retornoAptidaoEm && <p>Retorno de aptidão: {fato.retornoAptidaoEm.slice(0,10).split("-").reverse().join("/")}</p>}</section>}
        <dl className="grid grid-cols-1 gap-4 break-words text-sm sm:grid-cols-2">
          <div>
            <dt className="text-ink-3">Procedimento / resultado</dt>
            <dd>{procedimento ? rotulosReprodutivos[procedimento] ?? procedimento : "—"}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Ordem registrada da tentativa</dt>
            <dd>
              {fato.ordem == null ? "Não informada" : `${fato.ordem}ª`}
            </dd>
          </div>
          {tentativa && <div>
            <dt className="text-ink-3">Origem do manejo</dt>
            <dd>{textoOrigemManejo(fato)}</dd>
          </div>}
          <div>
            <dt className="text-ink-3">Origem do material</dt>
            <dd>{origem ? origens[origem] ?? origem : tentativa ? "Não informada" : "—"}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Quantidade</dt>
            <dd>{material.quantidade ?? "Não informada"}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Responsável</dt>
            {/* Sem vínculo com uma pessoa da fazenda, o nome é o que foi digitado (alguém de fora ou registro anterior, #404). */}
            <dd>{fato.responsavel ? <>{fato.responsavel}{fato.responsavelUsuarioId == null && <span className="ml-1.5 rounded-full bg-muted px-2 text-xs text-ink-3">nome informado</span>}</> : "Não informado"}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Lançado por</dt>
            <dd>
              {fato.criadoEm?.slice(0, 10) ?? "—"} ·{" "}
              {fato.criadoPorId == null
                ? "Autoria histórica não informada"
                : `Usuário ${fato.criadoPorId}`}
            </dd>
          </div>
          {podeVerValores && fato.valorProdutoAtribuido != null && (
            <div>
              <dt className="text-ink-3">Custo do material</dt>
              <dd>{brl(fato.valorProdutoAtribuido)}</dd>
            </div>
          )}
          {podeVerValores && fato.valorServicoAtribuido != null && (
            <div>
              <dt className="text-ink-3">Valor de serviço atribuído</dt>
              <dd>{brl(fato.valorServicoAtribuido)}</dd>
            </div>
          )}
        </dl>
        {fato.grupo === "Tentativa" && fato.propriedadeId != null && podeVerValores && <Button secondary onClick={() => setCustosAbertos(true)}>Consultar composição dos custos</Button>}
        {fato.grupo === "Parto" && <section className="grid gap-3 rounded-lg border border-border p-4"><h3 className="font-semibold">Parto e pós-parto</h3><dl className="grid grid-cols-2 gap-3 text-sm">{[
          ["Desfecho", fato.desfecho ?? (fato.tipo === "ABORTO" ? "Aborto" : fato.tipo === "NORMAL" || fato.tipo === "DISTOCICO" || fato.tipo === "NATIMORTO" ? "Nascimento" : "Não informado")],
          ["Horário", fato.ocorridoEm ? `${new Date(fato.ocorridoEm).toLocaleTimeString("pt-BR", {hour:"2-digit",minute:"2-digit"})}${fato.horarioEstimado ? " · estimado" : ""}` : "Não informado"],
          ["Parto induzido", fato.induzido == null ? "Não informado" : fato.induzido ? "Sim" : "Não"],
          ["Dificuldade", fato.dificuldade == null ? "Não informada" : fato.dificuldade ? "Sim" : "Não"],
          ["Assistência", fato.assistenciaDescricao || "Não informada"],
          ["Grau de RP", fato.grauRetencaoPlacenta == null ? "Não informado" : String(fato.grauRetencaoPlacenta)],
          ["Retenção de placenta", fato.retencaoPlacenta == null ? "Não informada" : fato.retencaoPlacenta ? "Sim" : "Não"],
        ].map(([rotulo,valor])=><div key={rotulo}><dt className="text-ink-3">{rotulo}</dt><dd>{valor}</dd></div>)}</dl>{fato.vinculosPesagem?.filter(v=>!v.revogadoEm).map(v=><p key={v.id} className="text-sm">{v.sujeito === "MATRIZ" ? "Peso da matriz" : "Peso da cria"}: {v.pesagem.pesoKg} kg · pesagem em {v.pesagem.data.slice(0,10).split("-").reverse().join("/")}</p>)}{fato.examesPosParto?.map(exame=><div key={exame.id} className="text-sm rounded border border-border p-2"><p>Escore de condição corporal (ECC) · {exame.data.slice(0,10)} · {exame.status}</p><dl className="grid grid-cols-2 gap-2">{exame.resultados.map(r=><div key={r.campo}><dt className="text-ink-3">{({ESCORE:"Escore",ESCALA_MIN:"Mínimo da escala",ESCALA_MAX:"Máximo da escala",ESCALA_DESCRICAO:"Escala"} as Record<string,string>)[r.campo]??r.campo}</dt><dd>{String(r.valor)}</dd></div>)}</dl></div>)}{fato.ocorrenciasRetencaoPlacenta?.map(o=><p key={o.id} className="text-sm">Ocorrência vinculada: {o.doenca.nome}</p>)}</section>}
        <p className="text-sm">
          {fato.motivo ??
            fato.observacao ??
            fato.anotacaoOriginal ??
            "Sem observação"}
        </p>
        {fato.crias?.map((c, i) => (
          <div key={i} className="border border-border p-3 rounded-lg text-sm">
            Cria {i + 1} · {c.viva ? "Viva" : "Sem sobrevivência"} ·{" "}
            {c.sexo === "F" ? "Fêmea" : "Macho"} · Peso ao nascer: {c.pesoKg == null ? "Não informado" : `${c.pesoKg} kg`}
            {c.viva && c.id && fato.propriedadeId && fato.status !== "ANULADO" && <ColostroCria criaId={c.id} propriedadeId={fato.propriedadeId} dataParto={fato.data} podeLancar={podeLancar} onMudou={onMudou}/>}
            {c.animalId && (
              <Button
                secondary
                onClick={() =>
                  navegarPara(`/pecuaria/rebanho/animais/${c.animalId}`)
                }
              >
                Abrir cadastro da cria
              </Button>
            )}
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          {destinoParticipacao && <LinkHistorico href={destinoParticipacao}>Ver participação no protocolo</LinkHistorico>}
          {usouEstoque && produtoId && (
            <Button
              secondary
              onClick={() =>
                navegarPara(`/estoque/produtos/${encodeURIComponent(produtoId)}${partidaId ? `?partidaId=${encodeURIComponent(partidaId)}` : ""}`)
              }
            >
              Material no estoque
            </Button>
          )}
          {usouEstoque && fato.movimentoEstoqueId && fato.propriedadeId != null && (
            <LinkHistorico href={`/estoque?movimentoId=${encodeURIComponent(fato.movimentoEstoqueId)}&propriedadeId=${fato.propriedadeId}`}>Ver movimento de estoque</LinkHistorico>
          )}
          {podeFinanceiro && fato.operacaoServicoId && (
            <Button
              secondary
              onClick={() =>
                navegarPara(`/financeiro/operacoes/${fato.operacaoServicoId}`)
              }
            >
              Serviço associado
            </Button>
          )}
          {podeLancar &&
            fato.grupo === "Parto" &&
            fato.status !== "ANULADO" && (
              <Button secondary onClick={() => setCorrigindo(true)}>
                Corrigir / completar parto
              </Button>
            )}
          {podeLancar && fato.grupo!=="Gestação" && fato.status !== "ANULADO" && (
            <Button danger onClick={() => setAnulando(true)}>
              Conferir anulação
            </Button>
          )}
          <Button secondary onClick={onFechar}>
            Fechar
          </Button>
        </div>
      </div>
    </Modal>
  );
}
