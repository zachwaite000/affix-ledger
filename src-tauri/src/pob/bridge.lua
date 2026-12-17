--[[
Affix Ledger's bridge into Path of Building (PoE2 edition).

Path of Building (PoB) is the community's build calculator, written in Lua and MIT-licensed.
Its calculation engine does not need its window: PoB ships a "headless" mode for its own tests.
This file is our version of that headless wrapper. Rust loads it into an embedded LuaJIT and
calls the AL_* functions at the bottom; everything they return is JSON text.

Before this runs, Rust sets AL_BASE to the folder PoB was downloaded into (forward slashes).
That folder holds src/ (PoB's program and data) and lua/ (PoB's small pure-Lua libraries).
]]

local BASE = assert(AL_BASE, "AL_BASE not set")
local SRC = BASE .. "/src/"

-- PoB opens its files by relative path ("Data/Gems.lua") and expects to be started inside
-- its src folder. Rather than change the whole app's working folder, we point every relative
-- path at SRC.
local function abs(p)
	if type(p) == "string" and not p:match("^[/\\]") and not p:match("^%a:") then
		return SRC .. p
	end
	return p
end
local io_open, io_lines, l_load = io.open, io.lines, load
io.open = function(p, ...) return io_open(abs(p), ...) end
io.lines = function(p, ...) if p == nil then return io_lines() end return io_lines(abs(p), ...) end
-- Our own loadfile: reads the text and compiles it. Some PoB files start with a "#" line, which
-- stand-alone Lua skips; we blank it out the same way (keeping line numbers right for errors).
-- Only text is accepted, never precompiled bytecode.
loadfile = function(p, mode, env)
	local f, err = io_open(abs(p), "rb")
	if not f then return nil, err end
	local text = f:read("*a")
	f:close()
	if text:sub(1, 3) == "\239\187\191" then text = text:sub(4) end -- UTF-8 byte order mark
	if text:sub(1, 1) == "#" then text = text:gsub("^[^\n]*", "", 1) end
	return l_load(text, "@" .. abs(p), "t", env)
end
dofile = function(p)
	local chunk = assert(loadfile(p))
	return chunk()
end
-- PoB must never wait for keyboard input inside the app.
io.read = function() return nil end

package.path = SRC .. "?.lua;" .. BASE .. "/lua/?.lua;" .. BASE .. "/lua/?/init.lua"
package.cpath = "" -- pure Lua only: no native modules are loaded from disk

-- PoB uses the lua-utf8 library for a few text helpers. LuaJIT's own string functions are a
-- close enough stand-in for the plain ASCII text these calculations handle.
package.preload["lua-utf8"] = function() return setmetatable({}, { __index = string }) end

-- The stand-ins PoB provides for its graphics layer, followed by our own paths.
dofile("_SimpleGraphic.def.lua")
function GetScriptPath() return BASE .. "/src" end
function GetRuntimePath() return BASE .. "/src" end
function GetUserPath() return BASE .. "/user" end
function GetVirtualScreenSize() return 1920, 1080 end

-- From here down follows PoB's HeadlessWrapper.lua.
__callbackTable__ = {}
function runCallback(name, ...)
	if __callbackTable__[name] then
		return __callbackTable__[name](...)
	elseif __mainObject__ and __mainObject__[name] then
		return __mainObject__[name](__mainObject__, ...)
	end
end
local l_require = require
function require(name)
	if name == "lcurl.safe" then return end -- PoB's web features: not needed, not loaded
	return l_require(name)
end

arg = arg or {} -- no command-line arguments when embedded
dofile("Launch.lua")
__mainObject__.continuousIntegrationMode = false
runCallback("OnInit")
runCallback("OnFrame")
if __mainObject__.promptMsg then
	error("Path of Building could not start: " .. tostring(__mainObject__.promptMsg))
end

local json = require("dkjson")

-- ---------------------------------------------------------------------------------------------
-- Helpers

local function recalc()
	build.buildFlag = true
	runCallback("OnFrame")
end

-- The numbers we show. Each entry: output key, label, and whether a lower value is better.
local STATS = {
	{ "DPS", "DPS" },
	{ "Life", "Life" },
	{ "EnergyShield", "Energy shield" },
	{ "Mana", "Mana" },
	{ "Spirit", "Spirit" },
	{ "TotalEHP", "Effective HP" },
	{ "PhysicalMaximumHitTaken", "Max physical hit" },
	{ "FireMaximumHitTaken", "Max fire hit" },
	{ "ColdMaximumHitTaken", "Max cold hit" },
	{ "LightningMaximumHitTaken", "Max lightning hit" },
	{ "ChaosMaximumHitTaken", "Max chaos hit" },
	{ "FireResist", "Fire resistance" },
	{ "ColdResist", "Cold resistance" },
	{ "LightningResist", "Lightning resistance" },
	{ "ChaosResist", "Chaos resistance" },
	{ "Armour", "Armour" },
	{ "Evasion", "Evasion" },
	{ "EffectiveBlockChance", "Block chance" },
	{ "EffectiveMovementSpeedMod", "Movement speed", scale = 100 },
	{ "Str", "Strength" },
	{ "Dex", "Dexterity" },
	{ "Int", "Intelligence" },
}

