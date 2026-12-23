-- ModHub Companion
-- Instalado e atualizado automaticamente pelo Cyberpunk 2077 ModHub.
-- Mostra, no menu do CET, o mod menu e os comandos dos seus mods ativos.
-- Conversa com o app por arquivos nesta mesma pasta:
--   data.lua            app -> jogo: comandos dos mods e textos
--   inbox.lua           app -> jogo: pedidos do mod menu
--   state.json          jogo -> app: estado atual e resposta dos pedidos
--   session-<id>.json   jogo -> app: resumo da sessão

local ModHub = { data = { mods = {} }, open = false, search = "", last = "" }
local compile = loadstring or load -- o CET usa LuaJIT (Lua 5.1)

local function loadData()
    local f = io.open("data.lua", "r")
    if not f then return end
    local text = f:read("*a")
    f:close()
    local chunk = compile(text)
    if not chunk then return end
    local ok, result = pcall(chunk)
    if ok and type(result) == "table" then ModHub.data = result end
end

local function run(code)
    local chunk, err = compile(code)
    if not chunk then
        ModHub.last = "Erro: " .. tostring(err)
        print("[ModHub] " .. tostring(err))
        return
    end
    local ok, e = pcall(chunk)
    if ok then
        ModHub.last = "OK: " .. code
    else
        ModHub.last = "Erro: " .. tostring(e)
        print("[ModHub] " .. tostring(e))
    end
end

local function label(key, default)
    local l = ModHub.data.labels
    return l and l[key] or default
end

-- ---------------------------------------------------------------- utilidades

-- Executa sem nunca derrubar o jogo: em erro, devolve o valor padrão.
local function try(fn, default)
    local ok, r = pcall(fn)
    if ok and r ~= nil then return r end
    return default
end

local function jsonStr(v)
    v = tostring(v):gsub('[%c"\\]', function(c) return string.format("\\u%04x", string.byte(c)) end)
    return '"' .. v .. '"'
end

