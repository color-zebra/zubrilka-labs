#!/usr/bin/env bash
# То, что каждое утро запускает CI: всё из этой папки — в кластер.
set -e
cd "$(dirname "$0")"

kubectl apply -f manifests/
helm upgrade --install cart ./cart -f cart-values.yaml --set keepHours=24

for name in site api price sms cart; do
  kubectl rollout status deployment "$name" --timeout="${WAIT:-60s}"
done
