return {
    -- Zen mode - distraction-free writing
    {
        "folke/zen-mode.nvim",
        cmd = "ZenMode",
        keys = {
            { "<leader>z", "<cmd>ZenMode<cr>", desc = "Zen Mode" },
        },
        opts = {
            window = {
                width = 80,
                options = {
                    number = false,
                    relativenumber = false,
                    signcolumn = "no",
                    cursorline = false,
                },
            },
            plugins = {
                twilight = { enabled = true },
                gitsigns = { enabled = false },
                tmux = { enabled = true },
            },
            on_open = function()
                vim.opt.wrap = true
                vim.opt.linebreak = true
            end,
            on_close = function()
                vim.opt.wrap = false
                vim.opt.linebreak = false
            end,
        },
    },

    -- Twilight - dims inactive portions of code
    {
        "folke/twilight.nvim",
        cmd = { "Twilight", "TwilightEnable", "TwilightDisable" },
        opts = {
            context = 10,
            treesitter = true,
        },
    },

    -- Pencil - better prose/paragraph handling
    {
        "preservim/vim-pencil",
        ft = { "markdown", "text", "tex" },
        init = function()
            vim.g["pencil#wrapModeDefault"] = "soft"
            vim.g["pencil#autoformat"] = 1
        end,
        config = function()
            vim.api.nvim_create_autocmd("FileType", {
                pattern = { "markdown", "text" },
                callback = function()
                    vim.cmd("PencilSoft")
                end,
            })
        end,
    },

    -- Auto-save for writing
    {
        "okuuva/auto-save.nvim",
        event = { "InsertLeave", "TextChanged" },
        opts = {
            condition = function(buf)
                local ft = vim.bo[buf].filetype
                return ft == "markdown" or ft == "text"
            end,
            write_all_buffers = false,
            debounce_delay = 3000,
        },
    },
}
