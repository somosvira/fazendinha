/* Assistente do app do celular: a mesma conversa e o mesmo Radar da IA Terrano.
 * No canal app (cabeçalho do servidor) a conversa é aberta, com os dados da fazenda
 * e busca na internet; aqui some o que não cabe no app: modo editar, anexos e o painel Hoje. */
import { useState } from "react";
import { History, Plus } from "lucide-react";
import { AssistenteConsulta } from "../components/AssistenteConsulta";
import { Button } from "../components/ui/button";
import { SubTabs } from "../components/SubTabs";
import { Radar } from "./Radar";
import "./pagina-ia.css";

type Aba = "conversa" | "radar";

export function PaginaAssistenteApp({ propriedadeId, onAbrirFonte }: {
  propriedadeId: number | null;
  onAbrirFonte: (url: string, sitio: number | null) => void;
}) {
  const [aba, setAba] = useState<Aba>("conversa");
  const [pergunta, setPergunta] = useState("");
  const [nova, setNova] = useState(0);
  const [historico, setHistorico] = useState(0);
  return (
    <section className="pagina-ia pagina-ia-app">
      <header className="pagina-ia-cabecalho">
        <h1>Assistente</h1>
        {aba === "conversa" && (
          <div>
            <Button variant="ghost" size="icon" aria-label="Histórico de conversas" onClick={() => setHistorico((v) => v + 1)}>
              <History size={20} aria-hidden />
            </Button>
            <Button variant="ghost" size="icon" aria-label="Nova conversa" onClick={() => { setPergunta(""); setNova((v) => v + 1); }}>
              <Plus size={22} aria-hidden />
            </Button>
          </div>
        )}
      </header>
      <SubTabs<Aba>
        tabs={[
          { id: "conversa", label: "Conversa" },
          { id: "radar", label: "Radar" },
        ]}
        active={aba}
        onSelect={setAba}
        ariaLabel="Assistente"
        idDaAba={(id) => `ia-app-aba-${id}`}
        idDoPainel={(id) => `ia-app-painel-${id}`}
      />
      <div role="tabpanel" id="ia-app-painel-conversa" aria-labelledby="ia-app-aba-conversa" hidden={aba !== "conversa"}>
        <AssistenteConsulta
          key={propriedadeId ?? "consolidado"}
          pagina
          app
          ativo={aba === "conversa"}
          perguntaInicial={pergunta}
          novaConversaVersao={nova}
          abrirHistoricoVersao={historico}
          onAbrirFonte={onAbrirFonte}
        />
      </div>
      {aba === "radar" && (
        <div role="tabpanel" id="ia-app-painel-radar" aria-labelledby="ia-app-aba-radar">
          <Radar
            propriedadeId={propriedadeId}
            onPerguntar={(texto) => { setPergunta(texto); setAba("conversa"); }}
            onAbrirFonte={(url) => onAbrirFonte(url, propriedadeId)}
          />
        </div>
      )}
    </section>
  );
}
