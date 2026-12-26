import { UNIDADES, UNIDADES_ORDENADAS } from "../../../lib/unidades";
import { getUsuario } from "../../../lib/auth";
import { podeEscolherResponsavel } from "../components/CampoResponsavel";
import type { ColunaManejo, LinhaManejo } from "../manejo/PlanilhaManejo";
import { identificarMedicamento, situacaoLote, type CadastrosAplicacao, type ValoresAplicacao } from "./aplicacaoColetiva";
import { dataSanitaria } from "./rotulos";

const origens = [
  { valor: "BAIXA_ESTOQUE", rotulo: "Estoque da fazenda" },
  { valor: "INCLUSO_SERVICO", rotulo: "Incluído em Serviço" },
  { valor: "COMPRA_CONSUMO_DIRETO", rotulo: "Compra direta" },
  { valor: "SEM_ORIGEM_JUSTIFICADA", rotulo: "Origem não localizada" },
];
const prazos = [
  { valor: "INFORMADO", rotulo: "Prazo informado" },
  { valor: "NAO_APLICAVEL", rotulo: "Não se aplica — confirmado por mim" },
];
const valores = (linha: LinhaManejo) => linha.valores as ValoresAplicacao;
const nomeLivre = (v: ValoresAplicacao) => v.origem === "SEM_ORIGEM_JUSTIFICADA" || v.origem === "INCLUSO_SERVICO" && !v.medicamento;

