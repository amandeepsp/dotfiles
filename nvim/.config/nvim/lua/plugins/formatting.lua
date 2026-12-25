return {
    "stevearc/conform.nvim",
    dependencies = { "mason.nvim" },
    event = "VeryLazy",
    config = function()
        require("conform").setup({
            formatters_by_ft = {
                python = { "ruff_fix", "ruff_format" },
                lua = { "stylua" },
                sh = { "shfmt" },
                zsh = { "shfmt" },
                javascript = { "prettier" },
                typescript = { "prettier" },
                yaml = { "yamlfix" },
                go = { "gofmt", "goimports" },
            },
            format_on_save = function(bufnr)
                if vim.g.disable_autoformat or vim.b[bufnr].disable_autoformat then
                    return
                end
                return {
                    timeout_ms = 1000,
                    lsp_format = "fallback",
                }
            end,
        })
    end,
}
