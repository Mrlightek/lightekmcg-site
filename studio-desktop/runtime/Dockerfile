FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 ffmpeg && rm -rf /var/lib/apt/lists/*
COPY worker.pyz /opt/lightek/worker.pyz
USER 65534:65534
RUN python3 -I /opt/lightek/worker.pyz --self-test
ENV LIGHTEK_RUNTIME_BIND=0.0.0.0
EXPOSE 8791
ENTRYPOINT ["python3","-I","/opt/lightek/worker.pyz"]
