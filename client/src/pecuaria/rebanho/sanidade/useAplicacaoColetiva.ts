import { useEffect, useRef, useState } from "react";
import type { ProdutoDTO } from "../../../estoque/api";
import { hoje } from "../../../financeiro/financeiro-ui";
import { carregarPessoasResponsaveis, podeEscolherResponsavel } from "../components/CampoResponsavel";
import { listarPartidasNutricionais, type PartidaNutricional } from "../nutricao/api";
import { entradaAplicacao, errosAplicacao, situacaoLote, valoresEfetivos, type AjustesAplicacao, type CadastrosAplicacao, type ValoresAplicacao } from "./aplicacaoColetiva";
import { colunasAplicacao } from "./colunasAplicacao";
import type { CompraDireta, ServicoSanitario, TipoAplicacao } from "./api";

type DadosGrade = {
  animais?: Array<{ id: string; brinco: string; nome?: string | null; propriedadeId: number | null }>;
  propriedadeId: number; comum: ValoresAplicacao; ajustes: AjustesAplicacao;
  produtos: ProdutoDTO[]; compras: CompraDireta[]; tipos: TipoAplicacao[]; servicos: ServicoSanitario[];
  catalogo?: CadastrosAplicacao["catalogo"]; partidas: PartidaNutricional[];
  errosApi: Record<string, string>;
};

const camposComuns: Partial<Record<keyof ValoresAplicacao, string>> = {
  data: "san-data", hora: "san-hora", tipoId: "san-tipo", nome: "san-nome", dose: "san-dose",
  unidade: "san-unidade", servicoId: "san-servico", justificativa: "san-justificativa", externo: "san-responsavel",
  leite: "san-prazo-0", carne: "san-prazo-1", motivoCarne: "san-motivo-carne", partidaId: "san-lote", motivoVencida: "san-motivo-vencida",
};

function useLotesAdicionais(ids: string[], propriedadeId: number) {
  const consultas = useRef(new Map<string, Promise<PartidaNutricional[]>>());
  const [lotes, setLotes] = useState<CadastrosAplicacao["lotes"]>({});
  const [falhas, setFalhas] = useState<string[]>([]);
  const [tentativa, setTentativa] = useState(0);
  const chave = [...new Set(ids)].sort().join(",");
  useEffect(() => {
    let vivo = true;
    const ativos = chave ? chave.split(",") : [];
    const consultasAtivas = new Set(ativos.map(id => propriedadeId + ":" + id));
    for (const key of consultas.current.keys()) if (!consultasAtivas.has(key)) consultas.current.delete(key);
    setFalhas([]);
    setLotes({});
    for (const id of ativos) {
      const key = propriedadeId + ":" + id;
      const consulta = consultas.current.get(key) ?? listarPartidasNutricionais(id, propriedadeId);
      consultas.current.set(key, consulta);
      consulta.then(itens => {
        if (vivo) setLotes(l => ({ ...l, [id]: itens }));
      }).catch(() => {
        if (!vivo) return;
        consultas.current.delete(key);
        setFalhas(f => [...f, id]);
      });
    }
    return () => { vivo = false; };
  }, [chave, propriedadeId, tentativa]);
  return { lotes, falhas, repetir: () => setTentativa(t => t + 1) };
}

export function useAplicacaoColetiva({ animais, propriedadeId, comum, ajustes, produtos, tipos, servicos, compras,
  catalogo, partidas, errosApi }: DadosGrade) {
  const [tentou, setTentou] = useState(false);
  const [pessoas, setPessoas] = useState<CadastrosAplicacao["pessoas"]>([]);
  const livre = !!animais && podeEscolherResponsavel();
  useEffect(() => {
    if (!livre) return;
    let vivo = true;
    carregarPessoasResponsaveis().then(p => { if (vivo) setPessoas(p); }).catch(() => {
      // CampoResponsavel, no cabeçalho, apresenta a falha da mesma consulta.
    });
    return () => { vivo = false; };
  }, [livre]);
  const porProduto = new Map(produtos.filter(p => p.usoSanitario && p.ativo !== false).map(p => [p.id, p]));
  const valores = (animais ?? []).map(a => valoresEfetivos(comum, ajustes[a.id]));
  const estoque = comum.origem === "BAIXA_ESTOQUE" ? comum.medicamento : "";
  const adicionais = useLotesAdicionais(valores.flatMap(v => v.origem === "BAIXA_ESTOQUE" &&
    v.medicamento !== estoque && porProduto.get(v.medicamento)?.rastrearPartidas ? [v.medicamento] : []), propriedadeId);
  const cad: CadastrosAplicacao = {
    produtos: porProduto, tipos, servicos, compras: new Map(compras.map(c => [c.id, c])),
    catalogo, pessoas, lotes: { ...adicionais.lotes, [estoque]: partidas },
  };
  const errosTopo: Record<string, string> = {};
  const dia = hoje();
  let invalida = false;
  const linhas = (animais ?? []).map((a, i) => {
    const v = valores[i];
    const ajuste = ajustes[a.id];
    const erros = errosAplicacao(v, cad, dia);
    const falhaLote = v.origem === "BAIXA_ESTOQUE" && adicionais.falhas.includes(v.medicamento);
    if (falhaLote) erros.partidaId = "Não foi possível consultar os lotes deste medicamento.";
    const outroSitio = a.propriedadeId !== propriedadeId;
    if (outroSitio) erros.data = "Confira o sítio deste animal antes de confirmar.";
    for (const [campo, mensagem] of Object.entries(erros)) {
      const chave = campo as keyof ValoresAplicacao;
      if (ajuste?.[chave] !== undefined || outroSitio) continue;
      if (campo === "ciencia" && (v.data !== comum.data || v.hora !== comum.hora || v.partidaId !== comum.partidaId)) continue;
      const id = campo === "medicamento" ? (comum.origem === "COMPRA_CONSUMO_DIRETO" ? "san-compra" : catalogo ? "san-categoria-adocao" : "san-produto")
        : campo === "ciencia" ? (situacaoLote(v, cad) === "desconhecida" ? "san-ciencia" : "san-vencida") : camposComuns[chave];
      if (id) errosTopo[id] = mensagem;
    }
    const mensagens = Object.values(erros);
    invalida ||= mensagens.length > 0;
    return {
      id: a.id, animal: a.brinco, detalhe: a.nome ?? undefined, iniciada: !!ajuste,
      estado: mensagens.length ? "Em branco" : "Pronto",
      erro: errosApi["san-linha-" + a.id] ?? (tentou || falhaLote || ajuste && v.dose && erros.dose ? mensagens.join(" ") || undefined : undefined),
      valores: { ...v, estadoLeite: v.estadoLeite === "NAO_INFORMADO" ? "" : v.estadoLeite,
        estadoCarne: v.estadoCarne === "NAO_INFORMADO" ? "" : v.estadoCarne,
        leite: v.estadoLeite === "INFORMADO" ? v.leite : "", carne: v.estadoCarne === "INFORMADO" ? v.carne : "",
        motivoCarne: v.estadoCarne === "NAO_APLICAVEL" ? v.motivoCarne : "" },
    };
  });
  return {
    cad, linhas, valores, colunas: animais ? colunasAplicacao(valores, cad) : [],
    falhaLotes: adicionais.falhas.length > 0, repetirLotes: adicionais.repetir,
    errosTopo: tentou ? errosTopo : {}, validar: () => { setTentou(true); return !invalida; },
    entradas: () => linhas.map((a, i) => entradaAplicacao(a.id, propriedadeId, valores[i], cad)),
  };
}
