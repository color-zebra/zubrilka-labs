# Ollama из пакета Alpine: 80 МБ вместо 3,5 ГБ. Официальный образ почти целиком состоит из библиотек для видеокарты.
# Работает только на процессоре. Есть видеокарта или Mac — раздел «Своя Ollama» в README.
FROM alpine:3.24.4@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf
RUN apk add --no-cache 'ollama~0.17.7'
# В пакете нет этой ссылки. Без неё Ollama молча берёт сборку без ускорений процессора и работает в четыре раза медленнее.
RUN [ -e /usr/lib/ollama/libggml-base.so.0 ] || ln -s libggml-base.so /usr/lib/ollama/libggml-base.so.0
LABEL org.opencontainers.image.source=https://github.com/color-zebra/zubrilka-labs org.opencontainers.image.licenses=MIT
COPY ollama-LICENSE llamacpp-LICENSE /licenses/
ENV OLLAMA_HOST=0.0.0.0 OLLAMA_KEEP_ALIVE=30m
CMD ["ollama", "serve"]
