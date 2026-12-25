import { useId, useState, type FormEvent } from "react";
import { useCadastroParceiro } from "../financeiro/FormParceiro";
import { DatePicker } from "@/components/DatePicker";
import { Input } from "@/components/ui/input";
import { Button, hoje } from "../financeiro/financeiro-ui";
import { PainelCadastro } from "../financeiro/PainelCadastro";
import { SelectCampo } from "../financeiro/SelectCampo";
import { deCentavos, paraCentavos } from "../financeiro/lib/parcelas";
import { useGravacaoFolha } from "../financeiro/folha/ui";
import type { UnidadeRemuneracao } from "../financeiro/folha/api";
import { adicionarVinculo, atualizarVinculo, criarPessoa, registrarRemuneracao, type Funcionario, type Vinculo } from "./api";

export type EdicaoPessoa =
  | { tipo: "cadastro" }
  | { tipo: "vinculo"; pessoa: Funcionario }
  | { tipo: "editarVinculo" | "remuneracao"; pessoa: Funcionario; vinculo: Vinculo };

const titulos: Record<EdicaoPessoa["tipo"], string> = {
  cadastro: "Novo colaborador",
  vinculo: "Novo vínculo",
  editarVinculo: "Editar vínculo",
  remuneracao: "Registrar remuneração",
};

export function EditarPessoaDialog({ edicao, sitio, podeVerSalarios, onClose, onSalva }: {
  edicao: EdicaoPessoa; sitio: number; podeVerSalarios: boolean; onClose: () => void; onSalva: (pessoa: Funcionario) => void;
}) {
  const idForm = useId();
  const vinculo = "vinculo" in edicao ? edicao.vinculo : undefined;
  const cadastro = useCadastroParceiro(null, true);
  const [funcao, setFuncao] = useState(vinculo?.funcao ?? "");
  const [dataInicial] = useState(hoje);
  const [admissao, setAdmissao] = useState(vinculo?.admissao ?? dataInicial);
  const [saida, setSaida] = useState(vinculo?.saida ?? "");
  const [inicio, setInicio] = useState(dataInicial);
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

  const alterado = editando ? !semAlteracao : !!valor || unidade !== "MES" || (remuneracao
    ? inicio !== dataInicial
    : !!funcao || !!saida || admissao !== dataInicial || cadastro.alteracoesExternas);
  async function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (semAlteracao) return;
    if (valor && (centavos == null || centavos <= 0)) {
      gravacao.setErro("Informe um valor maior que zero com até duas casas decimais.");
      return;
    }
    const nova = edicao.tipo === "cadastro";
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
      const { nome, papeis: _papeis, ...cadastro } = dadosPessoais!;
      const dados = { ...vinculoNovo, nome, cadastro };
      return criarPessoa(sitio, { ...dados, chave: gravacao.chavePara(dados) });
    });
    if (salvo) onSalva(salvo);
  }

  return <PainelCadastro aberto titulo={titulos[edicao.tipo]} bloqueado={gravacao.ocupado}
    onFechar={() => { if (!gravacao.emCurso.current) onClose(); }} erroRodape={gravacao.erro || cadastro.mensagem}
    detectarAlteracoes={edicao.tipo === "cadastro"} alteracoesExternas={alterado}
    rodape={fechar => <>
      <Button secondary disabled={gravacao.ocupado} onClick={fechar}>Cancelar</Button>
      <Button type="submit" form={idForm} carregando={gravacao.ocupado} disabled={semAlteracao || (remuneracao && (!inicio || !centavos))}>Salvar</Button>
    </>}>
    <form ref={cadastro.formulario} id={idForm} onSubmit={salvar} className="space-y-4 p-5">

      {edicao.tipo === "cadastro" && <>
        {cadastro.identificacao}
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
      {edicao.tipo === "cadastro" && cadastro.complementos}
    </form>
  </PainelCadastro>;
}
