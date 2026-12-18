FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS node
FROM python:3.13-slim-bookworm@sha256:f0fa218d5b06f9b9235024fa061cde2cb141f726de52134471053d2d9b5324a3
RUN python -m pip install --no-cache-dir --only-binary=:all: numpy==2.3.5
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY typescript /opt/typescript
RUN ln -s /opt/typescript/bin/tsc /usr/local/bin/tsc && tsc -v && node -v
COPY game /game
ENV HOME=/work OPENBLAS_NUM_THREADS=1
WORKDIR /work
