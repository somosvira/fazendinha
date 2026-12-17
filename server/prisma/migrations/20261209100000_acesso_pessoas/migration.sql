UPDATE public."Usuario" SET abas = array_append(abas, 'pessoas')
WHERE papel IN ('proprietario', 'secretaria', 'contador')
  AND ('financeiro' = ANY(areas) OR dono)
  AND 'verSalarios' = ANY(flags) AND 'verValores' = ANY(flags)
  AND 'gastos' = ANY(abas) AND NOT ('pessoas' = ANY(abas));
