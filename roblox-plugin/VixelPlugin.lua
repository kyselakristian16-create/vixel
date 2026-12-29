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

--=====================================================================
-- STAVEBNÍ ENGINE _G.Vixel – knihovna pro execute_luau
--=====================================================================
local VixelLib = {}

local function vxMaterial(material: any, default: Enum.Material): Enum.Material
	if typeof(material) == "EnumItem" then
		return material
	end
	if type(material) == "string" then
		local ok, found = pcall(function()
			return (Enum.Material :: any)[material]
		end)
		if ok and found then
			return found
		end
	end
	return default
end

local function vxPart(parent: Instance, name: string, size: Vector3, cf: CFrame, color: Color3?, material: any, transparency: number?, shape: Enum.PartType?): Part
	local p = Instance.new("Part")
	p.Name = name
	p.Size = size
	p.CFrame = cf
	p.Anchored = true
	p.CanCollide = true
	p.TopSurface = Enum.SurfaceType.Smooth
	p.BottomSurface = Enum.SurfaceType.Smooth
	p.Material = vxMaterial(material, Enum.Material.SmoothPlastic)
	if color then
		p.Color = color
	end
	if transparency then
		p.Transparency = transparency
	end
	if shape then
		p.Shape = shape
	end
	p.Parent = parent
	return p
end

-- Podlaha / strop: cframe = střed desky, tloušťka 0.5 studu.
function VixelLib.Floor(parent, cframe, sizeX, sizeZ, material, color)
	return vxPart(parent, "Floor", Vector3.new(sizeX, 0.5, sizeZ), cframe, color or Color3.fromRGB(200, 196, 188), material or Enum.Material.SmoothPlastic)
end

-- Plná zeď s vyříznutým otvorem uprostřed, dřevěnou zárubní, dveřním křídlem a klikou.
-- cframe = střed spodní hrany zdi, šířka podél lokální osy X, výška podél Y.
function VixelLib.WallWithDoor(parent, cframe, width, height, material, color)
	local mat = vxMaterial(material, Enum.Material.Plaster)
	local col = color or Color3.fromRGB(235, 230, 220)
	local t = 0.6
	local doorW = math.clamp(width * 0.22, 3.5, 6)
	local doorH = math.min(height * 0.62, 8)
	local model = Instance.new("Model")
	model.Name = "WallWithDoor"
	model.Parent = parent
	local side = (width - doorW) / 2
	if side > 0.1 then
		vxPart(model, "WallLeft", Vector3.new(side, height, t), cframe * CFrame.new(-(doorW + side) / 2, height / 2, 0), col, mat)
		vxPart(model, "WallRight", Vector3.new(side, height, t), cframe * CFrame.new((doorW + side) / 2, height / 2, 0), col, mat)
	end
	local topH = height - doorH
	if topH > 0.1 then
		vxPart(model, "WallTop", Vector3.new(doorW, topH, t), cframe * CFrame.new(0, doorH + topH / 2, 0), col, mat)
	end
	local wood = Color3.fromRGB(112, 74, 44)
	vxPart(model, "JambLeft", Vector3.new(0.35, doorH, t + 0.25), cframe * CFrame.new(-doorW / 2 - 0.17, doorH / 2, 0), wood, Enum.Material.Wood)
	vxPart(model, "JambRight", Vector3.new(0.35, doorH, t + 0.25), cframe * CFrame.new(doorW / 2 + 0.17, doorH / 2, 0), wood, Enum.Material.Wood)
	vxPart(model, "Lintel", Vector3.new(doorW + 0.7, 0.4, t + 0.3), cframe * CFrame.new(0, doorH + 0.2, 0), wood, Enum.Material.Wood)
	local leafW = doorW - 0.5
	local leafH = doorH - 0.25
	local doorCF = cframe * CFrame.new(-doorW / 2 + 0.25, 0.05, 0) * CFrame.Angles(0, math.rad(-20), 0) * CFrame.new(leafW / 2, leafH / 2, 0)
	local door = vxPart(model, "Door", Vector3.new(leafW, leafH, 0.2), doorCF, Color3.fromRGB(138, 92, 54), Enum.Material.WoodPlanks)
	vxPart(model, "Handle", Vector3.new(0.28, 0.28, 0.28), doorCF * CFrame.new(leafW / 2 - 0.55, 0, 0.22), Color3.fromRGB(214, 178, 80), Enum.Material.Metal, nil, Enum.PartType.Ball)
	return model
end

