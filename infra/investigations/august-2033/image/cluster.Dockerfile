# Управляющая часть и узлы: один и тот же k3s, роль задаёт start.sh.
FROM rancher/k3s:v1.37.4-k3s1
COPY start.sh registries.yaml /lab/
ENTRYPOINT ["/bin/sh", "/lab/start.sh"]
