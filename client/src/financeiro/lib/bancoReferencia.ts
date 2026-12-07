export function normalizarNomeBanco(nome: string) {
  return nome.normalize("NFC").trim().replace(/\s+/g, " ");
}

export function chaveNomeBanco(nome: string) {
  return normalizarNomeBanco(nome).toLocaleLowerCase("pt-BR");
}