export function colunasAplicacao(linhas: ValoresAplicacao[], cad: CadastrosAplicacao): ColunaManejo[] {
  const medicamentos = Array.from(cad.produtos.values(), p => ({ valor: p.id, rotulo: p.nome }));
  const compras = Array.from(cad.compras.values(), c => ({ valor: c.id, rotulo: "#" + c.operacao.numero + " · " + c.produto.nome + " · " + c.disponivel + " " + c.unidade }));
  const incluidos = cad.catalogo ? [{ valor: cad.catalogo.id, rotulo: cad.catalogo.nome }, ...medicamentos] : medicamentos;
  const rastreado = (v: ValoresAplicacao) => v.origem === "BAIXA_ESTOQUE" && !!cad.produtos.get(v.medicamento)?.rastrearPartidas;
  const colunas: ColunaManejo[] = [
    { campo: "medicamento", titulo: "Medicamento", largura: 230, tipo: "lista", pesquisavel: true, placeholder: "Selecionar",
      obrigatoria: l => ["BAIXA_ESTOQUE", "COMPRA_CONSUMO_DIRETO"].includes(l.valores.origem),
      bloqueada: l => l.valores.origem === "SEM_ORIGEM_JUSTIFICADA",
      opcoes: l => l.valores.origem === "COMPRA_CONSUMO_DIRETO" ? compras : l.valores.origem === "INCLUSO_SERVICO" ? incluidos : medicamentos },
    { campo: "dose", tipo: "decimal", titulo: "Quantidade", obrigatoria: true, largura: 120 },
    { campo: "via", titulo: "Via de aplicação", largura: 150, limite: 80 },
    { campo: "unidade", titulo: "Unidade", largura: 108, obrigatoria: true, tipo: "lista", placeholder: "Escolher",
      opcoes: l => {
        const { unidade } = identificarMedicamento(valores(l), cad);
        return UNIDADES_ORDENADAS.filter(u => !unidade || UNIDADES[u].base === UNIDADES[unidade].base)
          .map(u => ({ valor: u, rotulo: UNIDADES[u].rotulo }));
      } },
    { campo: "tipoId", titulo: "Tipo de aplicação", largura: 178, obrigatoria: true, tipo: "lista", pesquisavel: true,
      placeholder: "Selecionar", opcoes: cad.tipos.map(t => ({ valor: t.id, rotulo: t.nome })) },
    { campo: "data", tipo: "data", titulo: "Data", largura: 148, obrigatoria: true },
    { campo: "hora", tipo: "hora", titulo: "Hora", largura: 120, obrigatoria: true },
    { campo: "responsavel", titulo: "Responsável", largura: 205, tipo: "lista", pesquisavel: true, bloqueada: () => !podeEscolherResponsavel(),
      placeholder: podeEscolherResponsavel() ? "Não informado" : getUsuario()?.nome,
      opcoes: [...cad.pessoas.map(p => ({ valor: String(p.id), rotulo: p.nome })), { valor: "externo", rotulo: "Pessoa de fora da fazenda" }] },
  ];
  if (linhas.some(v => v.responsavel === "externo")) colunas.push({
    campo: "externo", titulo: "Nome do responsável", largura: 210, limite: 160,
    bloqueada: l => l.valores.responsavel !== "externo", obrigatoria: l => l.valores.responsavel === "externo",
  });
  colunas.push({ campo: "origem", titulo: "Origem", largura: 205, tipo: "lista", obrigatoria: true, opcoes: origens, placeholder: "Usar padrão" });
  if (linhas.some(nomeLivre)) colunas.push({
    campo: "nome", titulo: "Medicamento utilizado", largura: 215, limite: 160, bloqueada: l => !nomeLivre(valores(l)), obrigatoria: l => nomeLivre(valores(l)),
  });
  if (linhas.some(v => v.origem !== "SEM_ORIGEM_JUSTIFICADA")) colunas.push({
    campo: "servicoId", titulo: "Serviço", largura: 222, tipo: "lista", pesquisavel: true, placeholder: "Sem serviço",
    bloqueada: l => l.valores.origem === "SEM_ORIGEM_JUSTIFICADA", obrigatoria: l => l.valores.origem === "INCLUSO_SERVICO",
    opcoes: cad.servicos.map(s => ({ valor: s.id, rotulo: "#" + s.numero + " · " + (s.descricao || s.parceiro?.nome || "Serviço") })),
  });
  if (linhas.some(v => v.origem === "SEM_ORIGEM_JUSTIFICADA")) colunas.push({
    campo: "justificativa", titulo: "Justificativa da origem", largura: 238, limite: 500,
    bloqueada: l => l.valores.origem !== "SEM_ORIGEM_JUSTIFICADA", obrigatoria: l => l.valores.origem === "SEM_ORIGEM_JUSTIFICADA",
  });
  if (linhas.some(v => v.origem === "INCLUSO_SERVICO")) colunas.push(
    { campo: "partida", titulo: "Lote do fabricante", largura: 165, limite: 100, bloqueada: l => l.valores.origem !== "INCLUSO_SERVICO" },
    { campo: "validade", titulo: "Validade", largura: 146, tipo: "data", bloqueada: l => l.valores.origem !== "INCLUSO_SERVICO" },
  );
  if (linhas.some(rastreado)) colunas.push({
    campo: "partidaId", titulo: "Lote de estoque", tipo: "lista", pesquisavel: true, largura: 265, placeholder: "Selecionar lote",
    obrigatoria: l => rastreado(valores(l)), bloqueada: l => !rastreado(valores(l)),
    opcoes: l => (cad.lotes[l.valores.medicamento] ?? []).map(p => ({
      valor: p.id, rotulo: (p.nome || p.codigo) + " · saldo " + p.saldo + " · " + (p.validade ? dataSanitaria(p.validade) : "Validade não informada"),
    })),
  });
  if (linhas.some(v => situacaoLote(v, cad))) colunas.push({
    campo: "ciencia", titulo: "Ciência da validade", tipo: "lista", largura: 244, placeholder: "Confirmar",
    obrigatoria: l => !!situacaoLote(valores(l), cad), bloqueada: l => !situacaoLote(valores(l), cad),
    opcoes: l => situacaoLote(valores(l), cad) === "vencida"
      ? [{ valor: "vencida", rotulo: "Confirmo o uso de lote vencido" }]
      : [{ valor: "desconhecida", rotulo: "Ciente da validade não informada" }],
  });
  if (linhas.some(v => situacaoLote(v, cad) === "vencida")) colunas.push({
    campo: "motivoVencida", titulo: "Motivo do uso de lote vencido", largura: 255, limite: 500,
    obrigatoria: l => situacaoLote(valores(l), cad) === "vencida", bloqueada: l => situacaoLote(valores(l), cad) !== "vencida",
  });
  for (const destino of ["Leite", "Carne"] as const) {
    const estado = `estado${destino}` as const;
    const rotulo = destino === "Leite" ? "leite" : "abate";
    colunas.push({ campo: estado, titulo: "Carência de " + rotulo, tipo: "lista", largura: 188, opcoes: prazos, placeholder: "Não informada" });
    if (linhas.some(v => v[estado] === "INFORMADO")) colunas.push({
      campo: destino.toLowerCase(), titulo: destino === "Leite" ? "Leite (h)" : "Abate (h)", tipo: "decimal", largura: 110,
      obrigatoria: l => l.valores[estado] === "INFORMADO", bloqueada: l => l.valores[estado] !== "INFORMADO",
    });
  }
  if (linhas.some(v => v.estadoCarne === "NAO_APLICAVEL")) colunas.push({
    campo: "motivoCarne", titulo: "Justificativa de abate", largura: 238, limite: 500,
    obrigatoria: l => l.valores.estadoCarne === "NAO_APLICAVEL", bloqueada: l => l.valores.estadoCarne !== "NAO_APLICAVEL",
  });
  return colunas;
}
