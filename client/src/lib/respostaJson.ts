/** O navegador pode receber os cabeçalhos de sucesso e perder o corpo ao
 * navegar ou cair a rede. Uma leitura interrompida não é um resultado vazio. */
export async function lerRespostaJson(resposta: Response, metodo = "GET") {
  if ((resposta.status === 204 || resposta.status === 205) && metodo.toUpperCase() !== "GET") return undefined;
  try {
    const dados = await resposta.json();
    // Um rascunho inexistente é um null legítimo. Os erros HTTP podem vir
    // sem corpo ou como HTML e seguem o tratamento de cada módulo.
    return !resposta.ok && dados == null ? {} : dados;
  } catch (erro) {
    if (erro instanceof Error && erro.name === "AbortError") throw erro;
    if (!resposta.ok) return {};
    throw new Error(metodo.toUpperCase() === "GET"
      ? "A resposta ficou incompleta. Confira a conexão e tente carregar novamente."
      : "A confirmação ficou incompleta. Consulte o registro antes de repetir a operação.");
  }
}
