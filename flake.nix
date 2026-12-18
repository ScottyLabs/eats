{
  description = "CMU Eats monorepo (web + dining-api)";

  nixConfig = {
    extra-substituters = [ "https://cache.scottylabs.org" ];
    extra-trusted-public-keys = [
      "deploy-01.scottylabs.org-1:TtFRYjsx76lUXkCDvobNkTFZGOeLZFKTzdKX9oyiCcY="
    ];
  };

  inputs = {
    scottylabs.url = "git+https://git.cmu.dev/ScottyLabs/kennel";
    nixpkgs.follows = "scottylabs/nixpkgs";
    flake-parts.follows = "scottylabs/flake-parts";
  };

  outputs =
    inputs:
    inputs.flake-parts.lib.mkFlake { inherit inputs; } {
      imports = [ inputs.scottylabs.flakeModules.default ];
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "aarch64-darwin"
      ];

      perSystem =
        {
          pkgs,
          lib,
          helpers,
          ...
        }:
        let
          # kennel patches every native binary in node_modules, and the clipboardy package (from serve) ships an
          # xsel binary linking X11, which none of the outputs use
          buildPnpmPackage =
            args:
            (helpers.buildPnpmPackage args).overrideAttrs {
              autoPatchelfIgnoreMissingDeps = [ "libX11.so.6" ];
            };

          web = buildPnpmPackage {
            src = ./.;
            cwd = "apps/web";
            pname = "eats-web";
          };

          # apps/dining-api/build.mjs bundles the API into a self-contained dist/ (main.js + migrations)
          apiBundle = buildPnpmPackage {
            src = ./.;
            cwd = "apps/dining-api";
            pname = "eats-api-bundle";
          };

          api = pkgs.writeShellApplication {
            name = "eats-api";
            runtimeInputs = [ pkgs.nodejs_24 ];
            # applies the migrations, then starts the server
            text = "exec node --enable-source-maps ${apiBundle}/main.js";
          };

          # `pnpm check` (format, lint, type-check, tests with coverage) against a throwaway postgres
          ci =
            (buildPnpmPackage {
              src = ./.;
              pname = "eats-ci";
              script = "check";
              output = "coverage";
            }).overrideAttrs
              (old: {
                nativeBuildInputs = old.nativeBuildInputs ++ [ pkgs.postgresql_19 ];
                preBuild = old.preBuild + ''
                  initdb --no-instructions --auth=trust -D "$TMPDIR/postgres-data" >/dev/null
                  mkdir -p "$TMPDIR/postgres"
                  pg_ctl -D "$TMPDIR/postgres-data" -l "$TMPDIR/postgres.log" -o "-k $TMPDIR/postgres -c listen_addresses=" -w start >/dev/null
                  export DATABASE_URL="postgresql:///postgres?host=$TMPDIR/postgres"
                  export PGUSER="$(id -un)"
                '';
              });
        in
        {
          scottylabs = {
            project.name = "eats";
            postgres.enable = true;

            # the dev Keycloak client redirects to this relay (docker-compose.yml runs the same one)
            ricochet = {
              enable = true;
              appUrl = "http://localhost:5010";
            };
          };

          # local development doesn't need nix, so CI only enforces formatters everyone can run:
          # oxfmt runs in `pnpm check`, and of kennel's formatters only nixfmt stays
          # (its markdown, yaml, toml and comment formatters match nothing)
          treefmt.settings.formatter =
            lib.genAttrs
              [
                "mdformat"
                "yamlfmt"
                "taplo"
                "comment-wrap"
              ]
              (_: {
                excludes = [ "*" ];
              });

          # allow curly quotes, em dashes and the like
          pre-commit.settings.hooks.block-ai-slop.enable = lib.mkForce false;

          sites.web = {
            package = web;
            spa = true;
            customDomain = "cmueats.com";
          };

          services.api = {
            package = api;
            customDomain = "api.cmueats.com";
            checks.ci = ci;
          };
        };
    };
}
