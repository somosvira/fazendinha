import { z } from "zod";

export const horarioLactacaoSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use o horário da fazenda em HH:mm");
