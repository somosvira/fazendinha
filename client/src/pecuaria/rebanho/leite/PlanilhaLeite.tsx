import { ArrowLeft, ClipboardCheck, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { usePropriedadesConhecidas } from "@/api/propriedadesConhecidas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorBox } from "@/financeiro/financeiro-ui";
import { formatBRDateISO } from "@/lib/hoje";
import { executarComGuardaNavegacao } from "@/navegacaoGuardada";
import { RebanhoApiError } from "../api";
import { GuardaManejo, PlanilhaManejo, type ColunaManejo, type EdicaoManejo, type LinhaManejo } from "../manejo/PlanilhaManejo";
import { reqV4, type LactacaoReprodutiva } from "../reproducao/api";
import { salvarFolha } from "./api";
import { conferirMedicoes, conferirSecagem, prepararMedicao, prepararSecagem, type AcaoLeite, type EnvioLeite, type SecagemColetiva, type ValoresLeite } from "./lancamentoColetivo";
import { formatarLitros, lerLitros } from "./modelo";
import { RevisaoLeite } from "./RevisaoLeite";
import type { AnimalFolhaLeite, FolhaLeite, PosicaoOrdenha } from "./types";

const colunasMedicao: ColunaManejo[] = [
  { campo: "litros", titulo: "Litros (L)", tipo: "decimal", largura: 150, obrigatoria: l => l.valores.estado !== "NAO_ORDENHADO" },
  { campo: "estado", titulo: "Situação", tipo: "lista", largura: 190, placeholder: "Selecione", opcoes: [
    { valor: "MEDIDO", rotulo: "Medido" },
    { valor: "NAO_ORDENHADO", rotulo: "Não ordenhado" },
  ] },
  { campo: "motivo", titulo: "Motivo", largura: 260, limite: 500, obrigatoria: l => l.valores.estado === "NAO_ORDENHADO" },
];
const colunasSecagem: ColunaManejo[] = [
  { campo: "motivo", titulo: "Motivo da secagem", largura: 280, limite: 1000, obrigatoria: true },
  { campo: "horario", titulo: "Horário", tipo: "hora", largura: 145 },
  { campo: "pesoKg", titulo: "Peso (kg)", tipo: "decimal", largura: 150 },
];

interface Props {
  acao: AcaoLeite;
  animais: AnimalFolhaLeite[];
  folha: FolhaLeite;
  turno: PosicaoOrdenha;
  onRetirar: (id: string) => void;
  onProgresso: (salvos: string[]) => void;
  onVoltar: (salvos: string[]) => void;
}

const mensagem = (erro: unknown) => erro instanceof Error ? erro.message : "Falha ao registrar. Tente novamente.";
const semResposta = (erro: unknown, repeticao: boolean) => !(erro instanceof RebanhoApiError) ||
  erro.status === 408 || erro.status === 429 || erro.status >= 500 ||
  repeticao && [401, 403].includes(erro.status);

export function PlanilhaLeite({ acao, animais, folha, turno, onRetirar, onProgresso, onVoltar }: Props) {
  const { propriedadeId, dataOperacional: data } = folha;
  const secagem = acao === "secagem";
  const titulo = secagem ? "Registrar secagem" : "Registrar medições";
  const sitio = usePropriedadesConhecidas().find(s => s.id === propriedadeId);
  const [rascunhos, setRascunhos] = useState<Record<string, ValoresLeite>>({});
  const [correcao, setCorrecao] = useState("");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const [salvos, setSalvos] = useState<string[]>([]);
  const [versaoDesatualizada, setVersaoDesatualizada] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [revisao, setRevisao] = useState<EnvioLeite>();
  const [pendente, setPendente] = useState<EnvioLeite>();
  const enviando = useRef(false);
  const ativo = useRef(true);
  const chaves = useRef(new Map<string, string>());
  const cabecalho = useRef<HTMLHeadingElement>(null);
  const botaoRevisar = useRef<HTMLButtonElement>(null);
  const motivoRef = useRef<HTMLInputElement>(null);
  const formulario = useRef<HTMLFormElement>(null);
  useEffect(() => {
    ativo.current = true;
    cabecalho.current?.focus({ preventScroll: true });
    cabecalho.current?.scrollIntoView?.({ block: "center" });
    return () => { ativo.current = false; };
  }, []);

  function chave(dados: object) {
    const id = JSON.stringify(dados);
    const valor = chaves.current.get(id) ?? crypto.randomUUID();
    chaves.current.set(id, valor);
    return valor;
  }
  function editar(edicoes: EdicaoManejo[], origem: "digitacao" | "bloco" | "desfazer") {
    if (enviando.current || pendente || revisao) return;
    const novos = { ...rascunhos };
    const falhas = { ...erros };
    for (const { id, campo, valor } of edicoes) {
      if (salvos.includes(id)) throw new Error("O registro desta matriz já foi salvo.");
      if (origem === "bloco" && campo === "litros") lerLitros(valor);
      novos[id] = { ...novos[id], [campo]: valor };
      delete falhas[id];
    }
    setRascunhos(novos);
    setErros(falhas);
    setErro("");
  }

  const medicoes: NonNullable<ReturnType<typeof prepararMedicao>>[] = [];
  const secagens: SecagemColetiva[] = [];
  const falhas: string[] = [];
  const linhas = animais.map((a): LinhaManejo => {
    const id = a.animalId;
    const valores = rascunhos[id] ?? {};
    const linha: LinhaManejo = { id, animal: a.brinco, detalhe: a.nome ?? undefined, valores };
    if (salvos.includes(id)) return { ...linha, bloqueada: true, protegida: true, estado: "Salvo" };
    if (secagem && !a.lactacaoId) return { ...linha, bloqueada: true, estado: "Sem lactação na folha" };
    if (!secagem) {
      // Se houver litros, a situação é conhecida mesmo sem passar pelo seletor.
      if (valores.litros?.trim() && !valores.estado) linha.valores = { ...valores, estado: "MEDIDO" };
      const anterior = a.medicoes.find(m => m.posicaoId === turno.posicaoId);
      if (anterior && anterior.estado !== "PENDENTE") {
        const salvo = anterior.estado === "MEDIDO" ? formatarLitros(anterior.litros) : "Não ordenhado";
        linha.detalhe = [a.nome, `Salvo · ${salvo}`].filter(Boolean).join(" · ");
      }
    }
    if (!Object.values(valores).some(v => v.trim())) return { ...linha, estado: "Em branco" };
    linha.iniciada = true;
    try {
      if (secagem) secagens.push({ animalId: id, ...prepararSecagem(a, propriedadeId, data, valores) });
      else {
        const medicao = prepararMedicao(a, turno.posicaoId, valores);
        if (!medicao) return { ...linha, estado: "Sem alteração" };
        medicoes.push(medicao);
      }
    } catch (e) {
      falhas.push(`${a.brinco} · ${mensagem(e)}`);
      return { ...linha, estado: "Com pendência", erro: mensagem(e) };
    }
    return erros[id] ? { ...linha, estado: "Confira o envio", erro: erros[id] } : { ...linha, estado: "Pronto" };
  });
  const corrigindo = medicoes.some(m => m.correcao);
  const total = secagem ? secagens.length : medicoes.length;
  const vigentes = animais.length - salvos.length;
  const alterado = linhas.some(l => l.iniciada);
  function limpar(id: string) {
    if (enviando.current || pendente || revisao || salvos.includes(id)) return;
    if (!medicoes.some(item => item.correcao && item.medicao.animalId !== id)) setCorrecao("");
    setRascunhos(atuais => { const novos = { ...atuais }; delete novos[id]; return novos; });
    setErros(atuais => { const novos = { ...atuais }; delete novos[id]; return novos; });
    setErro("");
  }
  function retirar(id: string) {
    if (enviando.current || pendente || revisao || salvos.includes(id)) return;
    limpar(id);
    onRetirar(id);
    if (vigentes === 1) onVoltar(salvos);
  }
  function revisar() {
    if (enviando.current || pendente || revisao || versaoDesatualizada || !total || falhas.length) return;
    if (corrigindo && correcao.trim().length < 5) {
      setErro("Informe um motivo da correção com pelo menos cinco caracteres.");
      motivoRef.current?.focus();
      return;
    }
    if (!formulario.current?.reportValidity()) return;
    setErro("");
    if (secagem) {
      setRevisao({ tipo: "secagem", secagens: secagens.map(item => ({
        ...item, chave: chave({ lactacaoId: item.lactacaoId, ...item.corpo }),
      })) });
    } else {
      const dados = {
        propriedadeId, dataOperacional: data, versaoEsperada: folha.versao,
        animaisAdicionar: [], animaisExcluir: [], motivoCorrecao: corrigindo ? correcao.trim() : null,
        medicoes: medicoes.map(item => item.medicao),
      };
      setRevisao({ tipo: "medicao", folha: { ...dados, chave: chave(dados) } });
    }
  }

  function voltarDaRevisao() {
    if (enviando.current) return;
    setRevisao(undefined);
    requestAnimationFrame(() => botaoRevisar.current?.focus());
  }
  async function salvar(envio: EnvioLeite) {
    if (enviando.current) return;
    const repeticao = envio === pendente;
    enviando.current = true;
    setOcupado(true);
    onProgresso(salvos);
    setErro("");
    try {
      if (envio.tipo === "medicao") {
        const dados = envio.folha;
        const resposta = await salvarFolha(dados);
        if (!ativo.current) return;
        conferirMedicoes(resposta, dados);
        const confirmados = dados.medicoes.map(m => m.animalId);
        onProgresso(confirmados);
        onVoltar(confirmados);
        return;
      }

      // A secagem é transacional por lactação. Repetir uma falha não reenvia uma matriz já confirmada.
      const concluidos = [...salvos];
      const rejeitados: Record<string, string> = { ...erros };
      let restante: EnvioLeite | undefined;
      for (const [indice, { animalId, lactacaoId, corpo, chave }] of envio.secagens.entries()) {
        if (!ativo.current) return;
        try {
          const resposta = await reqV4<LactacaoReprodutiva>(`/reproducao/lactacoes/${lactacaoId}/encerramento`,
            { ...corpo, chave }, "POST", propriedadeId);
          conferirSecagem(resposta, { animalId, lactacaoId, corpo });
          concluidos.push(animalId);
          delete rejeitados[animalId];
          setSalvos([...concluidos]);
          onProgresso(concluidos);
        } catch (e) {
          rejeitados[animalId] = mensagem(e);
          if (semResposta(e, repeticao && indice === 0)) {
            // Uma recusa anterior exige nova revisão. Retome só do envio incerto em diante.
            restante = { tipo: "secagem", secagens: envio.secagens.slice(indice) };
            break;
          }
        }
      }
      if (!ativo.current) return;
      setPendente(restante);
      setErros(rejeitados);
      if (!Object.keys(rejeitados).length) onVoltar(concluidos);
      else setErro(`${concluidos.length} de ${salvos.length + total} secagens salvas. Confira as linhas pendentes.`);
    } catch (e) {
      setPendente(semResposta(e, repeticao) ? envio : undefined);
      if (envio.tipo === "medicao" && e instanceof RebanhoApiError && e.campo === "versaoEsperada") {
        setVersaoDesatualizada(true);
        setErro(mensagem(e) + ". Volte aos animais para consultar a folha atualizada.");
      } else setErro(mensagem(e));
    } finally {
      enviando.current = false;
      setOcupado(false);
      setRevisao(undefined);
    }
  }

  const voltar = () => void executarComGuardaNavegacao(() => onVoltar(salvos));
  const contexto = [animais.length === 1 ? "1 matriz" : `${animais.length} matrizes`, sitio?.nome,
    formatBRDateISO(data), !secagem && turno.nome].filter(Boolean).join(" · ");
  const tituloRevisao = secagem ? "Revisar secagens" : "Revisar medições";
  const resumoUnico = linhas.some(l => l.erro) ? "Confira a pendência" : total ? "Pronto para revisar"
    : linhas.find(l => !l.protegida)?.bloqueada ? "Sem lactação na folha" : "Preencha a linha da matriz";
  return <section aria-label={revisao ? tituloRevisao : titulo} className="pm-pagina pm-registro pm-coletivo">
    <GuardaManejo alterado={alterado} ocupado={ocupado} envioPendente={!!pendente}/>
    <form ref={formulario} className="pm-edicao" hidden={!!revisao} onSubmit={e => e.preventDefault()}>
      <div className="pm-topo">
        <header className="pm-cabecalho">
          <Button type="button" variant="outline" size="icon" aria-label="Voltar aos animais" title="Voltar aos animais"
            disabled={ocupado} onClick={voltar}><ArrowLeft aria-hidden/></Button>
          <div><h2 ref={cabecalho} tabIndex={-1}>{titulo}</h2><p>{contexto}</p></div>
        </header>
        {corrigindo && <label className="grid min-w-0 gap-1 text-sm font-medium sm:w-96">Motivo da correção ou conciliação *
          <Input ref={motivoRef} value={correcao} onChange={e => { setCorrecao(e.target.value); setErro(""); }}
            maxLength={500} required disabled={ocupado || !!pendente || versaoDesatualizada}/>
        </label>}
      </div>
      {erro && <ErrorBox erro={erro}/>}
      {pendente && <p role="alert">Envio sem confirmação. Tente novamente com os mesmos dados ou confira o histórico antes de repetir.</p>}
      <PlanilhaManejo titulo={titulo} tituloGrade={secagem ? "Secagem por animal" : "Medições por animal"}
        linhas={linhas} colunas={secagem ? colunasSecagem : colunasMedicao}
        onEditar={editar} onRetirar={retirar} onLimpar={limpar} bloqueada={ocupado || !!pendente || versaoDesatualizada}/>
    </form>
    {revisao ? <RevisaoLeite envio={revisao} animais={animais} sitio={sitio?.nome} turno={turno}
      ignoradas={vigentes - total} ocupado={ocupado} onVoltar={voltarDaRevisao} onSalvar={() => void salvar(revisao)}/>
      : <footer><div className="pm-rodape">
        <div role="status">
          <strong>{salvos.length > 0 && (salvos.length === 1 ? "1 salva · " : salvos.length + " salvas · ")}
            {vigentes > 1 ? `${total + falhas.length} de ${vigentes} linhas iniciadas` : resumoUnico}</strong>
          {falhas.length ? <p className="text-destructive">{falhas[0]}</p>
            : secagem ? <p>O peso registra uma nova pesagem manual na data da secagem.</p>
            : vigentes > 1 && <p>Linhas em branco serão ignoradas.</p>}
        </div>
        <Button ref={botaoRevisar} type="button" onClick={() => pendente ? void salvar(pendente) : revisar()}
          disabled={ocupado || versaoDesatualizada || !total || !!falhas.length}>
          {pendente ? <RefreshCw aria-hidden/> : <ClipboardCheck aria-hidden/>}
          {ocupado ? "Salvando…" : pendente ? "Tentar novamente" : tituloRevisao}
        </Button>
      </div></footer>}
  </section>;
}
