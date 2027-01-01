#!/bin/sh
# cloud — управляющая часть, программ на ней нет, как в управляемом кластере. node — узел: программам остаётся 3,6 ядра и 13 ГБ.
set -e
mkdir -p /etc/lab /etc/rancher/k3s
cp /lab/registries.yaml /etc/rancher/k3s/registries.yaml
if [ "$1" = cloud ]; then
  rm -f /keys/kubeconfig
  (until [ -s /etc/rancher/k3s/k3s.yaml ]; do sleep 0.2; done
   sed 's/127\.0\.0\.1/cloud/; s/^    user: default/    user: default\n    namespace: prod/' /etc/rancher/k3s/k3s.yaml >/keys/new && mv /keys/new /keys/kubeconfig) &
  # Числа автомасштабирования — обычные для Kubernetes: замер раз в 15 с, вниз через 5 минут. Ноль копий с 1.37 разрешён без настройки.
  exec k3s server --disable-agent --egress-selector-mode=cluster --token=klyuch --tls-san=cloud --write-kubeconfig-mode=644 \
    --disable=traefik,servicelb,local-storage --disable-cloud-controller --disable-helm-controller --disable-default-registry-endpoint
fi
cores=$(nproc); memory=$(awk '/MemTotal/ { print int($2 / 1024) }' /proc/meminfo)
cat >/etc/lab/kubelet.yaml <<END
apiVersion: kubelet.config.k8s.io/v1beta1
kind: KubeletConfiguration
failCgroupV1: false
failSwapOn: false
containerLogMaxSize: 200Mi
systemReserved: { cpu: "$((cores * 1000 > 3600 ? cores * 1000 - 3600 : 0))m", memory: "$((memory > 13412 ? memory - 13412 : 0))Mi" }
END
exec k3s agent --server=https://cloud:6443 --token=klyuch --node-name="$(hostname)" --disable-default-registry-endpoint --kubelet-arg=config=/etc/lab/kubelet.yaml
