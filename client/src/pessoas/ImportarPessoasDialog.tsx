import { useState } from "react";
import { Input } from "@/components/ui/input";
import { DialogFinanceiro } from "../financeiro/DialogFinanceiro";
import { Button, brl, dataBR, ErrorBox, TabelaFinanceira } from "../financeiro/financeiro-ui";
import { useGravacaoFolha } from "../financeiro/folha/ui";
import { SelectCampo } from "../financeiro/SelectCampo";
import {
  confirmarImportacaoPessoas, preverImportacaoPessoas, type ConfirmacaoLinha, type LinhaImportacao, type PreviaImportacao, type ResultadoImportacao, type SugestaoImportacao,
} from "./api";

const rotuloSugestao = (s: SugestaoImportacao) => [
  s.nome,
  s.admissao && `Admissão ${dataBR(s.admissao)}`,
  s.valor && `Base ${brl(s.valor)}`,
].filter(Boolean).join(" · ");

function selecaoInicial(linha: LinhaImportacao) {
  if (linha.erros.length) return "IGNORAR";
  if (linha.decisaoSugerida === "CRIAR" || linha.decisaoSugerida === "IGNORAR") return linha.decisaoSugerida;
  if (linha.decisaoSugerida === "VINCULAR" && linha.sugestoes.length === 1) return "vincular-0";
  return "";
}

function decisaoLinha(linha: LinhaImportacao, escolha: string): ConfirmacaoLinha {
  const { id, token, aba, linha: numero, nome, admissao, valor } = linha;
  const base = { id, token, aba, linha: numero, nome, admissao, valor };
  if (escolha === "CRIAR" || escolha === "IGNORAR") return { ...base, decisao: escolha };
  const sugestao = linha.sugestoes[Number(escolha.slice("vincular-".length))];
  return {
    ...base,
    decisao: "VINCULAR",
    ...(sugestao.funcionarioId ? { funcionarioId: sugestao.funcionarioId } : { parceiroId: sugestao.parceiroId ?? undefined }),
  };
}

export function ImportarPessoasDialog({ sitio, onClose, onImportar }: {
  sitio: number; onClose: () => void; onImportar: (resultado: ResultadoImportacao) => void;
}) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [previa, setPrevia] = useState<PreviaImportacao | null>(null);
  const [escolhas, setEscolhas] = useState<Record<string, string>>({});
  const gravacao = useGravacaoFolha();
  const linhas = previa?.linhas ?? [];
  const pendentes = linhas.filter(linha => !escolhas[linha.id]).length;
  const selecionadas = linhas.filter(linha => escolhas[linha.id] && escolhas[linha.id] !== "IGNORAR").length;
  const fechar = () => { if (!gravacao.emCurso.current) onClose(); };

  async function analisar() {
    if (!arquivo) return;
    const resultado = await gravacao.executar(() => preverImportacaoPessoas(sitio, arquivo));
    if (!resultado) return;
    setPrevia(resultado);
    setEscolhas(Object.fromEntries(resultado.linhas.map(linha => [linha.id, selecaoInicial(linha)])));
  }

  async function confirmar() {
    if (!previa || pendentes || !selecionadas) return;
    const dados = linhas.map(linha => decisaoLinha(linha, escolhas[linha.id]));
    const resultado = await gravacao.executar(() => confirmarImportacaoPessoas(sitio, gravacao.chavePara(dados), dados));
    if (resultado) onImportar(resultado);
  }

  return <DialogFinanceiro titulo="Importar pessoas" className={previa ? "max-w-5xl" : ""} onClose={fechar} rodape={<div className="flex flex-wrap items-center justify-end gap-2">
    <Button secondary disabled={gravacao.ocupado} onClick={fechar}>Cancelar</Button>
    {previa ? <>
      <Button secondary disabled={gravacao.ocupado} onClick={() => { setArquivo(null); setPrevia(null); gravacao.setErro(null); }}>Trocar arquivo</Button>
      <Button disabled={!!pendentes || !selecionadas} carregando={gravacao.ocupado} onClick={() => void confirmar()}>Confirmar importação</Button>
    </> : <Button disabled={!arquivo} carregando={gravacao.ocupado} onClick={() => void analisar()}>Conferir planilha</Button>}
  </div>}>
    <div className="space-y-4 p-5">
      <ErrorBox erro={gravacao.erro} />
      {!previa && <label className="grid gap-2 text-sm font-medium">Planilha de funcionários (.xlsx)
        <Input type="file" aria-label="Planilha de funcionários" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={gravacao.ocupado} onChange={e => setArquivo(e.target.files?.[0] ?? null)} />
        <span className="font-normal text-muted-foreground">Use uma planilha de até 2 MB com nome, admissão e salário-base.</span>
      </label>}
      {previa && <>
        <div className="space-y-1 text-sm">
          <p className="font-semibold">{arquivo?.name}</p>
          <p role="status">{selecionadas} para importar · {pendentes} para revisar · {previa.ignoradas} linhas desconsideradas na leitura</p>
          {pendentes > 0 && <p className="text-muted-foreground">Confira as correspondências e escolha o que fazer nas linhas pendentes.</p>}
        </div>
        <TabelaFinanceira rotulo="Prévia da importação" itens={linhas} chaveDe={linha => linha.id} vazio="Nenhuma pessoa identificada na planilha."
          colunas={[
            { chave: "nome", titulo: "Funcionário", principal: true, larguraFlexivel: true, larguraMinima: 180, celula: linha => <div>
              <strong>{linha.nome || "Nome ausente"}</strong>
              <p className="text-sm text-muted-foreground">{linha.aba}, linha {linha.linha}</p>
              {linha.erros.map((erro, index) => <p key={index} className="text-sm text-destructive">{erro}</p>)}
              {linha.avisos?.map((aviso, index) => <p key={index} className="text-sm text-muted-foreground">{aviso}</p>)}
            </div> },
            { chave: "admissao", titulo: "Admissão", larguraMinima: 106, celula: linha => linha.admissao ? dataBR(linha.admissao) : "—" },
            { chave: "salario", titulo: "Salário-base", alinhamento: "direita", larguraMinima: 128, celula: linha => brl(linha.valor) },
            { chave: "decisao", titulo: "Ação", alinhamento: "direita", larguraMinima: 280, acoes: true, celula: linha => <div className="min-w-0 text-left">
              <SelectCampo aria-label={`Ação para ${linha.nome || "a linha"} (${linha.aba}, linha ${linha.linha})`} className="w-full" disabled={gravacao.ocupado} value={escolhas[linha.id] ?? ""} onValueChange={v => setEscolhas(atuais => ({ ...atuais, [linha.id]: v }))}>
                <option value="" disabled>Escolha uma ação</option>
                {!linha.erros.length && <>
                  {linha.sugestoes.map((s, index) => <option key={index} value={`vincular-${index}`}>{`Vincular a ${rotuloSugestao(s)}`}</option>)}
                  {linha.podeCriar && <option value="CRIAR">Criar pessoa</option>}
                </>}
                <option value="IGNORAR">Ignorar linha</option>
              </SelectCampo>
              {escolhas[linha.id]?.startsWith("vincular-") && <p className="mt-1 break-words text-xs text-muted-foreground">{rotuloSugestao(linha.sugestoes[Number(escolhas[linha.id].slice(9))])}</p>}
            </div> },
          ]} />
      </>}
    </div>
  </DialogFinanceiro>;
}
