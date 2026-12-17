import { useCallback, useId, useState, type FormEvent } from "react";
import { useCadastroParceiro } from "../financeiro/FormParceiro";
import { DatePicker } from "@/components/DatePicker";
import { Input } from "@/components/ui/input";
import { Button, ErrorBox, hoje } from "../financeiro/financeiro-ui";
import { DialogFinanceiro } from "../financeiro/DialogFinanceiro";
import { SelectCampo } from "../financeiro/SelectCampo";
import { deCentavos, paraCentavos } from "../financeiro/lib/parcelas";
import { useConsultaFolha, useGravacaoFolha } from "../financeiro/folha/ui";
import type { UnidadeRemuneracao } from "../financeiro/folha/api";
import { adicionarVinculo, atualizarVinculo, buscarParceirosPessoas, criarPessoa, registrarRemuneracao, type Funcionario, type Vinculo } from "./api";

export type EdicaoPessoa =
  | { tipo: "cadastro" }
  | { tipo: "vinculo"; pessoa: Funcionario }
  | { tipo: "editarVinculo" | "remuneracao"; pessoa: Funcionario; vinculo: Vinculo };

const titulos: Record<EdicaoPessoa["tipo"], string> = {
  cadastro: "Nova pessoa",
  vinculo: "Novo vínculo",
  editarVinculo: "Editar vínculo",
  remuneracao: "Registrar remuneração",
};

function ParceiroExistente({ sitio, escolhido, onEscolher, ocupado }: {
  sitio: number;
  escolhido: { id: string; nome: string } | null;
  onEscolher: (parceiro: { id: string; nome: string } | null) => void;
  ocupado: boolean;
}) {
  const [busca, setBusca] = useState("");
  const consultar = useCallback((signal: AbortSignal) => buscarParceirosPessoas(sitio, busca.trim(), signal), [sitio, busca]);
  const { dados, erro, carregando } = useConsultaFolha(consultar, busca.trim().length >= 2 && !escolhido);

  return <div className="space-y-2 rounded-lg border border-border p-3">
    {escolhido ? <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm">Parceiro vinculado: <strong>{escolhido.nome}</strong></p>
      <Button secondary disabled={ocupado} onClick={() => onEscolher(null)}>Remover vínculo</Button>
    </div> : <>
      <label className="grid gap-1.5 text-sm font-medium">Reutilizar parceiro existente
        <Input disabled={ocupado} value={busca} onChange={e => setBusca(e.target.value)} placeholder="Busque pelo nome do parceiro" />
      </label>
      <ErrorBox erro={erro} />
      {carregando && <p role="status" className="text-sm text-muted-foreground">Buscando parceiros…</p>}
      {dados && (dados.length ? <ul className="max-h-40 space-y-2 overflow-y-auto">
        {dados.map(p => <li key={p.id}><Button secondary disabled={ocupado} onClick={() => onEscolher(p)}>{p.nome}</Button></li>)}
      </ul> : <p className="text-sm text-muted-foreground">Nenhum parceiro encontrado.</p>)}
    </>}
  </div>;
}

