#!/bin/zsh

# Uncomment to profile startup time (run `zprof` after shell loads)
# zmodload zsh/zprof

# Zsh Config is based on https://github.com/marlonrichert/zsh-launchpad/

() {
  # Load all of the files in rc.d that start with <number>- and end in `.zsh`.
  local file=
  for file in $ZDOTDIR/rc.d/<->-*.zsh(n); do
    . $file   # `.` is like `source`, but doesn't search your $path.
  done
} "$@"


# opencode
export PATH=/Users/amandeeps/.opencode/bin:$PATH

# Vite+ bin (https://viteplus.dev)
. "$HOME/.vite-plus/env"
# The following lines have been added by Docker Desktop to enable Docker CLI completions.
fpath=(/Users/amandeeps/.docker/completions $fpath)
autoload -Uz compinit
(( ${+_comps[docker]} )) || compinit
# End of Docker CLI completions
