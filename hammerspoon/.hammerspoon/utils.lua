-- Utility functions
local commons = require("commons")
local hyper = commons.hyper

-- Reload Hammerspoon config
hs.hotkey.bind(hyper, "r", function()
	hs.reload()
end)

-- Lock screen
hs.hotkey.bind(hyper, "escape", function()
	hs.caffeinate.lockScreen()
end)

-- Caffeine toggle (prevent sleep)
local caffeineStatus = false
hs.hotkey.bind(hyper, "p", function()
	caffeineStatus = not caffeineStatus
	hs.caffeinate.set("displayIdle", caffeineStatus)
	if caffeineStatus then
		hs.alert.show("Caffeine: ON (display won't sleep)")
	else
		hs.alert.show("Caffeine: OFF")
	end
end)

-- Show Hammerspoon console
hs.hotkey.bind(hyper, "space", function()
	hs.toggleConsole()
end)