-- Zeď s vyříznutým oknem, okenním rámem a průhledným sklem (Transparency 0.45, SmoothPlastic).
function VixelLib.WallWithWindow(parent, cframe, width, height, material, color)
	local mat = vxMaterial(material, Enum.Material.Plaster)
	local col = color or Color3.fromRGB(235, 230, 220)
	local t = 0.6
	local winW = math.clamp(width * 0.45, 3, math.max(3, width - 1))
	local sill = math.max(3.2, height * 0.3)
	local winH = math.max(3, height * 0.4)
	local topH = height - sill - winH
	local model = Instance.new("Model")
	model.Name = "WallWithWindow"
	model.Parent = parent
	local side = (width - winW) / 2
	if side > 0.1 then
		vxPart(model, "WallLeft", Vector3.new(side, height, t), cframe * CFrame.new(-(winW + side) / 2, height / 2, 0), col, mat)
		vxPart(model, "WallRight", Vector3.new(side, height, t), cframe * CFrame.new((winW + side) / 2, height / 2, 0), col, mat)
	end
	vxPart(model, "WallSill", Vector3.new(winW, sill, t), cframe * CFrame.new(0, sill / 2, 0), col, mat)
	if topH > 0.1 then
		vxPart(model, "WallTop", Vector3.new(winW, topH, t), cframe * CFrame.new(0, sill + winH + topH / 2, 0), col, mat)
	end
	local frameCol = Color3.fromRGB(245, 245, 245)
	local fm = Enum.Material.SmoothPlastic
	local midY = sill + winH / 2
	vxPart(model, "FrameTop", Vector3.new(winW, 0.32, t + 0.16), cframe * CFrame.new(0, sill + winH, 0), frameCol, fm)
	vxPart(model, "FrameBottom", Vector3.new(winW, 0.32, t + 0.16), cframe * CFrame.new(0, sill, 0), frameCol, fm)
	vxPart(model, "FrameLeft", Vector3.new(0.32, winH, t + 0.16), cframe * CFrame.new(-winW / 2, midY, 0), frameCol, fm)
	vxPart(model, "FrameRight", Vector3.new(0.32, winH, t + 0.16), cframe * CFrame.new(winW / 2, midY, 0), frameCol, fm)
	vxPart(model, "MullionV", Vector3.new(0.16, winH, 0.16), cframe * CFrame.new(0, midY, 0), frameCol, fm)
	vxPart(model, "MullionH", Vector3.new(winW, 0.16, 0.16), cframe * CFrame.new(0, midY, 0), frameCol, fm)
	vxPart(model, "Glass", Vector3.new(winW - 0.5, winH - 0.5, 0.08), cframe * CFrame.new(0, midY, 0), Color3.fromRGB(170, 214, 240), Enum.Material.SmoothPlastic, 0.45)
	return model
end

-- Detailní schodiště ze stupňů se zábradlím. startCFrame = střed spodní hrany, stoupá k -Z.
function VixelLib.Stairs(parent, startCFrame, height, width)
	width = width or 6
	local steps = math.max(4, math.floor(height / 1.1))
	local stepH = height / steps
	local stepD = 0.9
	local run = steps * stepD
	local model = Instance.new("Model")
	model.Name = "Stairs"
	model.Parent = parent
	local col = Color3.fromRGB(150, 110, 72)
	local metal = Color3.fromRGB(90, 94, 104)
	for i = 1, steps do
		vxPart(model, "Step" .. tostring(i), Vector3.new(width, stepH, stepD), startCFrame * CFrame.new(0, stepH * (i - 0.5), -stepD * (i - 0.5)), col, Enum.Material.WoodPlanks)
	end
	local railLen = math.sqrt(run * run + height * height)
	local pitch = math.atan2(height, run)
	for _, sx in ipairs({ -width / 2 + 0.2, width / 2 - 0.2 }) do
		vxPart(model, "Rail", Vector3.new(0.28, 0.28, railLen), startCFrame * CFrame.new(sx, height / 2 + 3, -run / 2) * CFrame.Angles(pitch, 0, 0), metal, Enum.Material.Metal)
		vxPart(model, "PostBottom", Vector3.new(0.28, 3.2, 0.28), startCFrame * CFrame.new(sx, 1.6, 0), metal, Enum.Material.Metal)
		vxPart(model, "PostTop", Vector3.new(0.28, 3.2, 0.28), startCFrame * CFrame.new(sx, height + 1.6, -run), metal, Enum.Material.Metal)
	end
	return model
end

