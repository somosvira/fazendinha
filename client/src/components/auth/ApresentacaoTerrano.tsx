import { TerranoSymbol } from "../TerranoLogo";

export function ApresentacaoTerrano() {
  return (
    <div className="auth-apresentacao">
      <div className="auth-marca">
        <div className="auth-marca-linha">
          <TerranoSymbol size={112} tone="light" strokeWidth={4.2} className="auth-marca-simbolo" />
          <span className="auth-marca-nome" aria-hidden="true">Terrano</span>
        </div>
        <p className="auth-marca-subtitulo">Gestão rural</p>
      </div>
    </div>
  );
}
