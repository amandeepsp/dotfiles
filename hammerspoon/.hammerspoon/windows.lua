-- Window management utilities
local commons = require("commons")
local hyper = commons.hyper

-- Window positioning
hs.hotkey.bind(hyper, "h", function()
	local win = hs.window.focusedWindow()
	if win then
		win:moveToUnit(hs.layout.left50)
	end
end)

hs.hotkey.bind(hyper, "l", function()
	local win = hs.window.focusedWindow()
	if win then
		win:moveToUnit(hs.layout.right50)
	end
end)

hs.hotkey.bind(hyper, "k", function()
	local win = hs.window.focusedWindow()
	if win then
		win:moveToUnit({ 0, 0, 1, 0.5 }) -- top half
	end
end)

hs.hotkey.bind(hyper, "j", function()
	local win = hs.window.focusedWindow()
	if win then
		win:moveToUnit({ 0, 0.5, 1, 0.5 }) -- bottom half
	end
end)

hs.hotkey.bind(hyper, "f", function()
	local win = hs.window.focusedWindow()
	if win then
		win:maximize()
	end
end)

hs.hotkey.bind(hyper, "c", function()
	local win = hs.window.focusedWindow()
	if win then
		win:centerOnScreen()
	end
end)

-- Quarter positions (corners)
hs.hotkey.bind(hyper, "u", function()
	local win = hs.window.focusedWindow()
	if win then
		win:moveToUnit({ 0, 0, 0.5, 0.5 }) -- top-left
	end
end)

hs.hotkey.bind(hyper, "i", function()
	local win = hs.window.focusedWindow()
	if win then
		win:moveToUnit({ 0.5, 0, 0.5, 0.5 }) -- top-right
	end
end)

hs.hotkey.bind(hyper, "n", function()
	local win = hs.window.focusedWindow()
	if win then
		win:moveToUnit({ 0, 0.5, 0.5, 0.5 }) -- bottom-left
	end
end)

hs.hotkey.bind(hyper, "m", function()
	local win = hs.window.focusedWindow()
	if win then
		win:moveToUnit({ 0.5, 0.5, 0.5, 0.5 }) -- bottom-right
	end
end)

-- Move to next/previous screen
hs.hotkey.bind(hyper, "right", function()
	local win = hs.window.focusedWindow()
	if win then
		win:moveToScreen(win:screen():next())
	end
end)

hs.hotkey.bind(hyper, "left", function()
	local win = hs.window.focusedWindow()
	if win then
		win:moveToScreen(win:screen():previous())
	end
end)

return M
