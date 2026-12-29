--[[
	Vixel – Roblox Studio Plugin
	====================================
	Instalace:
	  1. V Roblox Studiu: Plugins -> Plugins Folder (otevře složku na disku)
	  2. Ulož tento soubor jako "VixelPlugin.lua" (nebo .server.lua) do této složky
	  3. Restartuj Roblox Studio
	  4. V toolbaru klikni na "Vixel", vlož Párovací klíč z dashboardu a klikni na "Připojit"

	Co plugin dělá:
	  - každé 2 sekundy se ptá endpointu /api/plugin/poll na nové příkazy
	  - JSON akce vykonává v otevřeném place (Parts, Wedges, materiály, barvy, světla, assety, skripty)
	  - každý příkaz je jeden krok v ChangeHistoryService -> Ctrl+Z vrátí celou stavbu
	  - poslouchá LogService.MessageOut a chyby posílá na /api/plugin/error
--]]

if not plugin then
	return
end

local ChangeHistoryService = game:GetService("ChangeHistoryService")
local HttpService = game:GetService("HttpService")
local InsertService = game:GetService("InsertService")
local LogService = game:GetService("LogService")

-- Adresa tvé nasazené aplikace Vixel (bez lomítka na konci).
-- V pluginu ji můžeš kdykoliv přepsat v políčku "Adresa API".
local DEFAULT_API_BASE = "https://vixelstudio.vercel.app"
local POLL_INTERVAL = 2

local COLORS = {
	bg = Color3.fromRGB(9, 9, 11),
	panel = Color3.fromRGB(20, 20, 27),
	panelLight = Color3.fromRGB(30, 30, 40),
	border = Color3.fromRGB(46, 46, 60),
	text = Color3.fromRGB(244, 244, 245),
	textDim = Color3.fromRGB(160, 160, 175),
	primary = Color3.fromRGB(124, 58, 237),
	primaryLight = Color3.fromRGB(59, 130, 246),
	green = Color3.fromRGB(52, 211, 153),
	red = Color3.fromRGB(239, 68, 68),
	amber = Color3.fromRGB(251, 191, 36),
}

type Action = { [string]: any }
type Command = { id: number, prompt: string?, actions: { Action } }

local state = {
	connected = false,
	online = false,
	polling = false,
	token = "",
	apiBase = DEFAULT_API_BASE,
}

--=====================================================================
-- POMOCNÉ FUNKCE
--=====================================================================

local function create(className: string, props: { [string]: any }, parent: Instance?): any
	local instance = Instance.new(className)
	for key, value in pairs(props) do
		if key ~= "Parent" then
			(instance :: any)[key] = value
		end
	end
	if parent then
		instance.Parent = parent
	end
	return instance
end

local function clampNum(value: number, min: number, max: number): number
	if value < min then
		return min
	elseif value > max then
		return max
	end
	return value
end

local function toVec3(value: any, default: Vector3): Vector3
	if type(value) == "table" and #value >= 3 then
		return Vector3.new(
			tonumber(value[1]) or default.X,
			tonumber(value[2]) or default.Y,
			tonumber(value[3]) or default.Z
		)
	end
	return default
end

local function toColor(value: any, default: Color3): Color3
	if type(value) == "table" and #value >= 3 then
		return Color3.fromRGB(
			clampNum(math.floor(tonumber(value[1]) or 0), 0, 255),
			clampNum(math.floor(tonumber(value[2]) or 0), 0, 255),
			clampNum(math.floor(tonumber(value[3]) or 0), 0, 255)
		)
	end
	return default
end

local function toMaterial(name: any, default: Enum.Material): Enum.Material
	if type(name) == "string" and name ~= "" then
		local ok, material = pcall(function()
			return Enum.Material[name]
		end)
		if ok and material then
			return material
		end
	end
	return default
end

--=====================================================================
-- UI PLUGINU (dockovatelné okno)
--=====================================================================

local toolbar = plugin:CreateToolbar("Vixel")
local toggleButton = toolbar:CreateButton("Vixel", "Otevřít Vixel", "rbxassetid://6034509993")
toggleButton.ClickableWhenViewportHidden = true

local widgetInfo = DockWidgetPluginGuiInfo.new(Enum.InitialDockState.Right, false, false, 340, 640, 300, 480)
local widget = plugin:CreateDockWidgetPluginGui("VixelWidget", widgetInfo)
widget.Title = "Vixel"
widget.Name = "Vixel"

local root = create("Frame", {
	Name = "Root",
	Size = UDim2.fromScale(1, 1),
	BackgroundColor3 = COLORS.bg,
	BorderSizePixel = 0,
}, widget)

-- horní barevný proužek
local accent = create("Frame", {
	Name = "Accent",
	Size = UDim2.new(1, 0, 0, 3),
	BackgroundColor3 = Color3.fromRGB(124, 58, 237),
	BorderSizePixel = 0,
}, root)
create("UIGradient", {
	Color = ColorSequence.new({
		ColorSequenceKeypoint.new(0, COLORS.primary),
		ColorSequenceKeypoint.new(1, COLORS.primaryLight),
	}),
}, accent)