-- Poctivá sedlová střecha: dvě nakloněná křídla (30 stupňů, přesah 1.5 studu),
-- hřeben a trojúhelníkové štíty z WedgePart na obou koncích. centerCFrame = střed na úrovni stěn.
function VixelLib.Roof(parent, centerCFrame, width, depth, color)
	local col = color or Color3.fromRGB(66, 70, 82)
	local ov = 1.5
	local half = width / 2 + ov
	local ang = math.rad(30)
	local rise = half * math.tan(ang)
	local slope = half / math.cos(ang)
	local zLen = depth + ov * 2
	local roofT = 0.6
	local model = Instance.new("Model")
	model.Name = "Roof"
	model.Parent = parent
	vxPart(model, "RoofLeft", Vector3.new(slope, roofT, zLen), centerCFrame * CFrame.new(-half / 2, rise / 2, 0) * CFrame.Angles(0, 0, ang), col, Enum.Material.Slate)
	vxPart(model, "RoofRight", Vector3.new(slope, roofT, zLen), centerCFrame * CFrame.new(half / 2, rise / 2, 0) * CFrame.Angles(0, 0, -ang), col, Enum.Material.Slate)
	vxPart(model, "Ridge", Vector3.new(0.5, 0.55, zLen + 0.4), centerCFrame * CFrame.new(0, rise + 0.35, 0), Color3.fromRGB(50, 52, 62), Enum.Material.Slate)
	local w2 = width / 2
	local gRise = w2 * math.tan(ang)
	for _, zs in ipairs({ -1, 1 }) do
		local gz = zs * depth / 2
		local left = Instance.new("WedgePart")
		left.Name = "GableLeft"
		left.Size = Vector3.new(roofT, gRise, w2)
		left.CFrame = centerCFrame * CFrame.new(-w2 / 2, gRise / 2, gz) * CFrame.Angles(0, math.rad(90), 0)
		left.Anchored = true
		left.Material = Enum.Material.Plaster
		left.Color = Color3.fromRGB(228, 216, 196)
		left.Parent = model
		local right = Instance.new("WedgePart")
		right.Name = "GableRight"
		right.Size = Vector3.new(roofT, gRise, w2)
		right.CFrame = centerCFrame * CFrame.new(w2 / 2, gRise / 2, gz) * CFrame.Angles(0, math.rad(-90), 0)
		right.Anchored = true
		right.Material = Enum.Material.Plaster
		right.Color = Color3.fromRGB(228, 216, 196)
		right.Parent = model
	end
	return model
end