local function toJson(v)
    local tv = type(v)
    if tv == "number" then
        if v ~= v or v == math.huge or v == -math.huge then return "null" end
        return (string.format("%.3f", v):gsub("%.?0+$", ""))
    elseif tv == "boolean" then return tostring(v)
    elseif tv == "string" then return jsonStr(v)
    elseif tv == "table" then
        local out = {}
        for k, x in pairs(v) do out[#out + 1] = jsonStr(k) .. ":" .. toJson(x) end
        return "{" .. table.concat(out, ",") .. "}"
    end
    return "null"
end

local function writeFile(name, text)
    local f = io.open(name, "w")
    if not f then return end
    f:write(text)
    f:close()
end

-- ---------------------------------------------------------------- leitura do jogo

local function inGame()
    if try(function() return GetSingleton("inkMenuScenario"):GetSystemRequestsHandler():IsPreGame() end, false) then return nil end
    return try(function() return Game.GetPlayer() end, nil)
end

local function getMoney(player)
    return try(function() return Game.GetTransactionSystem():GetItemQuantity(player, MarketSystem.Money()) end, nil)
end

local function getStat(player, name)
    return try(function() return math.floor(Game.GetStatsSystem():GetStatValue(player:GetEntityID(), name) + 0.5) end, nil)
end

-- Distrito e, se houver, o bairro.
local function getDistrict()
    return try(function()
        local dm = Game.GetScriptableSystemsContainer():Get("PreventionSystem").districtManager
        local rec = GetSingleton("gamedataTweakDBInterface"):GetDistrictRecord(dm:GetCurrentDistrict():GetDistrictID())
        local sub, main = Game.GetLocalizedText(rec:LocalizedName()), nil
        while rec do
            main = Game.GetLocalizedText(rec:LocalizedName())
            rec = rec:ParentDistrict()
        end
        return { main = main, sub = sub }
    end, nil)
end

-- ---------------------------------------------------------------- ações do mod menu

local session -- definida mais abaixo
local WEATHER = { "24h_weather_sunny", "24h_weather_light_clouds", "24h_weather_cloudy", "24h_weather_heavy_clouds", "24h_weather_fog",
    "24h_weather_rain", "24h_weather_toxic_rain", "24h_weather_pollution", "24h_weather_sandstorm" }
local AMMO = { "Ammo.HandgunAmmo", "Ammo.RifleAmmo", "Ammo.ShotgunAmmo", "Ammo.SniperRifleAmmo" }
local live = { god = false, speed = 1, weather = "reset" }

local function devPoints(n, kind)
    PlayerDevelopmentSystem.GetInstance(Game.GetPlayer()):GetDevelopmentData(Game.GetPlayer()):AddDevelopmentPoints(n, kind)
end

local actions = {
    time = function(p, r) Game.GetTimeSystem():SetGameTimeByHMS(r.a, r.b or 0, 0) end,
    weather = function(p, r)
        local ws = Game.GetWeatherSystem()
        if not ws then error("codeware") end
        if r.s == "reset" then ws:ResetWeather(true) else ws:SetWeather(r.s, 10.0, 5) end
        live.weather = r.s
    end,
    speed = function(p, r)
        local ts = Game.GetTimeSystem()
        ts:SetIgnoreTimeDilationOnLocalPlayerZero(r.a ~= 1)
        if r.a == 1 then ts:UnsetTimeDilation("consoleCommand") else ts:SetTimeDilation("consoleCommand", r.a) end
        live.speed = r.a
    end,
    money = function(p, r)
        Game.AddToInventory("Items.money", r.a)
        session.gift = session.gift + r.a -- não conta como dinheiro ganho jogando
    end,
    heal = function(p)
        Game.GetStatPoolsSystem():RequestSettingStatPoolValue(p:GetEntityID(), gamedataStatPoolType.Health, 100, p)
    end,
    ammo = function() for _, a in ipairs(AMMO) do Game.AddToInventory(a, 200) end end,
    god = function(p, r)
        local gs, id = Game.GetGodModeSystem(), p:GetEntityID()
        if r.a == 1 then gs:AddGodMode(id, gameGodModeType.Invulnerable, "ModHub") else gs:RemoveGodMode(id, gameGodModeType.Invulnerable, "ModHub") end
        live.god = r.a == 1
    end,
    wanted = function() Game.GetScriptableSystemsContainer():Get("PreventionSystem"):ChangeHeatStage(EPreventionHeatStage.Heat_0, "") end,
    level = function(p, r) Game.SetLevel("Level", r.a, 1) end,
    streetcred = function(p, r) Game.SetLevel("StreetCred", r.a, 1) end,
    attributes = function(p, r) devPoints(r.a, gamedataDevelopmentPointType.Attribute) end,
    perks = function(p, r) devPoints(r.a, gamedataDevelopmentPointType.Primary) end,
    vehicles = function() Game.GetVehicleSystem():EnableAllPlayerVehicles() end,
    summon = function(p, r)
        Game.GetVehicleSystem():SpawnActivePlayerVehicle(r.s == "bike" and gamedataVehicleType.Bike or gamedataVehicleType.Car)
    end,
    teleport = function(p, r) Game.GetTeleportationFacility():Teleport(p, Vector4.new(r.a, r.b, r.c, 1), EulerAngles.new(0, 0, r.d or 0)) end,
    run = function(p, r)
        local chunk, err = compile(r.s)
        if not chunk then error(err, 0) end
        chunk()
    end,
}

local function perform(r)
    local fn = actions[r.action]
    if not fn then return false, "acao" end
    local player = inGame()
    if not player then return false, "nosave" end
    local ok, err = pcall(fn, player, r)
    if ok then return true, "" end
    err = tostring(err)
    print("[ModHub] " .. r.action .. ": " .. err)
    if r.action == "weather" then err = "codeware" end
    return false, err
end

-- ---------------------------------------------------------------- pedidos do app

local lastId, ack = 0, nil

local function readInbox()
    local f = io.open("inbox.lua", "r")
    if not f then return {} end
    local text = f:read("*a")
    f:close()
    local chunk = text and compile(text)
    local ok, list = pcall(chunk or function() return {} end)
    return ok and type(list) == "table" and list or {}
end

-- ---------------------------------------------------------------- sessão

local now = try(function() return os.time() end, 0)
session = { id = now, elapsed = 0, played = 0, earned = 0, spent = 0, gift = 0, districts = {}, last = nil, gap = true }

local function sample(player, dt)
    local money, level, cred = getMoney(player), getStat(player, "Level"), getStat(player, "StreetCred")
    local s = session
    if s.gap then
        -- Entrou num save (ou trocou de save): recomeça a comparação daqui.
        s.last, s.levelBase, s.credBase, s.gap, s.gift = money, level, cred, false, 0
        s.levelSum, s.credSum = s.levels or 0, s.creds or 0
    end
    if money and s.last then
        local diff = money - s.last - s.gift
        if diff > 0 then s.earned = s.earned + diff elseif diff < 0 then s.spent = s.spent - diff end
    end
    s.gift = 0
    if money then s.last = money end
    if level and s.levelBase then s.levels = s.levelSum + math.max(0, level - s.levelBase) end
    if cred and s.credBase then s.creds = s.credSum + math.max(0, cred - s.credBase) end
    s.money, s.level, s.cred = money, level, cred
    s.played = s.played + dt
    local d = getDistrict()
    s.district = d
    if d and d.main and d.main ~= "" then s.districts[d.main] = (s.districts[d.main] or 0) + dt end
end

local function writeSession()
    local s = session
    if s.played < 1 or s.id == 0 then return end
    writeFile("session-" .. s.id .. ".json", toJson({
        id = s.id, elapsed = s.elapsed, played = s.played, earned = s.earned, spent = s.spent,
        levels = s.levels or 0, creds = s.creds or 0, level = s.level, streetCred = s.cred, money = s.money, districts = s.districts,
    }))
end

local function writeState(player)
    local st = { playing = player ~= nil, god = live.god, speed = live.speed, weather = live.weather, ack = ack }
    st.codeware = try(function() return Game.GetWeatherSystem() ~= nil end, false)
    if player then
        local s = session
        st.money, st.level, st.streetCred = s.money, s.level, s.cred
        st.district = s.district and s.district.main
        st.area = s.district and s.district.sub
        try(function()
            local t = Game.GetTimeSystem():GetGameTime()
            st.hour, st.minute = t:Hours(t), t:Minutes(t)
        end)
        try(function()
            local pos = player:GetWorldPosition()
            st.x, st.y, st.z = pos.x, pos.y, pos.z
            st.yaw = player:GetWorldOrientation():ToEulerAngles().yaw
        end)
    end
    writeFile("state.json", toJson(st))
end

local tick, second, save, force = 0, 0, 0, false

registerForEvent("onUpdate", function(dt)
    session.elapsed = session.elapsed + dt
    tick, second, save = tick + dt, second + dt, save + dt
    if tick >= 0.25 then
        tick = 0
        for _, r in ipairs(readInbox()) do
            if type(r.id) == "number" and r.id > lastId then
                lastId = r.id
                local ok, msg = perform(r)
                ack = { id = tostring(r.id), ok = ok, msg = msg }
                force = true
            end
        end
    end
    if second >= 1 or force then
        force = false
        local player = inGame()
        if player then sample(player, second) else
            session.gap = true
            live.god, live.speed, live.weather = false, 1, "reset"
        end
        second = 0
        writeState(player)
    end
    if save >= 10 then
        save = 0
        writeSession()
    end
end)

registerForEvent("onShutdown", function()
    writeSession()
end)

-- ---------------------------------------------------------------- janela

local ui = { hour = 12, amount = 10000, speed = 100 }

local function act(name, r)
    r = r or {}
    r.action = name
    local ok, msg = perform(r)
    if msg == "nosave" then msg = label("nosave", "Carregue um save primeiro.")
    elseif msg == "codeware" then msg = label("codeware", "O clima precisa do mod Codeware.") end
    ModHub.last = ok and "OK" or tostring(msg)
end

local function drawMenu()
    ImGui.Text(label("time", "Hora"))
    ui.hour = ImGui.SliderInt("##hora", ui.hour, 0, 23)
    ImGui.SameLine()
    if ImGui.Button(label("apply", "Aplicar") .. "##t") then act("time", { a = ui.hour }) end

    ImGui.Text(label("weather", "Clima"))
    if ImGui.Button(label("reset", "Automático")) then act("weather", { s = "reset" }) end
    for i, w in ipairs(WEATHER) do
        if i % 3 ~= 0 then ImGui.SameLine() end
        if ImGui.Button(label(w, w) .. "##w" .. i) then act("weather", { s = w }) end
    end

    ImGui.Text(label("speed", "Velocidade do tempo") .. " (%)")
    ui.speed = ImGui.SliderInt("##vel", ui.speed, 10, 100)
    ImGui.SameLine()
    if ImGui.Button(label("apply", "Aplicar") .. "##v") then act("speed", { a = ui.speed / 100 }) end

    ImGui.Separator()
    ui.amount = ImGui.InputInt(label("money", "Dinheiro"), ui.amount)
    if ImGui.Button(label("give", "Adicionar") .. "##m") and ui.amount > 0 then act("money", { a = ui.amount }) end
    ImGui.Separator()
    if ImGui.Button(label("heal", "Curar")) then act("heal") end
    ImGui.SameLine()
    if ImGui.Button(label("ammo", "Munição")) then act("ammo") end
    ImGui.SameLine()
    if ImGui.Button(label("wanted", "Limpar procura")) then act("wanted") end
    if ImGui.Button((live.god and label("godoff", "Desligar modo deus") or label("godon", "Ligar modo deus"))) then act("god", { a = live.god and 0 or 1 }) end
    if ImGui.Button(label("car", "Chamar carro")) then act("summon", { s = "car" }) end
    ImGui.SameLine()
    if ImGui.Button(label("bike", "Chamar moto")) then act("summon", { s = "bike" }) end
end

local function matches(mod, q)
    if q == "" then return true end
    q = string.lower(q)
    if string.find(string.lower(mod.name), q, 1, true) then return true end
    for _, c in ipairs(mod.console or {}) do
        if string.find(string.lower(c.code .. " " .. (c.desc or "")), q, 1, true) then return true end
    end
    for _, h in ipairs(mod.hotkeys or {}) do
        if string.find(string.lower(h.keys .. " " .. (h.desc or "")), q, 1, true) then return true end
    end
    return false
end

registerForEvent("onInit", function()
    loadData()
    -- Pedidos feitos antes do jogo abrir não são repetidos.
    for _, r in ipairs(readInbox()) do if type(r.id) == "number" and r.id > lastId then lastId = r.id end end
    print("[ModHub] Companion carregado.")
end)

registerForEvent("onOverlayOpen", function()
    ModHub.open = true
    loadData()
end)

registerForEvent("onOverlayClose", function()
    ModHub.open = false
end)

local function drawCommands(d)
    ModHub.search = ImGui.InputText(d.labels and d.labels.search or "Buscar", ModHub.search, 100)
    ImGui.Separator()
    if #d.mods == 0 then
        ImGui.TextWrapped(d.labels and d.labels.empty or "Nenhum comando salvo ainda.")
    end
    for mi, mod in ipairs(d.mods) do
        if matches(mod, ModHub.search) then
            if ImGui.CollapsingHeader(mod.name .. "##m" .. mi, ModHub.search ~= "" and ImGuiTreeNodeFlags.DefaultOpen or 0) then
                for hi, h in ipairs(mod.hotkeys or {}) do
                    ImGui.TextColored(1, 0.95, 0.2, 1, "[" .. h.keys .. "]")
                    ImGui.SameLine()
                    ImGui.TextWrapped(h.desc or "")
                end
                for ci, c in ipairs(mod.console or {}) do
                    if ImGui.Button((d.labels and d.labels.run or "Executar") .. "##c" .. mi .. "_" .. ci) then run(c.code) end
                    ImGui.SameLine()
                    if c.desc and c.desc ~= "" then
                        ImGui.TextWrapped(c.desc)
                    else
                        ImGui.TextWrapped(c.code)
                    end
                end
                if mod.notes and mod.notes ~= "" then
                    ImGui.Spacing()
                    ImGui.TextDisabled(mod.notes)
                end
                ImGui.Spacing()
            end
        end
    end
end

registerForEvent("onDraw", function()
    if not ModHub.open then return end
    ImGui.SetNextWindowSize(460, 560, ImGuiCond.FirstUseEver)
    if ImGui.Begin("ModHub", true) then
        if ImGui.BeginTabBar("modhub") then
            if ImGui.BeginTabItem(label("tabMenu", "Mod menu")) then
                drawMenu()
                ImGui.EndTabItem()
            end
            if ImGui.BeginTabItem(label("tabCommands", "Comandos")) then
                drawCommands(ModHub.data)
                ImGui.EndTabItem()
            end
            ImGui.EndTabBar()
        end
        if ModHub.last ~= "" then
            ImGui.Separator()
            ImGui.TextWrapped(ModHub.last)
        end
    end
    ImGui.End()
end)

return ModHub
