# Образ сцены far-copy: общий образ папки и к нему сетевой экран и ping. Сам общий образ не меняется.
ARG BASE=zubrilka-s20c
FROM ${BASE}
RUN for try in 1 2 3; do \
    if apt-get -o APT::Update::Error-Mode=any update && apt-get -o Acquire::Retries=5 install -y --no-install-recommends iptables iputils-ping; \
    then exit 0; fi; \
    echo "Попытка $try не удалась, пробуем ещё раз"; sleep 5; \
  done; exit 1
RUN rm -rf /var/lib/apt/lists/*