-- Kompletně vybavená místnost. centerPos = střed podlahy (rovina Y = podlaha).
-- roomType: "bedroom", "reception", "office", "lobby", "restaurant".
function VixelLib.FurnishedRoom(parent, centerPos, width, depth, height, roomType)
	local kind = string.lower(tostring(roomType or "bedroom"))
	local model = Instance.new("Model")
	model.Name = "FurnishedRoom_" .. kind
	model.Parent = parent
	local base = CFrame.new(centerPos)
	local w, d, h = width, depth, height
	local function P(name, size, x, y, z, color, mat, trans, shape)
		return vxPart(model, name, size, base * CFrame.new(x, y, z), color, mat, trans, shape)
	end
	local function lamp(x, y, z, range, color)
		local lightCol = color or Color3.fromRGB(255, 220, 160)
		local bulb = P("Lamp", Vector3.new(1.1, 0.8, 1.1), x, y, z, lightCol, Enum.Material.Neon, nil, Enum.PartType.Ball)
		local light = Instance.new("PointLight")
		light.Color = lightCol
		light.Brightness = 2.5
		light.Range = range or 18
		light.Parent = bulb
		return bulb
	end
	local wood = Color3.fromRGB(112, 74, 44)
	local wood2 = Color3.fromRGB(140, 96, 58)
	local cream = Color3.fromRGB(236, 230, 218)
	local accent = Color3.fromRGB(0, 170, 255)
	local metal = Color3.fromRGB(170, 176, 186)
	local dark = Color3.fromRGB(28, 34, 44)

	-- stropní lustr s PointLight pro každý typ místnosti
	P("ChandelierRod", Vector3.new(0.2, 1.6, 0.2), 0, h - 0.8, 0, metal, Enum.Material.Metal)
	P("ChandelierRing", Vector3.new(3.2, 0.35, 3.2), 0, h - 1.7, 0, wood, Enum.Material.Wood)
	lamp(0, h - 2.1, 0, 26)

	if kind == "bedroom" then
		local bx = -w / 2 + 4.2
		P("BedFrame", Vector3.new(6, 1.2, 8), bx, 0.6, 0, wood, Enum.Material.Wood)
		P("Mattress", Vector3.new(5.6, 0.8, 7.6), bx, 1.6, 0, cream, Enum.Material.Fabric)
		P("Pillow", Vector3.new(4.4, 0.5, 1.8), bx, 2.25, -2.4, Color3.fromRGB(250, 250, 250), Enum.Material.Fabric)
		P("Blanket", Vector3.new(5.8, 0.35, 4.8), bx, 2.1, 1.2, Color3.fromRGB(52, 86, 140), Enum.Material.Fabric)
		P("Nightstand", Vector3.new(2, 2, 2), -w / 2 + 8.4, 1, -3, wood2, Enum.Material.Wood)
		lamp(-w / 2 + 8.4, 2.75, -3, 12, Color3.fromRGB(255, 210, 150))
		P("Wardrobe", Vector3.new(4, 7, 1.5), w / 2 - 2.6, 3.5, d / 2 - 1.4, wood, Enum.Material.WoodPlanks)
		P("Rug", Vector3.new(math.max(3, w - 12), 0.08, 4), 0.5, 0.05, 1, Color3.fromRGB(150, 52, 52), Enum.Material.Fabric)
	elseif kind == "reception" then
		local dw = math.min(w - 4, 12)
		P("DeskBody", Vector3.new(dw, 3.6, 2.4), 0, 1.8, -d / 2 + 3, wood, Enum.Material.Marble)
		P("DeskTop", Vector3.new(dw + 1, 0.35, 3.2), 0, 3.75, -d / 2 + 3, Color3.fromRGB(230, 222, 208), Enum.Material.Marble)
		P("DeskTrim", Vector3.new(dw, 0.25, 0.15), 0, 3.55, -d / 2 + 4.35, accent, Enum.Material.Neon)
		P("Monitor", Vector3.new(2.6, 1.7, 0.25), 0, 5.05, -d / 2 + 2.9, dark, Enum.Material.SmoothPlastic)
		P("Screen", Vector3.new(2.3, 1.4, 0.08), 0, 5.05, -d / 2 + 2.74, accent, Enum.Material.Neon)
		P("MonitorStand", Vector3.new(0.4, 0.6, 0.5), 0, 4.15, -d / 2 + 2.95, dark, Enum.Material.Metal)
		P("Keyboard", Vector3.new(2.2, 0.15, 0.7), 0, 4.0, -d / 2 + 4.0, dark, Enum.Material.SmoothPlastic)
		P("ChairSeat", Vector3.new(2.2, 0.3, 2.2), 0, 1.8, -d / 2 + 6.4, dark, Enum.Material.Fabric)
		P("ChairBack", Vector3.new(2.2, 2.4, 0.3), 0, 3.0, -d / 2 + 7.4, dark, Enum.Material.Fabric)
		P("ChairPost", Vector3.new(0.35, 1.8, 0.35), 0, 0.9, -d / 2 + 6.4, metal, Enum.Material.Metal)
		lamp(w / 2 - 3, 2.2, -d / 2 + 3, 14, Color3.fromRGB(255, 200, 120))
	elseif kind == "office" then
		local dx = w / 2 - 4.5
		P("DeskTop", Vector3.new(5, 0.35, 8), dx, 2.6, 0, wood, Enum.Material.WoodPlanks)
		for i = 0, 1 do
			for j = 0, 1 do
				P("DeskLeg", Vector3.new(0.35, 2.4, 0.35), dx + (i == 0 and -2.1 or 2.1), 1.2, (j == 0 and -3.5 or 3.5), wood2, Enum.Material.Wood)
			end
		end
		P("Monitor", Vector3.new(2.4, 1.6, 0.22), dx + 1.4, 3.75, 0, dark, Enum.Material.SmoothPlastic)
		P("Screen", Vector3.new(2.1, 1.3, 0.08), dx + 1.25, 3.75, 0, accent, Enum.Material.Neon)
		lamp(dx - 1.6, 3.6, -2.8, 12)
		P("ChairSeat", Vector3.new(2.2, 0.3, 2.2), dx - 3.2, 1.6, 0, dark, Enum.Material.Fabric)
		P("ChairBack", Vector3.new(0.3, 2.4, 2.2), dx - 4.2, 2.8, 0, dark, Enum.Material.Fabric)
		P("ChairPost", Vector3.new(0.4, 1.5, 0.4), dx - 3.2, 0.75, 0, metal, Enum.Material.Metal)
		P("Shelf", Vector3.new(3.5, 6, 1.2), -w / 2 + 2.4, 3, d / 2 - 1.2, wood, Enum.Material.WoodPlanks)
		P("Rug", Vector3.new(6, 0.08, 4), -2, 0.05, 0, Color3.fromRGB(46, 98, 92), Enum.Material.Fabric)
	elseif kind == "lobby" then
		-- dvě pohovky proti sobě + konferenční stolek
		for side = -1, 1, 2 do
			local sx = side * 4.2
			local sofa = Color3.fromRGB(38, 52, 78)
			local sofaDark = Color3.fromRGB(28, 40, 62)
			P("SofaBase", Vector3.new(7, 1.2, 2.8), sx, 0.6, 0, sofa, Enum.Material.Fabric)
			P("SofaBack", Vector3.new(7, 2.2, 0.7), sx, 2.2, side == 1 and 1.05 or -1.05, sofa, Enum.Material.Fabric)
			P("SofaArmA", Vector3.new(0.7, 1.6, 2.8), sx - 3.15, 1.6, 0, sofaDark, Enum.Material.Fabric)
			P("SofaArmB", Vector3.new(0.7, 1.6, 2.8), sx + 3.15, 1.6, 0, sofaDark, Enum.Material.Fabric)
		end
		P("CoffeeTable", Vector3.new(4, 0.3, 2.2), 0, 1.5, 0, wood, Enum.Material.WoodPlanks)
		P("CoffeeLeg", Vector3.new(3.2, 1.35, 1.4), 0, 0.7, 0, wood2, Enum.Material.Wood)
		P("Rug", Vector3.new(12, 0.08, 8), 0, 0.05, 0, Color3.fromRGB(120, 44, 44), Enum.Material.Fabric)
		P("Pot", Vector3.new(1.6, 2, 1.6), -w / 2 + 1.6, 1, -d / 2 + 1.6, Color3.fromRGB(180, 170, 160), Enum.Material.CeramicTiles, nil, Enum.PartType.Ball)
		P("Plant", Vector3.new(2.6, 3, 2.6), -w / 2 + 1.6, 3.6, -d / 2 + 1.6, Color3.fromRGB(46, 132, 72), Enum.Material.Grass, nil, Enum.PartType.Ball)
	elseif kind == "restaurant" then
		for i = -1, 1 do
			local tx = i * (w / 4)
			P("TableTop", Vector3.new(4, 0.3, 4), tx, 2.5, 0, wood, Enum.Material.WoodPlanks)
			P("TableBase", Vector3.new(1, 2.35, 1), tx, 1.2, 0, dark, Enum.Material.Metal)
			for k = -1, 1, 2 do
				P("ChairSeat", Vector3.new(1.8, 0.3, 1.8), tx + k * 2.9, 1.6, 0, wood2, Enum.Material.Wood)
				P("ChairBack", Vector3.new(0.25, 2.2, 1.8), tx + k * 3.8, 2.8, 0, wood2, Enum.Material.Wood)
				P("ChairPost", Vector3.new(0.5, 1.6, 0.5), tx + k * 2.9, 0.8, 0, dark, Enum.Material.Metal)
			end
			P("Candle", Vector3.new(0.35, 0.8, 0.35), tx, 3.05, 0, Color3.fromRGB(255, 210, 130), Enum.Material.Neon)
		end
		lamp(-w / 2 + 2, 2, -d / 2 + 2, 14, Color3.fromRGB(255, 180, 100))
	else
		-- univerzální vybavení: stůl, židle, police
		P("TableTop", Vector3.new(4, 0.3, 2.4), -w / 2 + 3.5, 2.5, d / 2 - 3, wood, Enum.Material.WoodPlanks)
		P("TableBase", Vector3.new(1, 2.35, 1), -w / 2 + 3.5, 1.2, d / 2 - 3, wood2, Enum.Material.Wood)
		P("ChairSeat", Vector3.new(1.8, 0.3, 1.8), -w / 2 + 3.5, 1.6, d / 2 - 5.6, dark, Enum.Material.Fabric)
		P("ChairBack", Vector3.new(1.8, 2.2, 0.25), -w / 2 + 3.5, 2.8, d / 2 - 6.5, dark, Enum.Material.Fabric)
		P("Shelf", Vector3.new(3.5, 6, 1.2), w / 2 - 2.4, 3, d / 2 - 1.2, wood, Enum.Material.WoodPlanks)
	end
	return model
