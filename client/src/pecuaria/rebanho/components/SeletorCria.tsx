import { useEffect, useState } from "react";
import { classeInput } from "../../../financeiro/PainelCadastro";
import { listarAnimais } from "../api";
import type { AnimalResumo } from "../types";
import { ANIMAIS_POR_PAGINA, ListaSelecaoAnimal, PaginacaoSelecaoAnimal } from "./ListaSelecaoAnimal";

const dataBR = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });

export function SeletorCria({ propriedadeId, selecionado, impedimento, onSelecionar }: {
  propriedadeId: number;
  selecionado?: string;
  impedimento: (animal: AnimalResumo) => string | undefined;
  onSelecionar: (animal: AnimalResumo) => void;
}) {
  const [busca, setBusca] = useState("");
  const [pagina, setPagina] = useState(1);
  const [revisao, setRevisao] = useState(0);
  const [resultado, setResultado] = useState<{ itens: AnimalResumo[]; total: number } | null>(null);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    const controle = new AbortController();
    const timer = window.setTimeout(() => {
      void listarAnimais({ busca: busca.trim() || undefined, situacao: "TODOS", page: pagina, pageSize: ANIMAIS_POR_PAGINA }, propriedadeId, controle.signal)
        .then(dados => { if (!controle.signal.aborted) setResultado(dados); })
        .catch(() => { if (!controle.signal.aborted) setErro(true); });
    }, 250);
    return () => { window.clearTimeout(timer); controle.abort(); };
  }, [busca, pagina, propriedadeId, revisao]);

  function reiniciarConsulta() {
    setResultado(null);
    setErro(false);
  }

  return <div className="space-y-3">
    <label className="block text-sm font-medium">Buscar por brinco ou nome
      <input className={classeInput} value={busca} onChange={evento => {
        reiniciarConsulta();
        setBusca(evento.target.value);
        setPagina(1);
      }} />
    </label>
    {erro ? <p role="alert" className="text-sm">Não foi possível carregar os animais do sítio.{" "}
      <button type="button" className="text-mast underline" onClick={() => { reiniciarConsulta(); setRevisao(valor => valor + 1); }}>Tentar novamente</button>
    </p> : !resultado ? <p role="status">Carregando animais…</p> : <>
      <ListaSelecaoAnimal
        rotulo="Animais da fazenda"
        colunas={["Animal", "Sexo", "Nascimento"]}
        itens={resultado.itens.map(animal => ({
          id: animal.id,
          nome: [animal.brinco, animal.nome].filter(Boolean).join(" · "),
          detalhe: animal.sexo === "F" ? "Fêmea" : "Macho",
          origem: `${dataBR.format(new Date(animal.dataNascimento))}${animal.nascimentoEstimado ? " · estimado" : ""}`,
          impedimento: impedimento(animal),
        }))}
        selecionado={selecionado}
        onSelecionar={id => {
          const animal = resultado.itens.find(item => item.id === id);
          if (animal) onSelecionar(animal);
        }}
      />
      <PaginacaoSelecaoAnimal pagina={pagina} total={resultado.total} onMudar={valor => { reiniciarConsulta(); setPagina(valor); }} />
    </>}
  </div>;
}
