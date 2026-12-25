local function augroup(name)
    return vim.api.nvim_create_augroup("autocmd_" .. name, { clear = true })
end

-- Check if we need to reload the file when it changed
vim.api.nvim_create_autocmd({ "FocusGained", "TermClose", "TermLeave" }, {
    group = augroup("checktime"),
    command = "checktime",
})

-- Remove trailing whitespace on save
vim.api.nvim_create_autocmd({ "BufWritePre" }, {
    group = augroup("remove_trailing_whitespace"),
    pattern = "*",
    callback = function(event)
        if not vim.bo[event.buf].modifiable or vim.bo[event.buf].buftype ~= "" then
            return
        end
        vim.api.nvim_buf_call(event.buf, function()
            local view = vim.fn.winsaveview()
            vim.cmd([[silent keepjumps keeppatterns %s/\s\+$//e]])
            vim.fn.winrestview(view)
        end)
    end,
})

-- Highlight on yank
vim.api.nvim_create_autocmd("TextYankPost", {
    group = augroup("highlight_yank"),
    callback = function()
        vim.hl.on_yank()
    end,
})

-- resize splits if window got resized
vim.api.nvim_create_autocmd({ "VimResized" }, {
    group = augroup("resize_splits"),
    callback = function()
        local current_tab = vim.fn.tabpagenr()
        vim.cmd("tabdo wincmd =")
        vim.cmd("tabnext " .. current_tab)
    end,
})

-- close some filetypes with <q>
vim.api.nvim_create_autocmd("FileType", {
    group = augroup("close_with_q"),
    pattern = {
        "PlenaryTestPopup",
        "help",
        "lspinfo",
        "man",
        "notify",
        "qf",
        "query",
        "spectre_panel",
        "startuptime",
        "tsplayground",
        "neotest-output",
        "checkhealth",
        "neotest-summary",
        "neotest-output-panel",
        "oil",
    },
    callback = function(event)
        vim.bo[event.buf].buflisted = false
        vim.keymap.set("n", "q", "<cmd>close<cr>", { buffer = event.buf, silent = true })
    end,
})

-- Auto create dir when saving a file, in case some intermediate directory does not exist
vim.api.nvim_create_autocmd({ "BufWritePre" }, {
    group = augroup("auto_create_dir"),
    callback = function(event)
        if event.match:match("^%w%w+://") then
            return
        end
        local file = vim.uv.fs_realpath(event.match) or event.match
        vim.fn.mkdir(vim.fn.fnamemodify(file, ":p:h"), "p")
    end,
})

-- Auto open quickfix list after quickfix commands
vim.api.nvim_create_autocmd("QuickFixCmdPost", {
    group = augroup("auto_open_quickfix"),
    pattern = { "[^l]*" },
    command = "cwindow",
})

-- Change cwd when opening a directory (makes telescope use correct dir)
vim.api.nvim_create_autocmd("BufEnter", {
    group = augroup("cd_to_dir"),
    pattern = "oil://*",
    callback = function()
        local oil_ok, oil = pcall(require, "oil")
        if oil_ok then
            local dir = oil.get_current_dir()
            if dir then
                -- Not vim.cmd.cd: it expands backticks and "%" in folder names.
                vim.api.nvim_set_current_dir(dir)
            end
        end
    end,
})