create("TextLabel", {
	Name = "Title",
	Position = UDim2.new(0, 16, 0, 14),
	Size = UDim2.new(1, -32, 0, 28),
	BackgroundTransparency = 1,
	Text = "Vixel",
	Font = Enum.Font.GothamBold,
	TextSize = 20,
	TextColor3 = COLORS.text,
	TextXAlignment = Enum.TextXAlignment.Left,
}, root)

create("TextLabel", {
	Name = "Subtitle",
	Position = UDim2.new(0, 16, 0, 40),
	Size = UDim2.new(1, -32, 0, 16),
	BackgroundTransparency = 1,
	Text = "AI stavitel pro Roblox Studio",
	Font = Enum.Font.Gotham,
	TextSize = 12,
	TextColor3 = COLORS.textDim,
	TextXAlignment = Enum.TextXAlignment.Left,
}, root)

local statusDot = create("Frame", {
	Name = "StatusDot",
	Position = UDim2.new(0, 16, 0, 68),
	Size = UDim2.fromOffset(10, 10),
	BackgroundColor3 = COLORS.red,
	BorderSizePixel = 0,
}, root)
create("UICorner", { CornerRadius = UDim.new(1, 0) }, statusDot)

local statusLabel = create("TextLabel", {
	Name = "Status",
	Position = UDim2.new(0, 34, 0, 62),
	Size = UDim2.new(1, -50, 0, 22),
	BackgroundTransparency = 1,
	Text = "Odpojeno",
	Font = Enum.Font.GothamMedium,
	TextSize = 12,
	TextColor3 = COLORS.textDim,
	TextXAlignment = Enum.TextXAlignment.Left,
	TextTruncate = Enum.TextTruncate.AtEnd,
}, root)

-- Adresa API
create("TextLabel", {
	Name = "ApiLabel",
	Position = UDim2.new(0, 16, 0, 92),
	Size = UDim2.new(1, -32, 0, 14),
	BackgroundTransparency = 1,
	Text = "ADRESA API",
	Font = Enum.Font.GothamBold,
	TextSize = 10,
	TextColor3 = COLORS.textDim,
	TextXAlignment = Enum.TextXAlignment.Left,
}, root)

local apiBox = create("TextBox", {
	Name = "ApiBox",
	Position = UDim2.new(0, 16, 0, 108),
	Size = UDim2.new(1, -32, 0, 32),
	BackgroundColor3 = COLORS.panel,
	BorderSizePixel = 0,
	Text = DEFAULT_API_BASE,
	PlaceholderText = "https://tvoje-aplikace.vercel.app",
	Font = Enum.Font.Gotham,
	TextSize = 12,
	TextColor3 = COLORS.textDim,
	TextXAlignment = Enum.TextXAlignment.Left,
	ClearTextOnFocus = false,
}, root)
create("UICorner", { CornerRadius = UDim.new(0, 8) }, apiBox)
create("UIPadding", { PaddingLeft = UDim.new(0, 10), PaddingRight = UDim.new(0, 10) }, apiBox)

-- Párovací klíč
create("TextLabel", {
	Name = "KeyLabel",
	Position = UDim2.new(0, 16, 0, 150),
	Size = UDim2.new(1, -32, 0, 14),
	BackgroundTransparency = 1,
	Text = "PÁROVACÍ KLÍČ Z DASHBOARDU",
	Font = Enum.Font.GothamBold,
	TextSize = 10,
	TextColor3 = COLORS.textDim,
	TextXAlignment = Enum.TextXAlignment.Left,
}, root)

local keyBox = create("TextBox", {
	Name = "KeyBox",
	Position = UDim2.new(0, 16, 0, 166),
	Size = UDim2.new(1, -112, 0, 36),
	BackgroundColor3 = COLORS.panel,
	BorderSizePixel = 0,
	Text = "",
	PlaceholderText = "bf_…",
	Font = Enum.Font.Code,
	TextSize = 12,
	TextColor3 = COLORS.text,
	TextXAlignment = Enum.TextXAlignment.Left,
	ClearTextOnFocus = false,
}, root)
create("UICorner", { CornerRadius = UDim.new(0, 8) }, keyBox)
create("UIPadding", { PaddingLeft = UDim.new(0, 10), PaddingRight = UDim.new(0, 10) }, keyBox)

local connectButton = create("TextButton", {
	Name = "ConnectButton",
	Position = UDim2.new(1, -88, 0, 166),
	Size = UDim2.new(0, 72, 0, 36),
	BackgroundColor3 = COLORS.primary,
	BorderSizePixel = 0,
	AutoButtonColor = true,
	Text = "Připojit",
	Font = Enum.Font.GothamBold,
	TextSize = 13,
	TextColor3 = COLORS.text,
}, root)
create("UICorner", { CornerRadius = UDim.new(0, 8) }, connectButton)
create("UIGradient", {
	Color = ColorSequence.new({
		ColorSequenceKeypoint.new(0, COLORS.primary),
		ColorSequenceKeypoint.new(1, COLORS.primaryLight),
	}),
	Rotation = 15,
}, connectButton)

