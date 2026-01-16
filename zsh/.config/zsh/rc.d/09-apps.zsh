#!/bin/zsh

load_nvm() {
    export NVM_DIR="${NVM_DIR:=${HOME}/.nvm}"
    if ! type nvm >/dev/null && [ -f "${NVM_DIR}/bin/nvm" ]; then
        export PATH="${NVM_DIR}/bin:${PATH}"
    fi

    if type nvm >/dev/null; then
        export PATH="${NVM_DIR}/bin:${NVM_DIR}/shims:${PATH}"
        [[ -s "$NVM_DIR/nvm.sh" ]] && . "$NVM_DIR/nvm.sh" --no-use
    fi
}

lazyload nvm node npm yarn npx -- load_nvm

load_pyenv() {
    export PYENV_ROOT="${PYENV_ROOT:=${HOME}/.pyenv}"
    if ! type pyenv >/dev/null && [ -f "${PYENV_ROOT}/bin/pyenv" ]; then
        export PATH="${PYENV_ROOT}/bin:${PATH}"
    fi

    if type pyenv >/dev/null; then
        eval "$(pyenv init -)"
    fi
}

lazyload pyenv python python3 pip -- load_pyenv

load_jenv() {
    export JENV_ROOT="${JENV_ROOT:=${HOME}/.jenv}"
    if ! type jenv >/dev/null && [ -f "${JENV_ROOT}/bin/jenv" ]; then
        export PATH="${JENV_ROOT}/bin:${PATH}"
    fi

    if type jenv >/dev/null; then
        eval "$(jenv init -)"
    fi
}

lazyload jenv java mvn -- load_jenv

load_rust() {
    export RUSTUP_HOME="${RUSTUP_HOME:=${HOME}/.rustup}"
    export CARGO_HOME="${CARGO_HOME:=${HOME}/.cargo}"
    [[ -f "$CARGO_HOME/env" ]] && . "$CARGO_HOME/env"
}

lazyload rustup cargo rustc -- load_rust

load_bun() {
    export BUN_INSTALL="${BUN_INSTALL:=${HOME}/.bun}"
    path=("$BUN_INSTALL/bin" $path)
}

lazyload bun bunx -- load_bun

# direnv - per-directory environment variables
if command -v direnv &>/dev/null; then
    eval "$(direnv hook zsh)"
fi

# tmux auto-start - attach to existing session or create new one
# Only runs in interactive shells and when not already in tmux
if [[ -z "$TMUX" && $- == *i* ]] && command -v tmux &>/dev/null; then
    exec tmux new-session -A -s main
fi
