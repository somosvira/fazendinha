import { FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { login } from "../api/auth";
import type { UsuarioSessao } from "../lib/auth";
import { CampoSenha } from "./CampoSenha";
import { EntradaAutenticacao, LinkAcesso, type NavegacaoAcesso } from "./auth/ControlesAutenticacao";
import { LayoutAutenticacao } from "./auth/LayoutAutenticacao";

export function Login({ onEntrar, emailInicial = "", onAlterarEmail, onNavegar }: NavegacaoAcesso & {
  onEntrar?: (token: string, usuario: UsuarioSessao) => void;
} = {}) {
  const [email, setEmail] = useState(emailInicial);
  const [senha, setSenha] = useState("");
  const [validando, setValidando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const emCurso = useRef(false);
  // Uma resposta tardia não deve abrir a sessão depois de sair da tela.
  useEffect(() => () => { emCurso.current = false; }, []);
  const erroRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (erro) erroRef.current?.focus(); }, [erro]);

  const navegar = onNavegar && (() => onNavegar(email));

  const submeter = async (event: FormEvent) => {
    event.preventDefault();
    if (!email.trim() || !senha || emCurso.current) return;

    emCurso.current = true;
    setValidando(true);
    setErro(null);
    try {
      const { token, usuario } = await login(email.trim().toLowerCase(), senha);
      if (emCurso.current) onEntrar?.(token, usuario);
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Falha de rede.");
      emCurso.current = false;
      setValidando(false);
    }
  };

  return (
    <LayoutAutenticacao titulo="Entrar">
      <form onSubmit={submeter} className="auth-formulario">
        <div className="auth-campo">
          <label htmlFor="login-email" className="auth-rotulo">E-mail</label>
          <EntradaAutenticacao tipo="email">
            <Input
              id="login-email"
              type="email"
              required
              maxLength={254}
              autoFocus
              autoComplete="username"
              placeholder="voce@fazenda.com.br"
              value={email}
              disabled={validando}
              onChange={(event) => {
                setEmail(event.target.value);
                onAlterarEmail?.(event.target.value);
              }}
              className="auth-input"
            />
          </EntradaAutenticacao>
        </div>

        <div className="auth-campo">
          <div className="auth-campo-cabecalho">
            <label htmlFor="login-senha" className="auth-rotulo">Senha</label>
            <LinkAcesso destino="recuperar" navegar={navegar} />
          </div>
          <EntradaAutenticacao tipo="senha">
            <CampoSenha
              id="login-senha"
              autoComplete="current-password"
              required
              placeholder="Sua senha"
              value={senha}
              disabled={validando}
              onChange={(event) => setSenha(event.target.value)}
              className="auth-input"
            />
          </EntradaAutenticacao>
        </div>

        {erro && (
          <p ref={erroRef} tabIndex={-1} role="alert" className="auth-erro">{erro}</p>
        )}

        <Button type="submit" disabled={!email || !senha || validando} className="auth-acao">
          {validando ? "Entrando…" : "Entrar"}
        </Button>

        <p className="auth-ajuda">Sem acesso? Peça um convite a quem administra a fazenda.</p>
      </form>
    </LayoutAutenticacao>
  );
}