-- Log
local logFrame = create("ScrollingFrame", {
	Name = "Log",
	Position = UDim2.new(0, 16, 0, 218),
	Size = UDim2.new(1, -32, 1, -262),
	BackgroundColor3 = COLORS.panel,
	BorderSizePixel = 0,
	CanvasSize = UDim2.new(0, 0, 0, 0),
	AutomaticCanvasSize = Enum.AutomaticSize.Y,
	ScrollBarThickness = 4,
	ScrollBarImageColor3 = COLORS.border,
	ClipsDescendants = true,
}, root)
create("UICorner", { CornerRadius = UDim.new(0, 10) }, logFrame)
create("UIPadding", {
	PaddingTop = UDim.new(0, 8),
	PaddingBottom = UDim.new(0, 8),
	PaddingLeft = UDim.new(0, 10),
	PaddingRight = UDim.new(0, 10),
}, logFrame)
create("UIListLayout", {
	Padding = UDim.new(0, 6),
	SortOrder = Enum.SortOrder.LayoutOrder,
	HorizontalAlignment = Enum.HorizontalAlignment.Left,
}, logFrame)

create("TextLabel", {
	Name = "Footer",
	Position = UDim2.new(0, 16, 1, -34),
	Size = UDim2.new(1, -32, 0, 20),
	BackgroundTransparency = 1,
	Text = "Každý příkaz = 1 krok v historii (Ctrl+Z)",
	Font = Enum.Font.Gotham,
	TextSize = 11,
	TextColor3 = COLORS.textDim,
	TextXAlignment = Enum.TextXAlignment.Left,
}, root)

--=====================================================================
-- LOGOVÁNÍ
--=====================================================================

local logEntries: { TextLabel } = {}
local logCounter = 0

local function addLog(message: string, kind: string?)
	logCounter += 1
	local color = COLORS.textDim
	if kind == "success" then
		color = COLORS.green
	elseif kind == "error" then
		color = COLORS.red
	elseif kind == "info" then
		color = COLORS.text
	end

	local label = create("TextLabel", {
		Name = "Entry",
		LayoutOrder = -logCounter,
		Size = UDim2.new(1, -6, 0, 0),
		AutomaticSize = Enum.AutomaticSize.Y,
		BackgroundTransparency = 1,
		Text = message,
		Font = Enum.Font.Gotham,
		TextSize = 12,
		TextColor3 = color,
		TextWrapped = true,
		TextXAlignment = Enum.TextXAlignment.Left,
		TextYAlignment = Enum.TextYAlignment.Top,
	}, logFrame)

	table.insert(logEntries, label)
	while #logEntries > 80 do
		local oldest = table.remove(logEntries, 1)
		if oldest then
			oldest:Destroy()
		end
	end

	print("[Vixel] " .. message)
end

--=====================================================================
-- KOMUNIKACE S WEBEM
--=====================================================================

local function apiRequest(path: string, payload: { [string]: any }): (boolean, number, any)
	local ok, response = pcall(function()
		return HttpService:RequestAsync({
			Url = state.apiBase .. path,
			Method = "POST",
			Headers = { ["Content-Type"] = "application/json" },
			Body = HttpService:JSONEncode(payload),
		})
	end)

	if not ok or not response then
		return false, 0, nil
	end

	local decoded: any = nil
	if response.Success and response.Body and response.Body ~= "" then
		pcall(function()
			decoded = HttpService:JSONDecode(response.Body)
		end)
	end

	return response.Success == true, response.StatusCode, decoded
end

local function reportError(message: string, context: string?, commandId: number?)
	if not state.connected or state.token == "" then
		return
	end
	task.spawn(function()
		apiRequest("/api/plugin/error", {
			token = state.token,
			message = string.sub(tostring(message), 1, 1900),
			context = context and string.sub(tostring(context), 1, 900) or nil,
			commandId = commandId,
		})
	end)
end

local function reportAck(commandId: number, status: string)
	if not state.connected or state.token == "" then
		return
	end
	task.spawn(function()
		apiRequest("/api/plugin/ack", {
			token = state.token,
			commandId = commandId,
			status = status,
		})
	end)
end

--=====================================================================
-- VYKONÁVÁNÍ AKCÍ
--=====================================================================

local function splitPath(path: string): { string }
	local segments = {}
	for segment in string.gmatch(path, "[^%.]+") do
		table.insert(segments, segment)
	end
	return segments
end

local function findService(name: string): Instance?
	local ok, service = pcall(function()
		return game:GetService(name)
	end)
	if ok then
		return service
	end
	return nil
end

-- Najde instanci podle cesty (např. "Workspace.Village.House_01").
-- createMissing = true: chybějící složky/model cestou automaticky vytvoří.
local function resolvePath(path: any, createMissing: boolean): Instance?
	if type(path) ~= "string" or path == "" then
		return nil
	end

	local segments = splitPath(path)
	local current: Instance = game

	for index, segment in ipairs(segments) do
		local child = current:FindFirstChild(segment)
		if not child then
			if index == 1 then
				child = findService(segment)
			elseif createMissing then
				local container = Instance.new("Model")
				container.Name = segment
				container.Parent = current
				child = container
			end
		end
		if not child then
			return nil
		end
		current = child
	end

	return current
