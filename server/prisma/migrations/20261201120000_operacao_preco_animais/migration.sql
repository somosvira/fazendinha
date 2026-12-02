-- Compra de animais: como o preço foi combinado (#395). Nulo nas compras anteriores.
ALTER TABLE "public"."Operacao" ADD COLUMN "precoAnimais" TEXT;
