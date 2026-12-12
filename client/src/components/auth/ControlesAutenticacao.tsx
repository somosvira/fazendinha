import { ArrowLeft, LockKeyhole, Mail } from "lucide-react";
import type { ReactNode } from "react";

export type NavegacaoAcesso = {
  emailInicial?: string;
  onAlterarEmail?: (email: string) => void;
  onNavegar?: (email: string) => void;
};

export function EntradaAutenticacao({ tipo, children }: {
  tipo: "email" | "senha";
  children: ReactNode;
}) {
  const Icone = tipo === "email" ? Mail : LockKeyhole;
  return (
    <div className="auth-entrada">
      <Icone className="auth-icone" size={19} aria-hidden />
      {children}
    </div>
  );
}

export function LinkAcesso({ destino, navegar }: {
  destino: "recuperar" | "voltar" | "entrar";
  navegar?: () => void;
}) {
  const recuperar = destino === "recuperar";
  return (
    <a
      href={recuperar ? "/forgot-password" : "/signin"}
      className={destino === "entrar" ? "auth-acao" : recuperar ? "auth-link" : "auth-link auth-voltar"}
      onClick={(event) => {
        if (!navegar || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        navegar();
      }}
    >
      {destino === "voltar" && <ArrowLeft size={19} aria-hidden />}
      {recuperar ? "Esqueci a senha" : "Voltar para entrar"}
    </a>
  );
}
