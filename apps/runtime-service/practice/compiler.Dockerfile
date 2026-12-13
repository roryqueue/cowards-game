FROM node@sha256:2bdb65ed1dab192432bc31c95f94155ca5ad7fc1392fb7eb7526ab682fa5bf14 AS node
FROM python@sha256:c99b6eb43b3ac4d750db3d6e8b22268d5ea9a99deead7218ce3deda7f2ca029c AS python
FROM rust@sha256:e98196986adced5602f6e21c54babdbf2a8700400c7a78868324a3630e0c5d15
RUN rustup target add wasm32-wasip1
ADD --checksum=sha256:70e49664a74374b48b51e6f3fdfbf437f6395d42509050588bd49abe52ba3d00 https://ziglang.org/download/0.16.0/zig-x86_64-linux-0.16.0.tar.xz /zig.tar.xz
RUN mkdir /zig && unxz -c /zig.tar.xz | tar -x -C /zig --strip-components=1 && rm /zig.tar.xz
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=python /usr/local/ /usr/local/
ENV PATH="/zig:/usr/local/rustup/toolchains/1.95.0-x86_64-unknown-linux-musl/bin:${PATH}"
RUN rustc --version && python3 --version && zig version && node --version
COPY validate.mjs python_validation_host.py /provider/
USER 65534:65534
WORKDIR /tmp
ENTRYPOINT ["node", "--max-old-space-size=256", "/provider/validate.mjs"]
