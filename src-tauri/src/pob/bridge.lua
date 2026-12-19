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
			-- A build saved from this app already holds your captured items: reuse an identical
			-- one rather than adding another copy each time.
			local existing
			for _, other in pairs(build.itemsTab.items) do
				if other.raw == item.raw then existing = other break end
			end
			if existing then
				item = existing
			else
				build.itemsTab:AddItem(item, true)
			end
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

-- ---------------------------------------------------------------------------------------------
-- The passive tree. The app draws the tree itself; these functions give it the layout and let
-- it allocate and refund passives through PoB's own rules (pathing, ascendancy points,
-- attribute choices, weapon-set points), so the result is exactly what PoB would do.

local function round(n) return math.floor(n * 10 + 0.5) / 10 end

--- The whole tree's layout, sent once: classes, passives and the lines between them.
function AL_tree()
	local tree = build.spec.tree
	local nodes, edges, seen = {}, {}, {}
	-- Which passives are joined, for "can I take this?". PoB's own list (linkedId), which,
	-- unlike the drawn lines, includes the links out of each class start.
	local links, linkSeen = {}, {}
	for id, node in pairs(tree.nodes) do
		for _, other in ipairs(node.linkedId or {}) do
			local key = math.min(id, other) .. ":" .. math.max(id, other)
			if not linkSeen[key] and tree.nodes[other] then
				linkSeen[key] = true
				links[#links + 1] = { id, other }
			end
		end
	end
	for id, node in pairs(tree.nodes) do
		if node.x and node.type ~= "OnlyImage" and node.group then
			local n = {
				id = id,
				x = round(node.x),
				y = round(node.y),
				name = node.dn or node.name,
				kind = node.type,
				stats = node.sd,
				asc = node.ascendancyName,
			}
			if node.isAttribute and node.options then
				n.options = {}
				for i, option in ipairs(node.options) do n.options[i] = option.dn or option.name end
			end
			if node.classesStart then n.classStart = node.classesStart end
			nodes[#nodes + 1] = n
			for _, connection in pairs(node.connections or {}) do
				local other = tree.nodes[connection.id]
				-- The same lines PoB itself draws (see PassiveTree:BuildConnector).
				-- A connection can be listed on one passive or on both; draw it once.
				local key = math.min(id, connection.id) .. ":" .. math.max(id, connection.id)
				if other and other.x and other.group and not seen[key]
					and other.type ~= "OnlyImage" and node.ascendancyName == other.ascendancyName
					and not node.classesStart and not other.classesStart then
					seen[key] = true
					local edge = { id, connection.id }
					local orbit = math.abs(connection.orbit or 0)
					local r = orbit ~= 0 and tree.orbitRadii[orbit + 1]
					if r then
						r = r * tree.scaleImage
						local dx, dy = other.x - node.x, other.y - node.y
						local dist = math.sqrt(dx * dx + dy * dy)
						if dist < r * 2 and dist > 0 then
							-- Curved line: the two nodes sit on a circle of radius r around (cx, cy).
							local perp = math.sqrt(r * r - dist * dist / 4) * (connection.orbit > 0 and 1 or -1)
							edge[3] = round(node.x + dx / 2 + perp * (dy / dist))
							edge[4] = round(node.y + dy / 2 - perp * (dx / dist))
							edge[5] = round(r)
						end
					end
					edges[#edges + 1] = edge
				end
			end
		end
	end
	local classes = {}
	for classId, class in pairs(tree.classes) do
		local ascs = {}
		for ascId, asc in pairs(class.classes or {}) do
			if ascId ~= 0 then ascs[#ascs + 1] = { id = ascId, name = asc.name } end
		end
		table.sort(ascs, function(a, b) return a.id < b.id end)
		classes[#classes + 1] = { id = classId, name = class.name, ascendancies = ascs, start = class.startNodeId }
	end
	table.sort(classes, function(a, b) return a.id < b.id end)
	return json.encode({ nodes = nodes, edges = edges, links = links, classes = classes })
end

--- What you have allocated now.
local function specState()
	local spec = build.spec
	local alloc, modes, attrs = {}, {}, {}
	for id, node in pairs(spec.allocNodes) do
		alloc[#alloc + 1] = id
		if (node.allocMode or 0) > 0 then modes[tostring(id)] = node.allocMode end
		if node.isAttribute and spec.hashOverrides[id] then attrs[tostring(id)] = spec.hashOverrides[id].dn end
	end
	table.sort(alloc)
	local used, ascUsed, _, _, ws1, ws2 = spec:CountAllocNodes()
	local extra = build.calcsTab.mainOutput and build.calcsTab.mainOutput.ExtraPoints or 0
	return {
		classId = spec.curClassId,
		ascendClassId = spec.curAscendClassId or 0,
		alloc = alloc,
		weaponSet = modes,
		attributes = attrs,
		points = { used = used - math.max(ws1 or 0, ws2 or 0), max = 99 + (build.maxWeaponSets or 0) + extra,
			ascendancy = ascUsed, ascendancyMax = 8, weaponSet1 = ws1, weaponSet2 = ws2 },
	}
end

function AL_spec()
	return json.encode(specState())
end

--- Changes the tree. action is "alloc", "dealloc", "class", "ascendancy" or "reset".
--- For "alloc": attribute is the option number for attribute passives (1 = first), and
--- weaponSet is 0 for normal points or 1/2 for weapon-set points.
--- Returns the new tree state, the build summary, and the build's XML for saving.
function AL_treeAction(action, id, attribute, weaponSet)
	local spec = build.spec
	local node = id and spec.nodes[id]
	if action == "alloc" and node and not node.alloc and node.path then
		local before = spec.allocMode
		if not node.ascendancyName then spec.allocMode = weaponSet or 0 end
		if node.isAttribute then
			-- PoB re-applies spec.attributeIndex to every attribute passive on the path.
			spec.attributeIndex = attribute or 1
			spec:SwitchAttributeNode(node.id, attribute or 1)
		end
		spec:AllocNode(node)
		spec.allocMode = before
	elseif action == "dealloc" and node and node.alloc then
		if node.isAttribute then spec.hashOverrides[node.id] = nil end
		spec:DeallocNode(node)
	elseif action == "class" and id and spec.tree.classes[id] then
		spec:SelectClass(id)
	elseif action == "ascendancy" and id then
		spec:SelectAscendClass(id)
	elseif action == "reset" then
		spec:ResetNodes()
		spec:BuildAllDependsAndPaths()
	end
	spec:AddUndoState()
	recalc()
	return json.encode({ spec = specState(), summary = summary({ replaced = {}, skipped = {} }), xml = build:SaveDB("Affix Ledger") })
end

--- What allocating (or refunding) a passive would change. Allocating counts the whole path to it;
--- refunding counts every passive that depends on it.
function AL_preview(id)
	local spec = build.spec
	local node = spec.nodes[id]
	if not node then return json.encode({ error = "unknown passive" }) end
	local calcFunc, calcBase = build.calcsTab:GetMiscCalculator()
	local path = (node.alloc and node.depends) or node.path or { node }
	local set = {}
	for _, n in pairs(path) do set[n] = true end
	local out = node.alloc and calcFunc({ removeNodes = set }) or calcFunc({ addNodes = set })
	return json.encode({ before = pick(calcBase), after = pick(out), labels = labels(), count = #path, refund = node.alloc or false })
end