-- Full DPS adds up every skill you ticked in PoB; if none are ticked, use the main skill.
local function dps(out)
	if out.FullDPS and out.FullDPS > 0 then return out.FullDPS end
	return out.CombinedDPS or out.TotalDPS or 0
end

local function pick(out)
	local t = {}
	for _, s in ipairs(STATS) do
		local v = s[1] == "DPS" and dps(out) or out[s[1]]
		if type(v) == "number" and v == v and v ~= math.huge and v ~= -math.huge then
			t[s[1]] = v * (s.scale or 1)
		end
	end
	return t
end

local function labels()
	local t = {}
	for _, s in ipairs(STATS) do t[#t + 1] = { key = s[1], label = s[2] } end
	return t
end

local function mainSkillName()
	local ok, name = pcall(function()
		return build.calcsTab.mainEnv.player.mainSkill.activeEffect.grantedEffect.name
	end)
	return ok and name or nil
end

local function equippedNames()
	local t = {}
	for slotName, slot in pairs(build.itemsTab.slots) do
		local item = build.itemsTab.items[slot.selItemId]
		if item and not slot.inactive then t[slotName] = item.name end
	end
	return t
end

local function summary(extra)
	local _, calcBase = build.calcsTab:GetMiscCalculator()
	local s = {
		className = build.spec.curClassName,
		ascendancy = build.spec.curAscendClassName ~= "None" and build.spec.curAscendClassName or nil,
		level = build.characterLevel,
		mainSkill = mainSkillName(),
		stats = pick(calcBase or build.calcsTab.mainOutput),
		labels = labels(),
		equipped = equippedNames(),
	}
	for k, v in pairs(extra or {}) do s[k] = v end
	return s
end

local function parseItem(text)
	local item = new("Item"):Item(text)
	if not item.base then return nil end
	return item
end

-- ---------------------------------------------------------------------------------------------
-- Functions Rust calls. Each returns JSON text.

--- Loads a build from PoB's XML, then puts your captured gear over it.
--- gearJson: [{ "slot": "Boots", "text": "Item Class: ..." }, ...] using PoB's slot names.
function AL_load(xml, gearJson)
	if GlobalCache and GlobalCache.cachedData then wipeGlobalCache() end
	if xml and xml ~= "" then
		__mainObject__.main:SetMode("BUILD", false, "Affix Ledger", xml)
	else
		__mainObject__.main:SetMode("BUILD", false, "Affix Ledger")
	end
	runCallback("OnFrame")
	build = __mainObject__.main.modes["BUILD"]
	recalc()
	local replaced, skipped = {}, {}
	for _, g in ipairs(json.decode(gearJson) or {}) do
		local slot = build.itemsTab.slots[g.slot]
		local item = slot and parseItem(g.text)
		if item then
			build.itemsTab:AddItem(item, true)
			slot:SetSelItemId(item.id)
			replaced[#replaced + 1] = g.slot
		else
			skipped[#skipped + 1] = g.slot
		end
	end
	recalc()
	return json.encode(summary({ replaced = replaced, skipped = skipped }))
end

--- What changes if you wear this item, for every slot it could go in.
function AL_compare(text)
	local item = parseItem(text)
	if not item then
		return json.encode({ error = "Path of Building does not recognise this item's base type." })
	end
	local itemsTab = build.itemsTab
	local calcFunc, calcBase = build.calcsTab:GetMiscCalculator()
	local weaponSet = build.calcsTab.mainEnv and build.calcsTab.mainEnv.weaponSet or itemsTab.activeItemSet.weaponSet
	local before = pick(calcBase)
	local results = {}
	for slotName, slot in pairs(itemsTab.slots) do
		-- The same test PoB's own item tooltip uses to decide which slots to compare against.
		if itemsTab:IsItemValidForSlot(item, slotName) and not slot.inactive
			and (not slot.weaponSet or slot.weaponSet == weaponSet)
			and (slot.weaponSet or slot.shown()) then
			local current = itemsTab.items[slot.selItemId]
			local out = calcFunc({ repSlotName = slotName, repItem = item })
			results[#results + 1] = {
				slot = slotName,
				label = slot.label or slotName,
				replacing = current and current.name or nil,
				after = pick(out),
			}
		end
	end
	table.sort(results, function(a, b) return a.slot < b.slot end)
	return json.encode({ before = before, slots = results, labels = labels() })
end
