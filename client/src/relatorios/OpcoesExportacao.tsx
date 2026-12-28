import { Download, FileSpreadsheet, FileText, Printer, Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FormatoArquivo } from "./exportacao";

const formatos = [
  { id: "xlsx", nome: "Excel", titulo: "Excel editável", descricao: "Tabelas e gráficos editáveis (.xlsx)", Icone: FileSpreadsheet },
  { id: "pdf", nome: "PDF", descricao: "Relatório pronto para imprimir (.pdf)", Icone: FileText },
  { id: "csv", nome: "CSV", descricao: "Somente os dados das tabelas (.csv)", Icone: Table2 },
] as const;

type Props = { bloqueado: boolean } & (
  | { modo: "emitir"; escolher: (formato: FormatoArquivo) => void }
  | { modo: "baixar"; escolher: (formato: FormatoArquivo | "imprimir") => void }
);

export function OpcoesExportacao(props: Props) {
  if (props.modo === "emitir") return (
    <div className="cr-formatos">
      {formatos.map((item) => (
        <button key={item.id} className="cr-opcao" disabled={props.bloqueado} onClick={() => props.escolher(item.id)}>
          <item.Icone />
          <span>
            <b>{"titulo" in item ? item.titulo : item.nome}</b>
            <small>{item.descricao}</small>
          </span>
        </button>
      ))}
    </div>
  );
  return (
    <>
      {formatos.map(({ id, nome }) => (
        <Button key={id} variant="outline" disabled={props.bloqueado} onClick={() => props.escolher(id)}>
          <Download />
          Baixar {nome}
        </Button>
      ))}
      <Button disabled={props.bloqueado} onClick={() => props.escolher("imprimir")}>
        <Printer />
        Imprimir
      </Button>
    </>
  );
}
