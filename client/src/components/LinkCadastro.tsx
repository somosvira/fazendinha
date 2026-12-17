import { navegarPara } from "../router";

export function LinkCadastro({ href, children }: { href: string; children: React.ReactNode }) {
  return <a href={href} onClick={e => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navegarPara(href);
  }}>{children}</a>;
}
