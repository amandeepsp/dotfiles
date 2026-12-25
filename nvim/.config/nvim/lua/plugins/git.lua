local function on_gitsigns_attached(bufnr)
    local gs = require("gitsigns")

    local function map(mode, l, r, opts)
        opts = opts or {}
        opts.buffer = bufnr
        vim.keymap.set(mode, l, r, opts)
    end

    -- Navigation
    map("n", "]c", function()
        if vim.wo.diff then
            vim.cmd.normal({ vim.v.count1 .. "]c", bang = true })
        else
            gs.nav_hunk("next")
        end
    end, { desc = "Next git hunk" })

    map("n", "[c", function()
        if vim.wo.diff then
            vim.cmd.normal({ vim.v.count1 .. "[c", bang = true })
        else
            gs.nav_hunk("prev")
        end
    end, { desc = "Prev git hunk" })

    map("n", "<leader>hs", gs.stage_hunk, { desc = "Stage/unstage hunk" })
    map("n", "<leader>hr", gs.reset_hunk, { desc = "Reset hunk" })
    map("v", "<leader>hs", function()
        gs.stage_hunk({ vim.fn.line("."), vim.fn.line("v") })
    end, { desc = "Stage/unstage selected hunk" })
    map("v", "<leader>hr", function()
        gs.reset_hunk({ vim.fn.line("."), vim.fn.line("v") })
    end, { desc = "Reset selected hunk" })
    map("n", "<leader>hS", gs.stage_buffer, { desc = "Stage buffer" })
    map("n", "<leader>hR", gs.reset_buffer, { desc = "Reset buffer" })
    map("n", "<leader>hp", gs.preview_hunk, { desc = "Preview hunk" })
    map("n", "<leader>hi", gs.preview_hunk_inline, { desc = "Preview hunk inline" })
    map("n", "<leader>hb", function()
        gs.blame_line({ full = true })
    end, { desc = "Blame line" })
    map("n", "<leader>tb", gs.toggle_current_line_blame, { desc = "Toggle line blame" })
    map("n", "<leader>hd", gs.diffthis, { desc = "Diff this" })
    map("n", "<leader>hD", function()
        gs.diffthis("~")
    end, { desc = "Diff this (~)" })
    map("n", "<leader>td", gs.preview_hunk_inline, { desc = "Preview deleted inline" })
end

return {
    {
        "lewis6991/gitsigns.nvim",
        config = function()
            require("gitsigns").setup({
                on_attach = on_gitsigns_attached,
            })
        end,
    },
}
