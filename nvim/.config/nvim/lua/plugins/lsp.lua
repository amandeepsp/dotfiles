local function on_lsp_attach(event)
    local nmap = function(keys, func, desc)
        if desc then
            desc = "LSP: " .. desc
        end

        vim.keymap.set("n", keys, func, { buffer = event.buf, desc = desc })
    end

    local client = vim.lsp.get_client_by_id(event.data.client_id)
    if not client then
        return
    end

    local telescope_builtin = require("telescope.builtin")
    local capabilities = client.server_capabilities

    if not capabilities then
        return
    end

    if client.name == "ruff" then
        -- Let ty handle hover documentation instead of ruff.
        capabilities.hoverProvider = false
    end

    if capabilities.definitionProvider then
        nmap("gd", telescope_builtin.lsp_definitions, "[G]oto [D]efinition")
    end

    if capabilities.declarationProvider then
        nmap("gD", vim.lsp.buf.declaration, "[G]oto [D]eclaration")
    end

    if capabilities.implementationProvider then
        nmap("gI", telescope_builtin.lsp_implementations, "[G]oto [I]mplementation")
    end

    if capabilities.referencesProvider then
        nmap("gr", telescope_builtin.lsp_references, "[G]oto [R]eferences")
    end

    if capabilities.hoverProvider then
        nmap("K", vim.lsp.buf.hover, "Hover Documentation")
    end

    nmap("<leader>ca", vim.lsp.buf.code_action, "[C]ode [A]ction")

    if capabilities.renameProvider then
        nmap("<leader>rn", vim.lsp.buf.rename, "[R]e[n]ame")
    end

    if capabilities.typeDefinitionProvider then
        nmap("gt", telescope_builtin.lsp_type_definitions, "[T]ype Definition")
    end

    if capabilities.documentSymbolProvider then
        nmap("<leader>ds", telescope_builtin.lsp_document_symbols, "[D]ocument [S]ymbols")
    end

    if capabilities.workspaceSymbolProvider then
        nmap("<leader>ws", telescope_builtin.lsp_dynamic_workspace_symbols, "[W]orkspace [S]ymbols")
    end

    if client:supports_method(vim.lsp.protocol.Methods.textDocument_inlayHint, event.buf) then
        nmap("<leader>th", function()
            vim.lsp.inlay_hint.enable(not vim.lsp.inlay_hint.is_enabled({ bufnr = event.buf }), { bufnr = event.buf })
        end, "[T]oggle Inlay [h]ints")
    end
end

return {
    {
        "neovim/nvim-lspconfig",
        event = { "BufReadPre", "BufNewFile" },
        dependencies = {
            "mason-org/mason.nvim",
            "mason-org/mason-lspconfig.nvim",
            "saghen/blink.cmp",
        },
        config = function()
            require("mason").setup()
            vim.lsp.config("*", {
                capabilities = require("blink.cmp").get_lsp_capabilities(),
            })

            vim.api.nvim_create_autocmd("LspAttach", {
                group = vim.api.nvim_create_augroup("nvim-lsp-attach", { clear = true }),
                callback = on_lsp_attach,
            })

            -- Mason v2 enables installed servers through Neovim's native LSP API.
            require("mason-lspconfig").setup({
                ensure_installed = { "ty", "ruff" },
                automatic_enable = {
                    -- Exclude pyright/basedpyright so they don't conflict with ty.
                    exclude = { "pyright", "basedpyright" },
                },
            })
        end,
    },
}
