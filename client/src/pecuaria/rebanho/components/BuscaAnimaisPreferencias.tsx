import { campos } from "./busca-contrato";

type Props = {
  marcados: string[];
  definir: (novos: string[]) => void;
};

export function PreferenciasBusca({ marcados, definir }: Props) {
  const eixos = [...new Set(campos.map((c) => c.eixo))];
  return (
    <>
      <p>Animal permanece fixo. Escolha até seis colunas ({marcados.length}/6).</p>
      {eixos.map((eixo) => {
        const grupo = campos.filter((c) => c.eixo === eixo && c.chave !== "id" && c.chave !== "name");
        return (
          <section key={eixo} className="busca-preferencias">
            <div>
              <h4>{eixo}</h4>
            </div>
            {grupo.map((c) => {
              const marcado = marcados.includes(c.chave);
              return (
                <label className="busca-eixos-check" key={c.chave}>
                  <input
                    type="checkbox"
                    checked={marcado}
                    disabled={!marcado && marcados.length >= 6}
                    onChange={() => definir(marcado ? marcados.filter((k) => k !== c.chave) : [...marcados, c.chave])}
                  />
                  {c.rotulo}
                </label>
              );
            })}
          </section>
        );
      })}
    </>
  );
}
