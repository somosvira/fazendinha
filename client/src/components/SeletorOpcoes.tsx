import type { LucideIcon } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";
import "./visualizacao-consulta.css";

type Opcao<T extends string> = { valor: T; texto: string; icone?: LucideIcon };

/** Uma opção permanece selecionada. As setas movem o foco e Enter/Espaço confirmam. */
export function SeletorOpcoes<T extends string>({ rotulo, valor, opcoes, onChange, className = "consulta-visual-alternador" }: {
  rotulo: string;
  valor: T;
  opcoes: readonly Opcao<T>[];
  onChange: (valor: T) => void;
  className?: string;
}) {
  // Radix usa role=radio no modo single. Preservamos os botões pressionados
  // das barras de consulta e ignoramos cliques que desmarcariam a opção ativa.
  return <ToggleGroup type="multiple" role="group" value={[valor]} aria-label={rotulo}
    className={className} onValueChange={valores => {
      const proxima = opcoes.find(opcao => opcao.valor !== valor && valores.includes(opcao.valor));
      if (proxima) onChange(proxima.valor);
    }}>
    {opcoes.map(({ valor: id, texto, icone: Icone }) =>
      <ToggleGroupItem key={id} value={id} aria-label={texto} className="h-auto">
        {Icone && <Icone size={16} aria-hidden />}<span>{texto}</span>
      </ToggleGroupItem>)}
  </ToggleGroup>;
}
