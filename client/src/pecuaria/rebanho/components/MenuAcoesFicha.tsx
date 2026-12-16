import { ChevronDown, type LucideIcon } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../../../components/ui/dropdown-menu";

export interface AcaoFicha {
  id: string;
  rotulo: string;
  onSelect: () => void;
  icon?: LucideIcon;
  perigo?: boolean;
  disabled?: boolean;
}

/** Menu por teclado, com foco e fechamento geridos pela primitiva Radix existente. */
export function MenuAcoesFicha({ rotulo = "Mais ações", itens }: { rotulo?: string; itens: AcaoFicha[] }) {
  if (itens.length === 0) return null;
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><button type="button" className="menu-acoes-ficha-gatilho">{rotulo}<ChevronDown size={16} aria-hidden="true" /></button></DropdownMenuTrigger>
    {/* A lista é renderizada no body. Use a mesma camada de SelectCampo, acima do modal da ficha. */}
    <DropdownMenuContent align="end" collisionPadding={8}
      className="menu-acoes-ficha-lista z-[1300] max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto">
      {itens.map(({ id, rotulo: texto, icon: Icon, perigo, disabled, onSelect }) => <DropdownMenuItem key={id} disabled={disabled} onSelect={onSelect} className={perigo ? "text-destructive focus:text-destructive" : undefined}>{Icon && <Icon size={16} aria-hidden="true" />}{texto}</DropdownMenuItem>)}
    </DropdownMenuContent>
  </DropdownMenu>;
}
