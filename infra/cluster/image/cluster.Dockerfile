# Кластер: k3s, настройки узла и служебные программы. Образы программ он берёт со склада на ноутбуке.
FROM rancher/k3s:v1.37.4-k3s1
COPY image/start.sh image/registries.yaml /lab/
COPY image/platform /lab/platform
ENTRYPOINT ["/bin/sh", "/lab/start.sh"]
CMD []
