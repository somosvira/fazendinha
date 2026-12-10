import { hoje } from "./financeiro-ui";
import type { AnimalCompraForm } from "./AnimaisCompra";
import { formAnimalInicial } from "../pecuaria/rebanho/forms/CadastroAnimal";

export function animalArremateSimulado(): AnimalCompraForm {
  const dataEntrada = hoje();
  const nome = "Matriz Nelore · simulação";
  const brinco = "SIM-ERURAL-40";
  const dataNascimento = "2016-07-29";
  const observacao = "Piloto simulado eRural · Univida, lote 40 · registro declarado GSC-5144.";
  return {
    id: 1,
    cadastro: { ...formAnimalInicial(dataEntrada), nome, brinco, dataNascimento, observacao, aptidao: "CORTE" },
    payload: {
      nome, brinco, dataNascimento, dataEntrada, observacao, aptidao: "CORTE", sexo: "F",
      brincoEletronico: null, sisbov: null, nascimentoEstimado: false, partosAntesDaEntrada: 0,
      loteId: null, papelReprodutivo: "NENHUM", composicao: [], pesoEntradaKg: null,
      maeId: null, maeExternaId: null, paiId: null, paiExternoId: null,
    },
    entradaSegueOperacao: true,
    resumo: { nome, brinco, sexo: "F", aptidao: "CORTE" },
    pesoPago: "", preco: "", categoriaId: "", centroCustoId: "",
  };
}
