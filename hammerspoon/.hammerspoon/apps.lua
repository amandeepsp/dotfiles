-- App launcher utilities
local commons = require("commons")
local hyper = commons.hyper

-- Quick app launchers
local appBindings = {
	t = "Ghostty", -- Terminal
	b = "Google Chrome", -- Browser
	s = "Slack",
	e = "Finder", -- Explorer
	v = "Cursor",
}

for key, app in pairs(appBindings) do
	hs.hotkey.bind(hyper, key, function()
		hs.application.launchOrFocus(app)
	end)
end

