# OAuth relay for local login (see the root docker-compose.yml), kennel runs the same relay inside `nix develop`
FROM rust:1-slim-trixie AS build
RUN cargo install --locked --git https://codeberg.org/anish/ricochet --rev 69006ccc7d9688e3db5978f1548a1907a1d0b89f ricochet

FROM debian:trixie-slim
COPY --from=build /usr/local/cargo/bin/ricochet /usr/local/bin/ricochet
USER nobody
ENTRYPOINT ["ricochet"]
