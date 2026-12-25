// Mesmo dia civil de hojeFazenda no servidor. A data de um manejo já
// recebido como YYYY-MM-DD não passa por conversão de fuso.
const calendario = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" });

export function diaOperacional(instante: Date): string {
  return calendario.format(instante);
}

export function hojeOperacional(): string {
  return diaOperacional(new Date());
}
