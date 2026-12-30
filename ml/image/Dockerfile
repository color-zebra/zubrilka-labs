# Один образ на всё: Jupyter в браузере и команда lab.
FROM python:3.14.11-slim@sha256:6d1ef73b35eb9aa9e2e268517bc82e2e8ec7a74dbac397b46c70b020331084d0
# Версии прибиты вместе с зависимостями: от другой версии scikit-learn числа в уроках могли бы сдвинуться.
COPY requirements.txt /
RUN pip install --no-cache-dir -r /requirements.txt
# Без этого Jupyter встречает ученика вопросом про новости.
COPY overrides.json /usr/local/share/jupyter/lab/settings/overrides.json
# На Linux лаборатория работает от имени хозяина папки, а домашней папки у него здесь нет.
RUN mkdir -p /home/lab && chmod 777 /home/lab
# Тетради считают на одном ядре: деревьям и таблицам этого хватает, а соседние процессы не толкаются.
ENV OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
ENV HOME=/home/lab PYTHONPATH=/ml PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /ml/workspace
ENTRYPOINT ["python", "-m", "lab"]
