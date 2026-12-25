FROM node@sha256:f20c179292581ef2924be1cd1ccbde34a37d485fe5fa4abeca0cb703c3b20b53 AS node
FROM python@sha256:6bc28f6cfba85a85d34966da658f646347947ed5b8d39bfc66360dc7c4ea19fd AS python
FROM rust@sha256:e98196986adced5602f6e21c54babdbf2a8700400c7a78868324a3630e0c5d15
RUN rustup target add wasm32-wasip1
ADD --checksum=sha256:70e49664a74374b48b51e6f3fdfbf437f6395d42509050588bd49abe52ba3d00 https://ziglang.org/download/0.16.0/zig-x86_64-linux-0.16.0.tar.xz /zig.tar.xz
RUN mkdir /zig && unxz -c /zig.tar.xz | tar -x -C /zig --strip-components=1 && rm /zig.tar.xz
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=python /usr/local/ /usr/local/
ENV PATH="/zig:/usr/local/rustup/toolchains/1.95.0-x86_64-unknown-linux-musl/bin:${PATH}"
RUN rustc --version && python3 --version && zig version && node --version
COPY --chmod=0444 validate.mjs python_validation_host.py /provider/
USER 65534:65534
WORKDIR /tmp
ENTRYPOINT ["node", "--max-old-space-size=256", "/provider/validate.mjs"]
