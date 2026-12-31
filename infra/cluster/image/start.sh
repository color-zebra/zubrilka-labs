#!/bin/sh
# Программам на узле достаётся одно и то же на любом компьютере: 2 ядра и 2 ГБ. Остальное узел записывает за системой.
set -e
cores=$(nproc)
memory=$(awk '/MemTotal/ { print int($2 / 1024) }' /proc/meminfo)
spare_cores=$((cores > 2 ? cores - 2 : 0))
spare_memory=$((memory > 2148 ? memory - 2148 : 0))

mkdir -p /etc/lab /etc/rancher/k3s /var/lib/rancher/k3s/server/manifests
cat >/etc/lab/kubelet.yaml <<END
apiVersion: kubelet.config.k8s.io/v1beta1
kind: KubeletConfiguration
failCgroupV1: false
failSwapOn: false
syncFrequency: 10s
crashLoopBackOff: { maxContainerRestartPeriod: 10s }
systemReserved: { cpu: "$spare_cores", memory: ${spare_memory}Mi }
END
cp /lab/registries.yaml /etc/rancher/k3s/registries.yaml
cp /lab/platform/*.yaml /var/lib/rancher/k3s/server/manifests/

# Запрос к Service, у которого нет ни одной копии, получает отказ сразу и здесь, на узле. Без этой строки он ушёл бы из кластера
# наружу, и ответ зависел бы от компьютера: где-то тишина, а где-то 502 от Docker Desktop. Правила самого Kubernetes стоят раньше.
iptables -t nat -C PREROUTING -d 10.43.0.0/16 -p tcp -j DNAT --to-destination 10.42.0.1:1 2>/dev/null ||
  iptables -t nat -A PREROUTING -d 10.43.0.0/16 -p tcp -j DNAT --to-destination 10.42.0.1:1

# Ключ для ноутбука: тот же, что пишет k3s, но с именем этого контейнера и сразу в пространстве «Экскурсий».
rm -f /keys/kubeconfig /keys/k3s.yaml
(
  until [ -s /keys/k3s.yaml ]; do sleep 0.2; done
  sed 's/127\.0\.0\.1/cluster/; s/^    user: default/    user: default\n    namespace: tours/' /keys/k3s.yaml >/keys/kubeconfig.new
  mv /keys/kubeconfig.new /keys/kubeconfig
) &

exec k3s server \
  --node-name=node-1 --tls-san=cluster \
  --write-kubeconfig=/keys/k3s.yaml --write-kubeconfig-mode=644 \
  --disable=traefik,servicelb,local-storage --disable-cloud-controller --disable-helm-controller \
  --disable-default-registry-endpoint \
  --kubelet-arg=config=/etc/lab/kubelet.yaml \
  --kube-controller-manager-arg=horizontal-pod-autoscaler-sync-period=5s \
  --kube-controller-manager-arg=horizontal-pod-autoscaler-initial-readiness-delay=5s \
  --kube-controller-manager-arg=horizontal-pod-autoscaler-cpu-initialization-period=60s \
  --kube-controller-manager-arg=horizontal-pod-autoscaler-downscale-stabilization=60s
