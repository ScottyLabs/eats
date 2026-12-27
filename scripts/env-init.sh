#!/bin/sh
# Keeps one .env per machine so every worktree shares it (see README.md).
set -eu

shared="${XDG_CONFIG_HOME:-$HOME/.config}/cmueats.env"
mkdir -p "$(dirname "$shared")"

if [ -L .env ]; then
    echo ".env is already a symlink to $(readlink .env)"
    exit 0
fi

if [ -e .env ]; then
    if [ -e "$shared" ]; then
        echo "both .env and $shared exist; merge them by hand, delete .env, then rerun" >&2
        exit 1
    fi
    mv .env "$shared"
    echo "moved your existing .env to $shared"
elif [ ! -e "$shared" ]; then
    cp .env.example "$shared"
    echo "created $shared from .env.example, fill in the values"
fi

ln -s "$shared" .env