end

--=====================================================================
-- SKENOVÁNÍ SCÉNY (Context Awareness)
--=====================================================================

local function round1(value: number): number
	return math.floor(value * 10 + 0.5) / 10
end

-- Vrátí ohraničující box objektu (střed + velikost ve world space).
local function boxOf(instance: Instance): (Vector3?, Vector3?)
	if instance:IsA("Model") then
		local ok, cf, size = pcall(function()
			return instance:GetBoundingBox()
		end)
		if ok and cf and size then
			return cf.Position, size
		end
		return nil, nil
	end

	local parts = {}
	if instance:IsA("BasePart") then
		table.insert(parts, instance)
	else
		for _, descendant in ipairs(instance:GetDescendants()) do
			if descendant:IsA("BasePart") then
				table.insert(parts, descendant)
			end
		end
	end
	if #parts == 0 then
		return nil, nil
	end

	local minV = Vector3.new(math.huge, math.huge, math.huge)
	local maxV = Vector3.new(-math.huge, -math.huge, -math.huge)
	for _, part in ipairs(parts) do
		local cf = part.CFrame
		local size = part.Size
		for _, sx in ipairs({ -0.5, 0.5 }) do
			for _, sy in ipairs({ -0.5, 0.5 }) do
				for _, sz in ipairs({ -0.5, 0.5 }) do
					local corner = cf:PointToWorldSpace(
						Vector3.new(sx * size.X, sy * size.Y, sz * size.Z)
					)
					minV = Vector3.new(math.min(minV.X, corner.X), math.min(minV.Y, corner.Y), math.min(minV.Z, corner.Z))
					maxV = Vector3.new(math.max(maxV.X, corner.X), math.max(maxV.Y, corner.Y), math.max(maxV.Z, corner.Z))
				end
			end
		end
	end

	return (minV + maxV) * 0.5, maxV - minV
end

-- Seznam hlavních objektů ve Workspace: název, střed, rozměry, počet instancí.
local function scanScene(): { { [string]: any } }
	local items = {}
	for _, child in ipairs(workspace:GetChildren()) do
		if child:IsA("Model") or child:IsA("Folder") or child:IsA("BasePart") then
			local ok, position, size = pcall(boxOf, child)
			if ok and position and size then
				local count = 0
				if child:IsA("BasePart") then
					count = 1
				else
					count = #child:GetDescendants()
				end
				table.insert(items, {
					name = child.Name,
					className = child.ClassName,
					position = { round1(position.X), round1(position.Y), round1(position.Z) },
					size = { round1(size.X), round1(size.Y), round1(size.Z) },
					parts = count,
				})
			end
		end
	end

	table.sort(items, function(a, b)
		return a.size[1] * a.size[3] > b.size[1] * b.size[3]
	end)
	while #items > 60 do
		table.remove(items)
	end
	return items
end

local function applyPartProps(part: BasePart, props: { [string]: any }, useDefaults: boolean)
	if props.size ~= nil then
		part.Size = toVec3(props.size, part.Size)
	end

	if props.shape ~= nil and part:IsA("Part") then
		pcall(function()
			(part :: Part).Shape = Enum.PartType[tostring(props.shape)]
		end)
	end

	if props.material ~= nil then
		part.Material = toMaterial(props.material, part.Material)
	end

	if props.color ~= nil then
		part.Color = toColor(props.color, part.Color)
	end

	if props.transparency ~= nil then
		part.Transparency = clampNum(tonumber(props.transparency) or 0, 0, 1)
	end

	if props.reflectance ~= nil then
		part.Reflectance = clampNum(tonumber(props.reflectance) or 0, 0, 1)
	end

	if useDefaults then
		part.Anchored = props.anchored ~= false
		part.CanCollide = props.canCollide ~= false
		part.CastShadow = props.castShadow ~= false
	else
		if props.anchored ~= nil then
			part.Anchored = props.anchored == true
		end
		if props.canCollide ~= nil then
			part.CanCollide = props.canCollide == true
		end
		if props.castShadow ~= nil then
			part.CastShadow = props.castShadow == true
		end
	end

	if useDefaults or props.position ~= nil or props.rotation ~= nil then
		local currentRx, currentRy, currentRz = part.CFrame:ToOrientation()
		local position = toVec3(props.position, part.Position)
		local rotation = toVec3(
			props.rotation,
			Vector3.new(math.deg(currentRx), math.deg(currentRy), math.deg(currentRz))
		)
		part.CFrame = CFrame.new(position)
			* CFrame.Angles(math.rad(rotation.X), math.rad(rotation.Y), math.rad(rotation.Z))
	end
end

local handlers: { [string]: (Action) -> any } = {}

handlers.create_folder = function(action: Action)
	local parent = resolvePath(action.parent or "Workspace", true)
	if not parent then
		error("create_folder: nelze najít rodiče " .. tostring(action.parent))
	end
	local folder = Instance.new("Folder")
	folder.Name = tostring(action.name or "Folder")
	folder.Parent = parent
	return folder
end