export function EditarPessoaDialog({ edicao, sitio, podeVerSalarios, onClose, onSalva }: {
  edicao: EdicaoPessoa; sitio: number; podeVerSalarios: boolean; onClose: () => void; onSalva: (pessoa: Funcionario) => void;
}) {
  const idForm = useId();
  const vinculo = "vinculo" in edicao ? edicao.vinculo : undefined;
  const cadastro = useCadastroParceiro(null, true);
  const [parceiro, setParceiro] = useState<{ id: string; nome: string } | null>(null);
  const [funcao, setFuncao] = useState(vinculo?.funcao ?? "");
  const [admissao, setAdmissao] = useState(vinculo?.admissao ?? hoje());
  const [saida, setSaida] = useState(vinculo?.saida ?? "");
  const [inicio, setInicio] = useState(hoje);
  const [valor, setValor] = useState("");
  const [unidade, setUnidade] = useState<UnidadeRemuneracao>("MES");
  const gravacao = useGravacaoFolha();
  const editando = edicao.tipo === "editarVinculo";
  const remuneracao = edicao.tipo === "remuneracao";
  const centavos = paraCentavos(valor);
  const funcaoAtual = funcao.trim() || null;
  const saidaAtual = saida || null;
  const mudouFuncao = funcaoAtual !== vinculo?.funcao;
  const mudouSaida = saidaAtual !== vinculo?.saida;
  const semAlteracao = editando && !mudouFuncao && !mudouSaida;

  const fechar = () => { if (!gravacao.emCurso.current) onClose(); };
  async function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (semAlteracao) return;
    if (valor && (centavos == null || centavos <= 0)) {
      gravacao.setErro("Informe um valor maior que zero com até duas casas decimais.");
      return;
    }
    const nova = edicao.tipo === "cadastro" && !parceiro;
    const dadosPessoais = nova ? cadastro.validar() : undefined;
    if (nova && !dadosPessoais) return;
    const salvo = await gravacao.executar(() => {
      if (edicao.tipo === "remuneracao") {
        const dados = { inicio, valor: deCentavos(centavos!), unidade };
        return registrarRemuneracao(sitio, edicao.pessoa.id, edicao.vinculo.id, { ...dados, chave: gravacao.chavePara(dados) });
      }
      if (edicao.tipo === "editarVinculo") {
        return atualizarVinculo(sitio, edicao.pessoa.id, edicao.vinculo.id, {
          ...(mudouFuncao ? { funcao: funcaoAtual } : {}),
          ...(mudouSaida ? { saida: saidaAtual } : {}),
          anterior: {
            ...(mudouFuncao ? { funcao: edicao.vinculo.funcao } : {}),
            ...(mudouSaida ? { saida: edicao.vinculo.saida } : {}),
          },
        });
      }
      const vinculoNovo = { admissao, saida: saida || null, funcao: funcao.trim() || null,
        ...(podeVerSalarios && centavos ? { valor: deCentavos(centavos), unidade } : {}) };
      if (edicao.tipo === "vinculo") return adicionarVinculo(sitio, edicao.pessoa.id, { ...vinculoNovo, chave: gravacao.chavePara(vinculoNovo) });
      if (parceiro) {
        const dados = { ...vinculoNovo, nome: parceiro.nome, parceiroId: parceiro.id };
        return criarPessoa(sitio, { ...dados, chave: gravacao.chavePara(dados) });
      }
      const { nome, papeis: _papeis, ...cadastro } = dadosPessoais!;
      const dados = { ...vinculoNovo, nome, cadastro };
      return criarPessoa(sitio, { ...dados, chave: gravacao.chavePara(dados) });
    });
    if (salvo) onSalva(salvo);
  }

  return <DialogFinanceiro titulo={titulos[edicao.tipo]} onClose={fechar} rodape={<div className="flex flex-wrap items-center justify-end gap-2">
    {(gravacao.erro || (!parceiro && cadastro.mensagem)) && <p role="alert" className="mr-auto text-sm text-destructive">{gravacao.erro || cadastro.mensagem}</p>}
    <Button secondary disabled={gravacao.ocupado} onClick={fechar}>Cancelar</Button>
    <Button type="submit" form={idForm} carregando={gravacao.ocupado} disabled={semAlteracao || (remuneracao && (!inicio || !centavos))}>Salvar</Button>
  </div>}>
    <form ref={cadastro.formulario} id={idForm} onSubmit={salvar} className="space-y-4 p-5">

      {edicao.tipo === "cadastro" && <>
        <p className="text-sm text-muted-foreground">Papel · <strong className="text-foreground">Colaborador</strong></p>
        <ParceiroExistente sitio={sitio} escolhido={parceiro} ocupado={gravacao.ocupado} onEscolher={setParceiro} />
        {!parceiro && cadastro.identificacao}
        <h3 className="border-t border-border pt-4 text-sm font-semibold">Vínculo e remuneração</h3>
      </>}
      {!remuneracao && <>
        <label className="grid gap-1.5 text-sm font-medium">Função
          <Input maxLength={140} disabled={gravacao.ocupado} value={funcao} onChange={e => setFuncao(e.target.value)} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-medium">Admissão *
            <DatePicker aria-label="Admissão" value={admissao} onChange={setAdmissao} required disabled={gravacao.ocupado || editando} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">Saída
            <DatePicker aria-label="Saída" value={saida} onChange={setSaida} min={admissao} disabled={gravacao.ocupado} />
          </label>
        </div>
      </>}
      {remuneracao && <label className="grid gap-1.5 text-sm font-medium">Início da vigência *
        <DatePicker aria-label="Início da vigência" required value={inicio} onChange={setInicio} min={vinculo?.admissao} max={vinculo?.saida ?? undefined} disabled={gravacao.ocupado} />
      </label>}
      {podeVerSalarios && !editando && <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-medium">Valor combinado (R$){remuneracao && " *"}
          <Input required={remuneracao} disabled={gravacao.ocupado} value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal" />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">Unidade
          <SelectCampo aria-label="Unidade" pesquisavel={false} disabled={gravacao.ocupado} value={unidade} onValueChange={v => setUnidade(v as UnidadeRemuneracao)}>
            <option value="MES">Por mês</option>
            <option value="DIARIA">Por diária</option>
          </SelectCampo>
        </label>
      </div>}
      {edicao.tipo === "cadastro" && !parceiro && cadastro.complementos}
    </form>
  </DialogFinanceiro>;
}
