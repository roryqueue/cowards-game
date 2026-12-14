FROM node@sha256:987aaf3d2df4ec9686fff519d7a4f88b30843b1eed8576c14a045db49fcced96 AS node
FROM alpine@sha256:14358309a308569c32bdc37e2e0e9694be33a9d99e68afb0f5ff33cc1f695dce AS wasi
ADD --checksum=sha256:9d92e6dc04630f617e0e5d532327a5a917ac4898587e07f4fb7a5fc7fffef760 https://github.com/bytecodealliance/wasmtime/releases/download/v45.0.0/wasmtime-v45.0.0-x86_64-linux.tar.xz /wasmtime.tar.xz
RUN unxz -c /wasmtime.tar.xz | tar -x --strip-components=1 wasmtime-v45.0.0-x86_64-linux/wasmtime && echo "d7b7317b34a717f4b809df14657975e2ce83221a697167219abdad6e44c7a12c  wasmtime" | sha256sum -c -
FROM python@sha256:1284ed9f6807edb3fb05db99bce501971395b964ea445bc6d19d4eb5712ffeb6
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=wasi /wasmtime /usr/local/bin/wasmtime
COPY python_runtime_host.py /provider/
USER 65534:65534
RUN node --version && python3 -I -S -B /provider/python_runtime_host.py </dev/null && wasmtime --version