handlers.create_model = function(action: Action)
	local parent = resolvePath(action.parent or "Workspace", true)
	if not parent then
		error("create_model: nelze najít rodiče " .. tostring(action.parent))
	end
	local model = Instance.new("Model")
	model.Name = tostring(action.name or "Model")
	model.Parent = parent
	if action.position ~= nil then
		model:PivotTo(CFrame.new(toVec3(action.position, Vector3.zero)))
	end
	return model
end

handlers.create_part = function(action: Action)
	if not action.parent then
		error("create_part '" .. tostring(action.name) .. "': chybí parent")
	end
	local parent = resolvePath(action.parent, true)
	if not parent then
		error("create_part '" .. tostring(action.name) .. "': nelze najít rodiče " .. tostring(action.parent))
	end

	local className = tostring(action.className or "Part")
	if className ~= "Part" and className ~= "WedgePart" and className ~= "CornerWedgePart" then
		className = "Part"
	end

	local part = Instance.new(className)
	part.Name = tostring(action.name or className)
	applyPartProps(part, action, true)
	part.Parent = parent
	return part
end

handlers.create_light = function(action: Action)
	local parent = resolvePath(action.parent, false)
	if not parent or not parent:IsA("BasePart") then
		error("create_light: parent musí být existující část (" .. tostring(action.parent) .. ")")
	end

	local lightType = tostring(action.lightType or "PointLight")
	if lightType ~= "PointLight" and lightType ~= "SpotLight" and lightType ~= "SurfaceLight" then
		lightType = "PointLight"
	end

	local light = Instance.new(lightType :: any) :: Light
	light.Name = tostring(action.name or "VixelLight")
	if action.color ~= nil then
		light.Color = toColor(action.color, light.Color)
	end
	light.Brightness = tonumber(action.brightness) or 2
	light.Range = tonumber(action.range) or 16
	light.Shadows = action.shadows ~= false
	if lightType == "SpotLight" and action.angle ~= nil then
		(light :: any).Angle = tonumber(action.angle) or 90
	end
	light.Parent = parent
	return light
end

handlers.set_properties = function(action: Action)
	local target = resolvePath(action.target or action.path, false)
	if not target then
		error("set_properties: nenalezen cíl " .. tostring(action.target))
	end

	local props = action.properties
	if type(props) ~= "table" then
		error("set_properties: chybí properties")
	end

	if props.name ~= nil then
		target.Name = tostring(props.name)
	end

	if target:IsA("BasePart") then
		applyPartProps(target, props, false)
	elseif target:IsA("Light") then
		if props.color ~= nil then
			(target :: Light).Color = toColor(props.color, (target :: Light).Color)
		end
		if props.brightness ~= nil then
			(target :: Light).Brightness = tonumber(props.brightness) or (target :: Light).Brightness
		end
		if props.range ~= nil then
			(target :: Light).Range = tonumber(props.range) or (target :: Light).Range
		end
	end

	return target
end

handlers.delete_instance = function(action: Action)
	local target = resolvePath(action.target or action.path, false)
	if not target then
		error("delete_instance: nenalezen cíl " .. tostring(action.target))
	end
	if target == game or target.Parent == game then
		error("delete_instance: nelze smazat službu " .. target.Name)
	end
	target:Destroy()
end

handlers.insert_asset = function(action: Action)
	local assetId = tonumber(action.assetId)
	if not assetId or assetId <= 0 then
		error("insert_asset: neplatné assetId " .. tostring(action.assetId))
	end
	local parent = resolvePath(action.parent or "Workspace", false) or workspace

	local ok, container = pcall(function()
		return InsertService:LoadAsset(math.floor(assetId))
	end)
	if not ok or not container then
		error("insert_asset: nepodařilo se načíst asset " .. tostring(assetId) .. " (" .. tostring(container) .. ")")
	end

	local items = container:GetChildren()
	if #items == 0 then
		container:Destroy()
		error("insert_asset: asset " .. tostring(assetId) .. " neobsahuje žádný model")
	end

	local target = items[1]
	local position = toVec3(action.position, Vector3.zero)
	local rotation = toVec3(action.rotation, Vector3.zero)
	local pivot = CFrame.new(position)
		* CFrame.Angles(math.rad(rotation.X), math.rad(rotation.Y), math.rad(rotation.Z))
	local scale = tonumber(action.scale)

	if target:IsA("Model") then
		if scale then
			pcall(function()
				(target :: Model):ScaleTo(scale)
			end)
		end
		(target :: Model):PivotTo(pivot)
	elseif target:IsA("BasePart") then
		if scale then
			(target :: BasePart).Size = (target :: BasePart).Size * scale
		end
		(target :: BasePart).CFrame = pivot
	end

	if action.name ~= nil then
		target.Name = tostring(action.name)
	end
	target.Parent = parent

	for index = 2, #items do
		items[index]:Destroy()
	end
	container:Destroy()

	return target
end

