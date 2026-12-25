# Neovim

This configuration targets **Neovim 0.12+** and is linked from this dotfiles
repository with GNU Stow.

## Dependencies

On macOS:

```sh
brew install neovim tree-sitter-cli ripgrep fd
```

Tree-sitter also needs a C compiler, `curl`, and `tar`. Install language servers
and optional formatters/linters through `:Mason`. Linters that are not installed
are skipped; for JavaScript/TypeScript linting, install `eslint_d`. Shell
formatting uses `shfmt`.

## Updates

```sh
git -C ~/dotfiles pull --ff-only
```

Then run `:Lazy update` and `:TSUpdate` in Neovim. Restart Neovim after updating
plugins. `lazy-lock.json` records reproducible plugin versions; use
`:Lazy restore` to restore them.

Tree-sitter uses the rewritten `main` branches and Neovim's native highlighting.
Parsers are installed into `~/.local/share/nvim/site` on first use. The tmux
parser is registered separately, because it is no longer bundled upstream.
Neovim maps Verilog to `systemverilog` and JSONC to `json`.

LSP uses Neovim's native configuration API and Mason v2 auto-enables installed
servers. Python uses `ty` (type checking, completion, hover) alongside `ruff`
(linting and formatting), with `pyright`/`basedpyright` excluded to avoid
conflicts.

`:FormatDisable` disables format-on-save globally; `:FormatDisable!` disables
it for the current buffer. `:FormatEnable` re-enables it. Explicit `:Format`
still works when autoformat is disabled.

## Smoke test

After plugins, the parsers used by the test, and `ty`/`ruff` are installed:

```sh
nvim --headless -i NONE "+luafile ~/.config/nvim/tests/smoke.lua"
```

This checks highlighting and queries across common filetypes, textobject
movement, Telescope, formatting toggles, save hooks, and real `ty`/`ruff`
attachment. It only writes temporary test files.
