-- O índice único *_key cobre as mesmas colunas, na mesma ordem, e
-- continua a impedir duas programações iniciadas no mesmo dia no sítio.
DROP INDEX pecuaria."ProgramacaoRetiradaLeite_propriedadeId_vigenteDesde_idx";