-- Vyhledá nejlépe hodnocené bezplatné modely v Roblox Creator Storu (přes náš
-- backend /api/plugin/search-asset), vloží první použitelný a rozbité modely
-- (obří nebo extrémně nudlovité) hned smaže a zkusí další výsledek.
handlers.search_and_insert_asset = function(action: Action)
	local query = tostring(action.query or "")
	if query == "" then
		error("search_and_insert_asset: chybí query")
	end

	local assetName = action.name ~= nil and tostring(action.name) or nil
	local explicitId = tonumber(action.assetId)
	local candidates: { { assetId: number, name: string? } } = {}

	if explicitId then
		table.insert(candidates, { assetId = explicitId, name = assetName })
	else
		local okReq, statusCode, body = apiRequest("/api/plugin/search-asset", { token = state.token, query = query })
		if not okReq or type(body) ~= "table" then
			local reason = type(body) == "table" and body.error or ("HTTP " .. tostring(statusCode))
			error("search_and_insert_asset: hledání v Creator Storu selhalo (" .. tostring(reason) .. ")")
		end
		local list = type(body.results) == "table" and body.results or {}
		if #list == 0 and type(body.result) == "table" then
			list = { body.result }
		end
		for _, item in ipairs(list) do
			if type(item) == "table" and tonumber(item.assetId) then
				table.insert(candidates, {
					assetId = tonumber(item.assetId),
					name = type(item.name) == "string" and item.name ~= "" and item.name or nil,
				})
			end
		end
		if #candidates == 0 then
			error("search_and_insert_asset: v Creator Storu nic bezplatného nenalezeno pro '" .. query .. "'")
		end
	end

	local parent = resolvePath(action.parent or "Workspace", false) or workspace
	local position = toVec3(action.position, Vector3.zero)
	local rotation = toVec3(action.rotation, Vector3.zero)
	local pivot = CFrame.new(position)
		* CFrame.Angles(math.rad(rotation.X), math.rad(rotation.Y), math.rad(rotation.Z))
	local scale = tonumber(action.scale)

	local function destroyObjects(objects: { any })
		for _, obj in ipairs(objects) do
			if obj and obj.Destroy then
				pcall(function()
					obj:Destroy()
				end)
			end
		end
	end

	-- Rozbitý model = obří nebo extrémně nudlovitý (např. 1000 studů dlouhý kvádr).
	local function isBrokenSize(size: Vector3): boolean
		return size.X > 250 or size.Z > 250 or size.Y < 2 or size.X / math.max(size.Y, 1) > 12
	end

	local lastError = ""
	for _, candidate in ipairs(candidates) do
		local okGet, objects = pcall(function()
			return game:GetObjects("rbxassetid://" .. tostring(math.floor(candidate.assetId)))
		end)
		if not okGet or type(objects) ~= "table" or not objects[1] then
			lastError = "asset " .. tostring(candidate.assetId) .. " se nepodařilo načíst (" .. tostring(objects) .. ")"
			if okGet and type(objects) == "table" then
				destroyObjects(objects)
			end
			continue
		end

		local target = objects[1]
		if target:IsA("Model") then
			local modelTarget: Model = target
			if scale then
				pcall(function()
					modelTarget:ScaleTo(scale)
				end)
			end
			modelTarget:PivotTo(pivot)
		elseif target:IsA("BasePart") then
			local partTarget: BasePart = target
			if scale then
				partTarget.Size = partTarget.Size * scale
			end
			partTarget.CFrame = pivot
		end

		-- Kontrola rozměrů: rozbitý model hned smaž a zkus další výsledek.
		local size: Vector3? = nil
		if target:IsA("Model") then
			local okSize, extents = pcall(function()
				return (target :: Model):GetExtentsSize()
			end)
			if okSize then
				size = extents
			end
		elseif target:IsA("BasePart") then
			size = (target :: BasePart).Size
		end

		if size and isBrokenSize(size) then
			addLog(
				"Creator Store: model "
					.. tostring(candidate.name or candidate.assetId)
					.. " (ID "
					.. tostring(candidate.assetId)
					.. ") je rozbitý ("
					.. string.format("%.0f x %.0f x %.0f", size.X, size.Y, size.Z)
					.. ") – mažu a zkouším další.",
				"error"
			)
			destroyObjects(objects)
			lastError = "všechny výsledky byly rozbité"
			continue
		end

		-- V edit režimu nic nesmí padat: všechny části modelu přichytit.
		for _, descendant in ipairs(target:GetDescendants()) do
			if descendant:IsA("BasePart") then
				descendant.Anchored = true
			end
		end

		target.Name = assetName or candidate.name or tostring(target.Name)
		target.Parent = parent

		for index = 2, #objects do
			if objects[index] and objects[index].Destroy then
				objects[index]:Destroy()
			end
		end

		if candidate.assetId ~= explicitId then
			addLog(
				"Creator Store: '" .. query .. "' → " .. tostring(candidate.name or candidate.assetId) .. " (ID " .. tostring(candidate.assetId) .. ")",
				"info"
			)
		end

		return target
	end

	error("search_and_insert_asset: žádný použitelný model pro '" .. query .. "' (" .. lastError .. ")")
end

