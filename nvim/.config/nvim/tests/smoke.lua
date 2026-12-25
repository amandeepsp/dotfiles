-- Run with: nvim --headless -i NONE "+luafile ~/.config/nvim/tests/smoke.lua"
local temp = vim.fn.tempname()
vim.fn.mkdir(temp, "p")
temp = assert(vim.uv.fs_realpath(temp))
local notifications = {}
local notify = vim.notify
vim.notify = function(message, level, opts)
    if level and level >= vim.log.levels.ERROR then
        notifications[#notifications + 1] = message
    end
    return notify(message, level, opts)
end

local function check(condition, message)
    assert(condition, message)
    print("PASS: " .. message)
end

local function run()
    vim.api.nvim_exec_autocmds("User", { pattern = "VeryLazy" })

    local samples = {
        lua = { "local function hello()", "    return 1", "end" },
        python = { "def hello():", "    return 1" },
        javascript = { "function hello() { return 1; }" },
        typescript = { "function hello(): number { return 1; }" },
        markdown = { "# Hello", "", "Some **text**.", "", "```lua", "return 1", "```" },
        jsonc = { '{ "hello": 1 /* comment */ }' },
        verilog = { "module hello;", "endmodule" },
        tmux = { "set -g mouse on" },
    }
    for ft, lines in pairs(samples) do
        vim.cmd.enew()
        vim.api.nvim_buf_set_lines(0, 0, -1, false, lines)
        vim.bo.filetype = ft
        local buf = vim.api.nvim_get_current_buf()
        check(vim.treesitter.highlighter.active[buf] ~= nil, ft .. " highlighting attaches")
        local parser = vim.treesitter.get_parser(buf)
        parser:parse()
        local lang = vim.treesitter.language.get_lang(ft)
        check(vim.treesitter.query.get(lang, "highlights") ~= nil, ft .. " highlight query compiles")
        vim.cmd("redraw")
        vim.bo.modified = false
    end

    check(vim.fn.maparg("af", "o") ~= "", "function textobject mapping preserved")
    check(vim.fn.maparg("]m", "n") ~= "", "function movement mapping preserved")

    vim.cmd.enew()
    vim.api.nvim_buf_set_lines(0, 0, -1, false, { "-- start", "local function hello()", "    return 1", "end" })
    vim.bo.filetype = "lua"
    vim.api.nvim_win_set_cursor(0, { 1, 0 })
    require("nvim-treesitter-textobjects.move").goto_next_start("@function.outer", "textobjects")
    check(vim.api.nvim_win_get_cursor(0)[1] == 2, "function movement finds the syntax node")
    vim.bo.modified = false

    require("telescope.builtin").find_files({ cwd = vim.fn.stdpath("config") })
    vim.wait(300)
    local prompt_buf = vim.api.nvim_get_current_buf()
    check(require("telescope.actions.state").get_current_picker(prompt_buf) ~= nil, "Telescope file picker opens")
    vim.cmd("stopinsert")
    require("telescope.actions").close(prompt_buf)

    -- Exercise the actual save autocmd while replacing external formatting.
    local conform = require("conform")
    local original_format = conform.format
    local calls = 0
    conform.format = function()
        calls = calls + 1
    end
    vim.cmd.enew()
    vim.api.nvim_buf_set_name(0, temp .. "/format.lua")
    vim.api.nvim_buf_set_lines(0, 0, -1, false, { "local x = 1   " })
    vim.bo.filetype = "lua"
    vim.cmd.FormatEnable()
    vim.cmd.write()
    check(calls == 1, "format-on-save enabled")
    check(vim.api.nvim_buf_get_lines(0, 0, 1, false)[1] == "local x = 1", "trailing whitespace removed")
    vim.cmd.FormatDisable()
    vim.cmd.write()
    check(calls == 1, "FormatDisable suppresses formatting")
    vim.cmd.FormatEnable()
    vim.cmd("FormatDisable!")
    vim.cmd.write()
    check(calls == 1, "FormatDisable! suppresses buffer formatting")
    vim.cmd.FormatEnable()
    conform.format = original_format

    local scratch = vim.api.nvim_create_buf(false, true)
    vim.bo[scratch].modifiable = false
    vim.api.nvim_exec_autocmds("BufWritePre", { buffer = scratch })
    check(true, "save hook ignores nonmodifiable scratch buffers")

    -- Verify real initialized Python LSP clients (ty + ruff).
    vim.fn.writefile({ "[project]", 'name = "nvim-smoke"', 'version = "0.0.0"' }, temp .. "/pyproject.toml")
    vim.fn.writefile({ "def hello(x: int) -> int:", "    return x + 1" }, temp .. "/main.py")
    vim.cmd.edit(temp .. "/main.py")
    check(
        vim.wait(15000, function()
            local ty = vim.lsp.get_clients({ bufnr = 0, name = "ty" })[1]
            local ruff = vim.lsp.get_clients({ bufnr = 0, name = "ruff" })[1]
            return ty and ty.initialized and ruff and ruff.initialized
        end),
        "ty and ruff initialize and attach"
    )
    local ty = vim.lsp.get_clients({ bufnr = 0, name = "ty" })[1]
    local ruff = vim.lsp.get_clients({ bufnr = 0, name = "ruff" })[1]
    check(not ruff.server_capabilities.hoverProvider, "ruff hoverProvider disabled in favor of ty")
    check(
        ty.config.capabilities.textDocument.completion.completionItem.snippetSupport,
        "LSP advertises Blink snippet support"
    )
    check(vim.fn.maparg("gd", "n") ~= "", "LSP navigation mappings attach")

    vim.wait(500)
    check(#notifications == 0, "no error notifications during smoke test")
end

local ok, err = xpcall(run, debug.traceback)
vim.notify = notify
for _, client in ipairs(vim.lsp.get_clients()) do
    client:stop(true)
end
vim.wait(1000, function()
    return #vim.lsp.get_clients() == 0
end)
vim.fn.delete(temp, "rf")
if not ok then
    io.stderr:write(err .. "\n")
    vim.cmd("cquit 1")
else
    print("All Neovim smoke tests passed")
    vim.cmd("qa!")
end
