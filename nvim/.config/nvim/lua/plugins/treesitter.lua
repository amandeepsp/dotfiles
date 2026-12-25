return {
    {
        "nvim-treesitter/nvim-treesitter",
        branch = "main",
        lazy = false,
        build = ":TSUpdate",
        config = function()
            local treesitter = require("nvim-treesitter")
            treesitter.setup()
            -- tmux is no longer bundled; install its parser and queries upstream.
            vim.api.nvim_create_autocmd("User", {
                pattern = "TSUpdate",
                group = vim.api.nvim_create_augroup("treesitter_custom_parsers", { clear = true }),
                callback = function()
                    require("nvim-treesitter.parsers").tmux = {
                        install_info = {
                            url = "https://github.com/Freed-Wu/tree-sitter-tmux",
                            revision = "d974a14c2ca7b6303588c813e120864db0f7ab02",
                            generate = true,
                            generate_from_json = false,
                            queries = "queries",
                        },
                    }
                end,
            })

            local function attach(buf, lang)
                if not vim.api.nvim_buf_is_valid(buf) or vim.bo[buf].buftype ~= "" then
                    return
                end
                if vim.treesitter.language.get_lang(vim.bo[buf].filetype) ~= lang then
                    return
                end
                if pcall(vim.treesitter.start, buf, lang) then
                    vim.bo[buf].indentexpr = "v:lua.require'nvim-treesitter'.indentexpr()"
                end
            end

            vim.api.nvim_create_autocmd("FileType", {
                group = vim.api.nvim_create_augroup("treesitter_attach", { clear = true }),
                callback = function(event)
                    local lang = vim.treesitter.language.get_lang(vim.bo[event.buf].filetype)
                    if not lang or vim.bo[event.buf].buftype ~= "" then
                        return
                    end
                    if vim.tbl_contains(treesitter.get_installed(), lang) then
                        attach(event.buf, lang)
                    elseif vim.tbl_contains(treesitter.get_available(), lang) then
                        treesitter.install({ lang }):await(function(err, installed)
                            if not err and installed then
                                vim.schedule(function()
                                    attach(event.buf, lang)
                                end)
                            end
                        end)
                    end
                end,
            })
        end,
    },
    {
        "nvim-treesitter/nvim-treesitter-textobjects",
        branch = "main",
        lazy = false,
        init = function()
            -- Keep ftplugins from overriding the syntax-aware movement mappings.
            vim.g.no_plugin_maps = true
        end,
        opts = {
            select = { lookahead = true },
            move = { set_jumps = true },
        },
        config = function(_, opts)
            require("nvim-treesitter-textobjects").setup(opts)

            local selections = {
                aa = "@parameter.outer",
                ia = "@parameter.inner",
                af = "@function.outer",
                ["if"] = "@function.inner",
                ac = "@class.outer",
                ic = "@class.inner",
            }
            for keys, capture in pairs(selections) do
                vim.keymap.set({ "x", "o" }, keys, function()
                    require("nvim-treesitter-textobjects.select").select_textobject(capture, "textobjects")
                end, { desc = "Select " .. capture })
            end

            local movements = {
                goto_next_start = { ["]m"] = "@function.outer", ["]]"] = "@class.outer" },
                goto_next_end = { ["]M"] = "@function.outer", ["]["] = "@class.outer" },
                goto_previous_start = { ["[m"] = "@function.outer", ["[["] = "@class.outer" },
                goto_previous_end = { ["[M"] = "@function.outer", ["[]"] = "@class.outer" },
            }
            for method, mappings in pairs(movements) do
                for keys, capture in pairs(mappings) do
                    vim.keymap.set({ "n", "x", "o" }, keys, function()
                        require("nvim-treesitter-textobjects.move")[method](capture, "textobjects")
                    end, { desc = method .. " " .. capture })
                end
            end
        end,
    },
    {
        "nvim-treesitter/nvim-treesitter-context",
        opts = {},
    },
}