handlers.create_script = function(action: Action)
	local parentName = tostring(action.parent or "ServerScriptService")
	local parent = resolvePath(parentName, false)
	if not parent then
		error("create_script: nenalezen rodič " .. parentName)
	end

	local className = tostring(action.className or "")
	if className ~= "Script" and className ~= "LocalScript" and className ~= "ModuleScript" then
		if parent == game:GetService("StarterGui")
			or string.find(parentName, "StarterPlayerScripts", 1, true)
			or string.find(parentName, "StarterCharacterScripts", 1, true)
		then
			className = "LocalScript"
		elseif parent == game:GetService("ReplicatedStorage") then
			className = "ModuleScript"
		else
			className = "Script"
		end
	end

	local name = tostring(action.name or "VixelScript")
	local existing = parent:FindFirstChild(name)
	if existing then
		existing:Destroy()
	end

	local scriptInstance: any = Instance.new(className :: any)
	scriptInstance.Name = name
	scriptInstance.Source = tostring(action.source or "")
	scriptInstance.Parent = parent
	return scriptInstance
end

-- Vykoná libovolný Luau kód hned v edit režimu Studia (bez spuštění hry).
-- Trik: dočasný ModuleScript v ServerScriptService se načte přes require()
-- a hned se smaže. Funguje i bez LoadStringEnabled.
local executeCounter = 0

handlers.execute_luau = function(action: Action)
	local code = action.code
	if type(code) ~= "string" or code == "" then
		error("execute_luau: chybí pole code")
	end

	-- ModuleScript musí vždy vrátit právě jednu hodnotu, jinak require() selže
	-- s "Module code did not return exactly one value". Proto na úplný konec
	-- kódu vždy přidáme "return true". Pokud kód končí vlastním return,
	-- obalíme ho do "do ... end", aby Luau syntaxe zůstala platná.
	local body = code
	local prefix, ret = string.match(code, "^(.*\n)(%s*return[^\n]*)$")
	if prefix and ret then
		body = prefix .. "do " .. ret .. " end"
	elseif string.match(code, "^%s*return[^\n]*$") then
		body = "do " .. code .. " end"
	end
	local source = body .. "\nreturn true"

	executeCounter += 1
	local module = Instance.new("ModuleScript")
	module.Name = "VixelExecute_" .. tostring(executeCounter)
	module.Source = source
	module.Parent = game:GetService("ServerScriptService")

	local ok, result = xpcall(function()
		return require(module)
	end, function(err)
		return tostring(err)
	end)

	module:Destroy()

	if not ok then
		error("execute_luau: " .. tostring(result))
	end
	return result
end

local function executeAction(action: Action)
	local handler = handlers[action.action]
	if not handler then
		error("Neznámá akce: " .. tostring(action.action))
	end
	return handler(action)
end