end

-- Skript dialogu NPC (vloží se do NPC jako Script, po stisku E otevře tmavé dialogové okno).
local VIXEL_NPC_SCRIPT = [==[
local model = script.Parent
local prompt = model:WaitForChild("ProximityPrompt")
local nameText = "__NAME__"
local roleText = "__ROLE__"
local lines = {__LINES__}
local openFor = {}
local function close(gui, player)
	openFor[player] = nil
	if gui then
		gui:Destroy()
	end
end
prompt.Triggered:Connect(function(player)
	if openFor[player] then
		return
	end
	local pg = player:FindFirstChild("PlayerGui")
	if not pg then
		return
	end
	openFor[player] = true
	local old = pg:FindFirstChild("VixelDialog")
	if old then
		old:Destroy()
	end
	local gui = Instance.new("ScreenGui")
	gui.Name = "VixelDialog"
	gui.ResetOnSpawn = false
	gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
	gui.Parent = pg
	local panel = Instance.new("Frame")
	panel.Size = UDim2.new(0, 520, 0, 310)
	panel.Position = UDim2.new(0.5, -260, 1, -380)
	panel.BackgroundColor3 = Color3.fromRGB(15, 20, 28)
	panel.BorderSizePixel = 0
	panel.Parent = gui
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 16)
	corner.Parent = panel
	local stroke = Instance.new("UIStroke")
	stroke.Color = Color3.fromRGB(0, 170, 255)
	stroke.Thickness = 1.5
	stroke.Transparency = 0.35
	stroke.Parent = panel
	local header = Instance.new("TextLabel")
	header.Size = UDim2.new(1, -32, 0, 40)
	header.Position = UDim2.new(0, 16, 0, 10)
	header.BackgroundTransparency = 1
	header.Font = Enum.Font.GothamBold
	header.TextSize = 22
	header.TextColor3 = Color3.fromRGB(235, 240, 250)
	header.TextXAlignment = Enum.TextXAlignment.Left
	header.Text = nameText .. "  -  " .. roleText
	header.Parent = panel
	local body = Instance.new("TextLabel")
	body.Size = UDim2.new(1, -32, 0, 88)
	body.Position = UDim2.new(0, 16, 0, 56)
	body.BackgroundColor3 = Color3.fromRGB(24, 32, 44)
	body.BorderSizePixel = 0
	body.Font = Enum.Font.GothamMedium
	body.TextSize = 17
	body.TextWrapped = true
	body.TextColor3 = Color3.fromRGB(235, 240, 250)
	body.Text = lines[1] or "..."
	body.Parent = panel
	local bodyCorner = Instance.new("UICorner")
	bodyCorner.CornerRadius = UDim.new(0, 12)
	bodyCorner.Parent = body
	local list = Instance.new("Frame")
	list.Size = UDim2.new(1, -32, 0, 116)
	list.Position = UDim2.new(0, 16, 0, 156)
	list.BackgroundTransparency = 1
	list.Parent = panel
	local layout = Instance.new("UIListLayout")
	layout.Padding = UDim.new(0, 5)
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Parent = list
	for i, line in ipairs(lines) do
		if i <= 3 then
			local b = Instance.new("TextButton")
			b.Size = UDim2.new(1, 0, 0, 34)
			b.BackgroundColor3 = Color3.fromRGB(24, 32, 44)
			b.BorderSizePixel = 0
			b.AutoButtonColor = true
			b.Font = Enum.Font.GothamMedium
			b.TextSize = 15
			b.TextColor3 = Color3.fromRGB(235, 240, 250)
			b.TextTruncate = Enum.TextTruncate.AtEnd
			b.Text = line
			b.LayoutOrder = i
			b.Parent = list
			local bc = Instance.new("UICorner")
			bc.CornerRadius = UDim.new(0, 10)
			bc.Parent = b
			b.MouseButton1Click:Connect(function()
				body.Text = line
			end)
		end
	end
	local closeBtn = Instance.new("TextButton")
	closeBtn.Size = UDim2.new(0, 92, 0, 32)
	closeBtn.Position = UDim2.new(1, -108, 1, -44)
	closeBtn.BackgroundColor3 = Color3.fromRGB(0, 170, 255)
	closeBtn.BorderSizePixel = 0
	closeBtn.Font = Enum.Font.GothamBold
	closeBtn.TextSize = 15
	closeBtn.TextColor3 = Color3.fromRGB(8, 10, 14)
	closeBtn.Text = "Close"
	closeBtn.Parent = panel
	local cc = Instance.new("UICorner")
	cc.CornerRadius = UDim.new(0, 10)
	cc.Parent = closeBtn
	closeBtn.MouseButton1Click:Connect(function()
		close(gui, player)
	end)
	gui.Destroying:Connect(function()
		openFor[player] = nil
	end)
end)
]==]

