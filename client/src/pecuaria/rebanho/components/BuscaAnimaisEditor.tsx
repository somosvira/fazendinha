import { useEffect, useRef, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { campos, rotuloOpcao, type FiltroBusca, type ValorBusca } from "./busca-contrato";

type Campo = (typeof campos)[number];
type Operador = Exclude<FiltroBusca, string[]>["op"];
const rotulos: Record<Operador, string> = {
  min: "A partir de",
  max: "Até",
  range: "Entre",
  eq: "Igual a",
  contains: "Contém",
  starts: "Começa com",
  exact: "É igual a",
  has: "Com informação",
  none: "Sem informação",
  list: "Lista de identificações",
};
export const nomeCampo = (chave: string) => campos.find((c) => c.chave === chave)?.rotulo ?? chave;
export function formatarValor(chave: string, valor: ValorBusca | undefined) {
  if (valor == null) return "—";
  const campo = campos.find((c) => c.chave === chave);
  if (Array.isArray(valor)) return valor.map(rotuloOpcao).join(", ");
  if (typeof valor === "number") return valor.toLocaleString("pt-BR") + (campo?.unidade ? " " + campo.unidade : "");
  if (campo?.tipo === "date" && /^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor.split("-").reverse().join("/");
  return rotuloOpcao(valor);
}
export function formatarCriterio(chave: string, filtro: FiltroBusca) {
  if (Array.isArray(filtro)) return filtro.map(rotuloOpcao).join(" ou ");
  if (["has", "none"].includes(filtro.op)) return rotulos[filtro.op];
  if (filtro.op === "range") return `${formatarValor(chave, filtro.a)} – ${formatarValor(chave, filtro.b)}`;
  return `${rotulos[filtro.op]} ${formatarValor(chave, filtro.op === "max" ? filtro.b : filtro.a)}`;
}
export function exigeBaixa(chave: string, valor?: FiltroBusca | null) {
  return (
    !!valor &&
    ["exit", "exitDate", "reason"].includes(chave) &&
    (Array.isArray(valor) ? !valor.includes("Sem informação") : valor.op !== "none")
  );
}

export type EstadoCampo = { op: Operador; a: string; b: string };
export function estadoInicial(campo: Campo, atual?: FiltroBusca): EstadoCampo {
  const valor = Array.isArray(atual) ? undefined : atual;
  return {
    op: valor?.op ?? (campo.tipo === "text" ? "contains" : "range"),
    a: String(valor?.a ?? ""),
    b: String(valor?.b ?? ""),
  };
}
export function lerCampo(campo: Campo, { op, a, b }: EstadoCampo): FiltroBusca | null {
  const converter = (v: string) => (campo.tipo === "num" ? Number(v) : v.trim());

  if (op === "has" || op === "none") return { op };
  const precisaA = op !== "max",
    precisaB = op === "range" || op === "max";
  if ((precisaA && !a.trim()) || (precisaB && !b.trim())) return null;
  if (campo.tipo === "num") {
    const valido = (v: string) => {
      const n = Number(v);
      return (
        Number.isFinite(n) &&
        (campo.chave === "gain" || n >= 0) &&
        (campo.chave !== "age" || n <= 600) &&
        (!["age", "parity", "services", "del", "gest", "dpp", "interval", "weightDays", "serviceDays"].includes(
          campo.chave,
        ) ||
          Number.isInteger(n))
      );
    };
    if ((precisaA && !valido(a)) || (precisaB && !valido(b))) return null;
  }
  if (
    campo.tipo === "text" &&
    (op === "list"
      ? a
          .trim()
          .split(/[\s,;]+/)
          .filter(Boolean).length > 500 || a.length > 12000
      : a.length > 512)
  )
    return null;
  if (op === "range" && converter(a) > converter(b)) return null;
  return { op, ...(precisaA ? { a: converter(a) } : {}), ...(precisaB ? { b: converter(b) } : {}) };
}

export function EntradasCriterio({
  campo,
  estado,
  alterar,
  linha = false,
}: {
  campo: Campo;
  estado: EstadoCampo;
  alterar: (novo: EstadoCampo) => void;
  linha?: boolean;
}) {
  const { op, a, b } = estado;
  const modos: Operador[] =
    campo.tipo === "text"
      ? ["contains", "starts", "exact", ...(campo.chave === "id" ? ["list" as const] : []), "has", "none"]
      : ["range", "min", "max", "eq", "has", "none"];
  const tipoInput = campo.tipo === "num" ? "number" : campo.tipo === "date" ? "date" : "text";
  const prefixo = linha ? campo.rotulo + " · " : "";
  const unidade = campo.unidade ? " (" + campo.unidade + ")" : "";
  const primeiro = (op === "range" ? "Mínimo" : "Valor") + unidade;
  const segundo = "Máximo" + unidade;
  return (
    <>
      {linha ? (
        <Select value={op} onValueChange={(v) => alterar({ ...estado, op: v as Operador })}>
          <SelectTrigger aria-label={prefixo + "Condição"}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="start" pesquisavel={false} collisionPadding={12} className="busca-opcoes-rapidas z-[1450]">
            {modos.map((m) => (
              <SelectItem key={m} value={m} data-value={m}>
                {rotulos[m]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <label>
          <span>Condição</span>
          <select value={op} onChange={(e) => alterar({ ...estado, op: e.target.value as Operador })}>
            {modos.map((m) => (
              <option key={m} value={m}>
                {rotulos[m]}
              </option>
            ))}
          </select>
        </label>
      )}
      {op !== "none" && op !== "has" && (
        <div className="busca-editor-valores">
          {op !== "max" && (
            <label>
              <span className={linha ? "sr-only" : undefined}>
                {prefixo}
                {primeiro}
              </span>
              {op === "list" ? (
                <textarea
                  maxLength={12000}
                  value={a}
                  onChange={(e) => alterar({ ...estado, a: e.target.value })}
                  placeholder="Separe os brincos por vírgula, espaço ou linha"
                />
              ) : (
                <input
                  type={tipoInput}
                  placeholder={linha ? (op === "range" ? "Mínimo" : "Valor") : undefined}
                  maxLength={campo.tipo === "text" ? 512 : undefined}
                  step={campo.tipo === "num" ? "any" : undefined}
                  value={a}
                  onChange={(e) => alterar({ ...estado, a: e.target.value })}
                />
              )}
            </label>
          )}
          {(op === "range" || op === "max") && (
            <label>
              <span className={linha ? "sr-only" : undefined}>
                {prefixo}
                {segundo}
              </span>
              <input
                type={tipoInput}
                placeholder={linha ? "Máximo" : undefined}
                step={campo.tipo === "num" ? "any" : undefined}
                value={b}
                onChange={(e) => alterar({ ...estado, b: e.target.value })}
              />
            </label>
          )}
        </div>
      )}
    </>
  );
}

// Os intervalos rápidos e a edição em linha compartilham operadores e validação.
export function EditorCriterio({
  campo,
  atual,
  onAplicar,
  onPrevia,
}: {
  campo: Campo;
  atual?: FiltroBusca;
  onAplicar: (f?: FiltroBusca) => void;
  onPrevia: (f: FiltroBusca, sinal: AbortSignal) => Promise<number>;
}) {
  const [estado, setEstado] = useState(() => estadoInicial(campo, atual));
  const [erro, setErro] = useState("");
  const [previa, setPrevia] = useState<number | null>(null);
  const previaRef = useRef(onPrevia);
  previaRef.current = onPrevia;
  const criterio = lerCampo(campo, estado);
  const chavePrevia = JSON.stringify(criterio);
  useEffect(() => {
    setPrevia(null);
    if (criterio === null) return;
    const controller = new AbortController();
    const timer = window.setTimeout(
      () =>
        previaRef
          .current(criterio, controller.signal)
          .then((n) => {
            if (!controller.signal.aborted) setPrevia(n);
          })
          .catch(() => {}),
      300,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [chavePrevia]);
  const validar = () => {
    if (criterio === null) {
      setErro(
        estado.op === "range" && estado.a.trim() && estado.b.trim()
          ? "O valor máximo deve ser igual ou maior que o mínimo."
          : "Preencha valores válidos para o filtro.",
      );
      return;
    }
    onAplicar(criterio);
  };

  return (
    <>
      <EntradasCriterio
        campo={campo}
        estado={estado}
        alterar={(v) => {
          setErro("");
          setEstado(v);
        }}
      />
      {erro && <p role="alert">{erro}</p>}
      {previa !== null && (
        <p className="busca-eixos-previa" role="status">
          {previa} {previa === 1 ? "animal corresponde" : "animais correspondem"}
        </p>
      )}
      <div className="busca-eixos-editor-acoes">
        <Button variant="outline" onClick={() => onAplicar()}>
          Limpar
        </Button>
        <Button onClick={validar}>Aplicar filtro</Button>
      </div>
    </>
  );
}