local function executeCommand(command: Command)
	local actions = command.actions
	if type(actions) ~= "table" then
		return
	end

	local prompt = command.prompt or ("Příkaz #" .. tostring(command.id))
	local title = "Vixel: " .. string.sub(prompt, 1, 60)
	addLog("▶ " .. string.sub(prompt, 1, 90) .. "  (" .. tostring(#actions) .. " akcí)", "info")

	-- Krok historie: Ctrl+Z vrátí celý příkaz.
	local recordingId: any = nil
	pcall(function()
		recordingId = (ChangeHistoryService :: any):TryBeginRecording(title)
	end)
	if not recordingId then
		ChangeHistoryService:SetWaypoint(title .. " (start)")
	end

	local okCount = 0
	local failed: { string } = {}

	for index, action in ipairs(actions) do
		if type(action) == "table" then
			if action.action == "message" then
				addLog(tostring(action.text or ""), "info")
			else
				local ok, err = xpcall(function()
					executeAction(action)
				end, function(e)
					return tostring(e)
				end)
				if ok then
					okCount += 1
				else
					table.insert(failed, "#" .. tostring(index) .. " " .. tostring(action.action) .. ": " .. tostring(err))
				end
			end
		end
	end

	if recordingId then
		pcall(function()
			ChangeHistoryService:FinishRecording(recordingId, Enum.FinishRecordingOperation.Commit)
		end)
	else
		ChangeHistoryService:SetWaypoint(title .. " (hotovo)")
	end

	if #failed == 0 then
		addLog("✔ Hotovo – " .. tostring(okCount) .. " akcí vykonáno. Ctrl+Z vrátí celý krok.", "success")
		reportAck(command.id, "done")
	else
		for _, failure in ipairs(failed) do
			addLog("✖ " .. failure, "error")
		end
		addLog("Dokončeno s chybami: " .. tostring(okCount) .. " OK, " .. tostring(#failed) .. " chyb.", "error")
		reportError(table.concat(failed, "\n"), prompt, command.id)
	end
end

--=====================================================================
-- STAV PŘIPOJENÍ
--=====================================================================

local function updateConnectionUI()
	if not state.connected then
		statusDot.BackgroundColor3 = COLORS.red
		statusLabel.Text = "Odpojeno"
		statusLabel.TextColor3 = COLORS.textDim
	elseif state.online then
		statusDot.BackgroundColor3 = COLORS.green
		statusLabel.Text = "Připojeno · čekám na příkazy"
		statusLabel.TextColor3 = COLORS.green
	else
		statusDot.BackgroundColor3 = COLORS.amber
		statusLabel.Text = "Server nedostupný, zkouším znovu…"
		statusLabel.TextColor3 = COLORS.amber
	end

	connectButton.Text = state.connected and "Odpojit" or "Připojit"
	connectButton.BackgroundColor3 = state.connected and COLORS.red or COLORS.primary
	keyBox.TextEditable = not state.connected
	apiBox.TextEditable = not state.connected
end

local function disconnect(reason: string?)
	if not state.connected then
		return
	end
	state.connected = false
	state.online = false
	updateConnectionUI()
	addLog(reason or "Odpojeno.", "info")
end

local function pollLoop()
	if state.polling or not state.connected then
		return
	end
	state.polling = true

	task.spawn(function()
		local wasOnline = false
		local pollCount = 0

		while state.connected do
			pollCount += 1
			local payload: { [string]: any } = { token = state.token }

			-- Sken scény: hned první poll a pak každých ~16 s (každý 8. poll).
			if pollCount == 1 or pollCount % 8 == 0 then
				local okScan, scene = pcall(scanScene)
				if okScan and type(scene) == "table" then
					payload.scene = scene
					if pollCount == 1 then
						addLog("Naskenováno " .. tostring(#scene) .. " objektů ve scéně – AI teď ví, kde co stojí.", "info")
					end
				end
			end

			local ok, statusCode, body = apiRequest("/api/plugin/poll", payload)
			if not state.connected then
				break
			end

			if ok then
				state.online = true
				if not wasOnline then
					addLog("Připojeno! Čekám na příkazy z dashboardu.", "success")
					wasOnline = true
				end
				if type(body) == "table" and type(body.commands) == "table" then
					for _, command in ipairs(body.commands) do
						if not state.connected then
							break
						end
						executeCommand(command)
					end
				end
			elseif statusCode == 401 then
				disconnect("Server odmítl párovací klíč. Zkontroluj ho v dashboardu.")
				break
			else
				if state.online then
					addLog("Server je nedostupný, zkouším to znovu…", "error")
				end
				state.online = false
				wasOnline = false
			end

			updateConnectionUI()
			task.wait(POLL_INTERVAL)
		end

		state.polling = false
	end)
end

--=====================================================================
-- OVLÁDÁNÍ PLUGINU
--=====================================================================

connectButton.MouseButton1Click:Connect(function()
	if state.connected then
		disconnect("Odpojeno uživatelem.")
		return
	end

	local token = string.gsub(keyBox.Text, "%s", "")
	if #token < 8 then
		addLog("Vlož platný párovací klíč z dashboardu (začíná na bf_).", "error")
		return
	end

	local base = string.gsub(apiBox.Text, "%s", "")
	base = string.gsub(base, "/+$", "")
	if base == "" or not string.find(base, "http", 1, true) then
		addLog("Zadej platnou adresu API (např. https://tvoje-aplikace.vercel.app).", "error")
		return
	end

	state.token = token
	state.apiBase = base
	state.connected = true
	state.online = false
	keyBox.Text = token
	apiBox.Text = base

	pcall(function()
		plugin:SetSetting("VixelToken", token)
		plugin:SetSetting("VixelApiBase", base)
	end)

	updateConnectionUI()
	addLog("Připojuji se k " .. base .. " …", "info")
	pollLoop()
end)

toggleButton.Click:Connect(function()
	widget.Enabled = not widget.Enabled
end)

--=====================================================================
-- SLEDOVÁNÍ OUTPUTU (LogService.MessageOut)
--=====================================================================

local recentErrors: { [string]: number } = {}

local function looksLikeError(message: string, messageType: Enum.MessageType): boolean
	if messageType == Enum.MessageType.MessageError then
		return true
	end
	local lower = string.lower(message)
	return string.find(lower, "error", 1, true) ~= nil
		or string.find(lower, "attempt to ", 1, true) ~= nil
		or string.find(lower, "stack begin", 1, true) ~= nil
		or string.find(lower, "is not a valid member", 1, true) ~= nil
		or string.find(lower, "nil", 1, true) ~= nil and string.find(lower, "index", 1, true) ~= nil
end

LogService.MessageOut:Connect(function(message: string, messageType: Enum.MessageType)
	if not state.connected then
		return
	end
	if string.find(message, "[Vixel]", 1, true) then
		return
	end
	if not looksLikeError(message, messageType) then
		return
	end

	local now = os.clock()
	if recentErrors[message] and (now - recentErrors[message]) < 5 then
		return
	end
	recentErrors[message] = now

	addLog("⚠ Output: " .. string.sub(message, 1, 180), "error")
	reportError(message, "LogService.MessageOut", nil)
end)

plugin.Unloading:Connect(function()
	state.connected = false
	state.online = false
end)

--=====================================================================
-- START
--=====================================================================

do
	local savedBase = plugin:GetSetting("VixelApiBase")
	if type(savedBase) == "string" and savedBase ~= "" then
		apiBox.Text = savedBase
	end
	local savedToken = plugin:GetSetting("VixelToken")
	if type(savedToken) == "string" and savedToken ~= "" then
		keyBox.Text = savedToken
	end
end

updateConnectionUI()
widget.Enabled = false
addLog("Vítej v Vixel! Vlož klíč z dashboardu a klikni na Připojit.", "info")