-- Detailní R6 NPC: tělo, obličej, vlasy/čepice, BillboardGui se jménem a rolí
-- a ProximityPrompt (E, HoldDuration 0), který otevře dialogové okno s odpověďmi.
function VixelLib.NPC(parent, cframe, name, roleText, dialogueLines)
	name = tostring(name or "NPC")
	roleText = tostring(roleText or "Citizen")
	local lines = (type(dialogueLines) == "table" and #dialogueLines > 0) and dialogueLines or { "Hello!" }
	local model = Instance.new("Model")
	model.Name = name
	model.Parent = parent

	local skin = Color3.fromRGB(236, 192, 150)
	local shirt = Color3.fromRGB(26, 44, 84)
	local pants = Color3.fromRGB(36, 38, 48)
	local hair = Color3.fromRGB(40, 30, 24)
	local dark = Color3.fromRGB(22, 24, 30)

	local torso = vxPart(model, "Torso", Vector3.new(2, 2, 1), cframe * CFrame.new(0, 3, 0), shirt, Enum.Material.Fabric)
	vxPart(model, "Head", Vector3.new(1.5, 1.5, 1.5), cframe * CFrame.new(0, 4.85, 0), skin, Enum.Material.SmoothPlastic, nil, Enum.PartType.Ball)
	vxPart(model, "Left Arm", Vector3.new(1, 2, 1), cframe * CFrame.new(-1.5, 3, 0), shirt, Enum.Material.Fabric)
	vxPart(model, "Right Arm", Vector3.new(1, 2, 1), cframe * CFrame.new(1.5, 3, 0), shirt, Enum.Material.Fabric)
	vxPart(model, "Left Leg", Vector3.new(1, 2, 1), cframe * CFrame.new(-0.5, 1, 0), pants, Enum.Material.Fabric)
	vxPart(model, "Right Leg", Vector3.new(1, 2, 1), cframe * CFrame.new(0.5, 1, 0), pants, Enum.Material.Fabric)
	-- obličej
	vxPart(model, "EyeLeft", Vector3.new(0.16, 0.2, 0.1), cframe * CFrame.new(-0.3, 4.98, -0.71), dark, Enum.Material.SmoothPlastic)
	vxPart(model, "EyeRight", Vector3.new(0.16, 0.2, 0.1), cframe * CFrame.new(0.3, 4.98, -0.71), dark, Enum.Material.SmoothPlastic)
	vxPart(model, "Mouth", Vector3.new(0.5, 0.1, 0.1), cframe * CFrame.new(0, 4.58, -0.69), Color3.fromRGB(160, 70, 70), Enum.Material.SmoothPlastic)
	-- vlasy a čepice
	vxPart(model, "Hair", Vector3.new(1.6, 0.55, 1.6), cframe * CFrame.new(0, 5.42, 0.04), hair, Enum.Material.Fabric, nil, Enum.PartType.Ball)
	vxPart(model, "CapBrim", Vector3.new(1.5, 0.14, 0.7), cframe * CFrame.new(0, 5.36, -1.02), shirt, Enum.Material.Fabric)

	local head = model:FindFirstChild("Head") :: Part
	local bill = Instance.new("BillboardGui")
	bill.Name = "VixelNameTag"
	bill.Size = UDim2.new(0, 220, 0, 58)
	bill.StudsOffset = Vector3.new(0, 1.9, 0)
	bill.AlwaysOnTop = true
	bill.MaxDistance = 70
	bill.Adornee = head
	bill.Parent = head
	local title = Instance.new("TextLabel")
	title.Size = UDim2.new(1, 0, 0, 30)
	title.BackgroundTransparency = 1
	title.Font = Enum.Font.GothamBold
	title.TextSize = 20
	title.TextStrokeTransparency = 0.3
	title.TextColor3 = Color3.fromRGB(245, 247, 252)
	title.Text = name
	title.Parent = bill
	local subtitle = Instance.new("TextLabel")
	subtitle.Size = UDim2.new(1, 0, 0, 24)
	subtitle.Position = UDim2.new(0, 0, 0, 30)
	subtitle.BackgroundTransparency = 1
	subtitle.Font = Enum.Font.GothamMedium
	subtitle.TextSize = 15
	subtitle.TextStrokeTransparency = 0.4
	subtitle.TextColor3 = Color3.fromRGB(0, 190, 255)
	subtitle.Text = roleText
	subtitle.Parent = bill

	local prompt = Instance.new("ProximityPrompt")
	prompt.Name = "ProximityPrompt"
	prompt.ActionText = "Talk (E)"
	prompt.ObjectText = name
	prompt.HoldDuration = 0
	prompt.KeyboardKeyCode = Enum.KeyCode.E
	prompt.MaxActivationDistance = 14
	prompt.RequiresLineOfSight = false
	prompt.Parent = torso

	local encoded = {}
	for i, line in ipairs(lines) do
		encoded[i] = string.format("%q", tostring(line))
	end
	local src = VIXEL_NPC_SCRIPT
	src = string.gsub(src, '"__NAME__"', function() return string.format("%q", name) end)
	src = string.gsub(src, '"__ROLE__"', function() return string.format("%q", roleText) end)
	src = string.gsub(src, "__LINES__", function() return table.concat(encoded, ", ") end)
	local npcScript = Instance.new("Script")
	npcScript.Name = "VixelNpcDialog"
	npcScript.Source = src
	npcScript.Parent = model
	return model
end

-- Svítící nápis na budově. cframe = střed tabule, text směřuje dopředu (-Z).
-- bgColor = barva tabule, textColor = barva písmen. Přidává Neon rámečky a PointLight.
function VixelLib.Sign(parent, cframe, text, bgColor, textColor)
	text = tostring(text or "SIGN")
	local boardCol = bgColor or Color3.fromRGB(18, 22, 30)
	local textCol = textColor or Color3.fromRGB(255, 214, 120)
	local w = math.clamp(#text * 2.4 + 2, 8, 34)
	local board = vxPart(parent, "Sign", Vector3.new(w, 5, 0.7), cframe, boardCol, Enum.Material.SmoothPlastic)
	local glow = Color3.fromRGB(
		math.clamp(math.floor(boardCol.R * 255 + 60), 0, 255),
		math.clamp(math.floor(boardCol.G * 255 + 60), 0, 255),
		math.clamp(math.floor(boardCol.B * 255 + 60), 0, 255)
	)
	vxPart(board, "SignGlowTop", Vector3.new(w + 0.5, 0.28, 1.0), cframe * CFrame.new(0, 2.55, 0), glow, Enum.Material.Neon)
	vxPart(board, "SignGlowBottom", Vector3.new(w + 0.5, 0.28, 1.0), cframe * CFrame.new(0, -2.55, 0), glow, Enum.Material.Neon)
	local gui = Instance.new("SurfaceGui")
	gui.Name = "SignGui"
	gui.Face = Enum.NormalId.Front
	gui.SizingMode = Enum.SurfaceGuiSizingMode.PixelsPerStud
	gui.PixelsPerStud = 40
	gui.LightInfluence = 0
	gui.Parent = board
	local label = Instance.new("TextLabel")
	label.Name = "SignText"
	label.Size = UDim2.fromScale(1, 1)
	label.BackgroundTransparency = 1
	label.Font = Enum.Font.GothamBold
	label.TextScaled = true
	label.Text = text
	label.TextColor3 = textCol
	label.TextStrokeTransparency = 0.2
	label.TextStrokeColor3 = Color3.fromRGB(10, 10, 14)
	label.Parent = gui
	local light = Instance.new("PointLight")
	light.Name = "SignLight"
	light.Color = textCol
	light.Brightness = 2
	light.Range = 22
	light.Parent = board
	return board
end

-- Římsa / korunní pás mezi patry: tenká deska přesahující obvod budovy.
-- cframe = střed římsy, width/depth = půdorys budovy (přesah se připočte sám).
function VixelLib.Trim(parent, cframe, width, depth, color)
	return vxPart(
		parent,
		"Trim",
		Vector3.new(width + 1.4, 0.6, depth + 1.4),
		cframe,
		color or Color3.fromRGB(214, 206, 192),
		Enum.Material.Concrete
	)
end

-- Balkon na fasádě: podlaha, boční i čelní zábradlí a sloupky. cframe = střed
-- podlahy balkonu (na úrovni podlaží), balkon vyčnívá směrem k -Z.
function VixelLib.Balcony(parent, cframe, width, depth, color)
	local col = color or Color3.fromRGB(210, 202, 188)
	local rail = Color3.fromRGB(72, 76, 86)
	local model = Instance.new("Model")
	model.Name = "Balcony"
	model.Parent = parent
	local depthZ = depth or 4
	local w = width or 10
	vxPart(model, "BalconyFloor", Vector3.new(w, 0.4, depthZ), cframe, col, Enum.Material.Concrete)
	local zFront = -depthZ / 2 + 0.15
	vxPart(model, "RailFront", Vector3.new(w, 0.22, 0.22), cframe * CFrame.new(0, 2.9, zFront), rail, Enum.Material.Metal)
	vxPart(model, "RailFrontLow", Vector3.new(w, 0.16, 0.16), cframe * CFrame.new(0, 0.9, zFront), rail, Enum.Material.Metal)
	for _, sx in ipairs({ -w / 2 + 0.15, w / 2 - 0.15 }) do
		vxPart(model, "RailSide", Vector3.new(0.22, 0.22, depthZ), cframe * CFrame.new(sx, 2.9, 0), rail, Enum.Material.Metal)
		vxPart(model, "RailSideLow", Vector3.new(0.16, 0.16, depthZ), cframe * CFrame.new(sx, 0.9, 0), rail, Enum.Material.Metal)
		vxPart(model, "BalconyPostA", Vector3.new(0.24, 3.0, 0.24), cframe * CFrame.new(sx, 1.6, zFront), rail, Enum.Material.Metal)
	end
	for i = 1, 3 do
		local px = -w / 2 + (w * i) / 4
		vxPart(model, "BalconyPost", Vector3.new(0.2, 2.6, 0.2), cframe * CFrame.new(px, 1.5, zFront), rail, Enum.Material.Metal)
	end
	return model
end

_G.Vixel = VixelLib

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

	_G.Vixel = VixelLib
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
