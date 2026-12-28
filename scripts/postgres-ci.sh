#!/usr/bin/env bash
# Um PostgreSQL por máquina descartável do Actions, com porta restrita ao próprio executor.
set -euo pipefail
if [[ ${GITHUB_ACTIONS:-} != true || ${RUNNER_OS:-} != Linux ]]; then
  echo 'Use apenas nos executores Linux do GitHub Actions.' >&2
  exit 1
fi
versao=${1:?informe a versão}
usuario=${2:?informe o usuário}
banco=${3:?informe o banco}

# Os dois registros distribuem a mesma imagem oficial. Limites de download em
# um deles não devem impedir a execução de toda a bateria.
imagem="public.ecr.aws/docker/library/postgres:$versao-alpine"
if ! timeout 90 docker pull --quiet "$imagem"; then
  imagem="docker.io/library/postgres:$versao-alpine"
  echo "Espelho indisponível. Tentando $imagem."
  timeout 90 docker pull --quiet "$imagem"
fi

docker run --detach --rm --name postgres-ci --pull=never \
  --publish 127.0.0.1:5432:5432 \
  --env POSTGRES_USER="$usuario" --env POSTGRES_PASSWORD="$usuario" --env POSTGRES_DB="$banco" \
  "$imagem"

# A instância provisória que inicializa a imagem aceita apenas socket Unix.
for tentativa in {1..50}; do
  if docker exec postgres-ci pg_isready -q -h 127.0.0.1 -U "$usuario" -d "$banco"; then
    exit 0
  fi
  sleep 1
done
echo 'PostgreSQL não ficou pronto no prazo.' >&2
docker logs postgres-ci
exit 1
