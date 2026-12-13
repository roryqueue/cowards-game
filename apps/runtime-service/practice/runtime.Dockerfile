FROM node@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS node
FROM alpine@sha256:14358309a308569c32bdc37e2e0e9694be33a9d99e68afb0f5ff33cc1f695dce AS wasi
ADD --checksum=sha256:9d92e6dc04630f617e0e5d532327a5a917ac4898587e07f4fb7a5fc7fffef760 https://github.com/bytecodealliance/wasmtime/releases/download/v45.0.0/wasmtime-v45.0.0-x86_64-linux.tar.xz /wasmtime.tar.xz
RUN unxz -c /wasmtime.tar.xz | tar -x --strip-components=1 wasmtime-v45.0.0-x86_64-linux/wasmtime && echo "d7b7317b34a717f4b809df14657975e2ce83221a697167219abdad6e44c7a12c  wasmtime" | sha256sum -c -
FROM python@sha256:a02e9c5406c416c504d6c9a1a306ff4080c3173f1008d192f953bd20382a2d5c
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=wasi /wasmtime /usr/local/bin/wasmtime
COPY python_runtime_host.py /provider/
USER 65534:65534
RUN node --version && python3 -I -S -B /provider/python_runtime_host.py </dev/null && wasmtime --version
