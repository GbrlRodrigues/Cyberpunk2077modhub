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

-- Igual ao try, mas anota o que não funcionou: o app mostra no review da sessão.
local problems = {}
local function probe(name, fn)
    local ok, r = pcall(fn)
    if ok then return r end
    if not problems[name] then problems[name] = tostring(r):sub(1, 200) end
    return nil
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
        if v[1] ~= nil then
            for i, x in ipairs(v) do out[i] = toJson(x) end
            return "[" .. table.concat(out, ",") .. "]"
        end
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
local live = { god = false, arcade = false, speed = 1, weather = "reset", cheats = {} }

-- Travas: barras do jogo que são completadas o tempo todo enquanto ligadas.
local POOLS = {
    ram = { "Memory" },
    stamina = { "Stamina" },
    heals = { "HealingItemsCharges" },
    grenades = { "GrenadesCharges" },
    cyberware = { "SandevistanCharge", "BerserkCharge", "OpticalCamoCharges", "ProjectileLauncherCharges" },
}
local CHEATS = { "ammo", "ram", "stamina", "heals", "grenades", "cyberware" }

local function setInfiniteAmmo(on)
    local im, flag = Game.GetInventoryManager(), gameEEquipmentManagerState.InfiniteAmmo
    if on and not im:HasEquipmentStateFlag(flag) then im:AddEquipmentStateFlag(flag) end
    if not on and im:HasEquipmentStateFlag(flag) then im:RemoveEquipmentStateFlag(flag) end
end

local function fillPools(player, names)
    local sys, id = Game.GetStatPoolsSystem(), player:GetEntityID()
    for _, n in ipairs(names) do
        local kind = gamedataStatPoolType[n]
        if sys:IsStatPoolAdded(id, kind) and sys:GetStatPoolValue(id, kind, true) < 99.9 then
            sys:RequestSettingStatPoolValue(id, kind, 100, player, true)
        end
    end
end

local function keepCheats(player)
    for name, on in pairs(live.cheats) do
        if on then
            probe("cheat:" .. name, function()
                if name == "ammo" then setInfiniteAmmo(true) else fillPools(player, POOLS[name]) end
            end)
        end
    end
end

-- Fliperama Trauma Drama: a ficha do jogador fica no banco de dados do jogo. O minigame a lê
-- ao começar a partida. Os valores originais são devolvidos ao desligar.
local arcadeOld = nil

local function setArcadeGod(on)
    if not on then
        for _, o in ipairs(arcadeOld or {}) do TweakDB:SetFlats(o.id, { maxHealth = o.health, invincibleTime = o.time }) end
        arcadeOld, live.arcade = nil, false
        return
    end
    if arcadeOld then return end
    local old = {}
    for _, rec in ipairs(TweakDB:GetRecords("gamedataShooterPlayerData_Record") or {}) do
        old[#old + 1] = { id = rec:GetID(), health = rec:MaxHealth(), time = rec:InvincibleTime() }
    end
    if #old == 0 then error("arcade", 0) end
    arcadeOld, live.arcade = old, true
    for _, o in ipairs(old) do
        if not TweakDB:SetFlats(o.id, { maxHealth = math.max(o.health, 8), invincibleTime = 99999.0 }) then
            setArcadeGod(false)
            error("arcade", 0)
        end
    end
end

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
        Game.GetStatPoolsSystem():RequestSettingStatPoolValue(p:GetEntityID(), gamedataStatPoolType.Health, 100, p, true)
    end,
    ammo = function() for _, a in ipairs(AMMO) do Game.AddToInventory(a, 200) end end,
    god = function(p, r)
        local gs, id = Game.GetGodModeSystem(), p:GetEntityID()
        if r.a == 1 then gs:AddGodMode(id, gameGodModeType.Invulnerable, "ModHub") else gs:RemoveGodMode(id, gameGodModeType.Invulnerable, "ModHub") end
        live.god = r.a == 1
    end,
    arcade = function(p, r) setArcadeGod(r.a == 1) end,
    cheat = function(p, r)
        local on = r.a == 1
        if r.s == "ammo" then setInfiniteAmmo(on)
        elseif POOLS[r.s] then if on then fillPools(p, POOLS[r.s]) end
        else error("acao", 0) end
        live.cheats[r.s] = on or nil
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
session = { id = now, elapsed = 0, played = 0, earned = 0, spent = 0, gift = 0, districts = {}, last = nil, gap = true,
    menu = 0, deaths = 0, kills = 0, headshots = 0, nonlethal = 0, bosses = 0, ways = {}, weapons = {}, factions = {},
    foot = 0, drive = 0, driveTime = 0, topSpeed = 0, vehicles = {}, quests = {}, minutes = {}, events = {}, ended = false }

-- ---- FPS: conta quadro a quadro, só jogando (menu, pausa e carregamento ficam de fora)
local frames = { pending = {}, n = 0, time = 0, hist = {}, ok = false, last = nil }
local minute = { n = 0, time = 0, kills = 0, played = 0, low = nil }
local BUCKET, BUCKETS = 0.00025, 1000 -- 0,25 ms cada, até 250 ms

local function commitFrames(active)
    local n, sum = #frames.pending, 0
    -- O segundo só vale se o jogador estava jogando no começo e no fim dele.
    if active and frames.ok and n > 0 then
        for _, dt in ipairs(frames.pending) do
            sum = sum + dt
            local b = math.min(BUCKETS, math.floor(dt / BUCKET) + 1)
            frames.hist[b] = (frames.hist[b] or 0) + 1
        end
        frames.n, frames.time = frames.n + n, frames.time + sum
        minute.n, minute.time = minute.n + n, minute.time + sum
        local fps = n / sum
        frames.last = fps
        if not minute.low or fps < minute.low then minute.low = fps end
    elseif not active then frames.last = nil end
    frames.ok, frames.pending = active, {}
end

-- Média do 1% de quadros mais lentos: mostra as quedas que a média esconde.
local function lowFps()
    if frames.n < 1000 then return nil end
    local left, n, sum = math.floor(frames.n / 100), 0, 0
    for b = BUCKETS, 1, -1 do
        local c = math.min(frames.hist[b] or 0, left - n)
        if c > 0 then n, sum = n + c, sum + c * (b - 0.5) * BUCKET end
        if n >= left then break end
    end
    return n / sum
end

local function addEvent(kind, name)
    if #session.events < 400 then
        session.events[#session.events + 1] = { t = math.floor(session.played), k = kind, n = name }
    end
end

local function closeMinute(dt, district)
    minute.played = minute.played + dt
    if minute.played < 60 then return end
    local m = session.minutes
    if #m < 1440 then
        m[#m + 1] = { t = math.floor(session.played), f = minute.time > 5 and minute.n / minute.time or 0, l = minute.low or 0, k = minute.kills, d = district or "" }
    end
    minute = { n = 0, time = 0, kills = 0, played = 0, low = nil }
end

-- ---- inimigos: usa o registro que o próprio jogo faz para as conquistas
local function text(cname)
    local s = try(function() return Game.GetLocalizedTextByKey(cname) end, "")
    return s
end

local function bump(t, k)
    if k and k ~= "" then t[k] = (t[k] or 0) + 1 end
end

local function onDowned(request)
    -- Derrubar e depois finalizar o mesmo inimigo gera dois registros: vale o primeiro.
    if request.isDownedRecorded then return end
    local entry = request.damageEntry
    local attack = entry.hitEvent.attackData
    local who = attack:GetInstigator()
    if not who or not who:IsPlayer() then return end
    local s = session
    s.kills, minute.kills = s.kills + 1, minute.kills + 1
    if try(function() return request.eventType == EDownedType.Unconscious end, false) then s.nonlethal = s.nonlethal + 1 end
    if try(function() return attack:HasFlag(hitFlag.Headshot) end, false) then s.headshots = s.headshots + 1 end
    local kind = try(function() return attack:GetAttackType().value end, "")
    local way = "gun"
    if kind == "Hack" or try(function() return attack:HasFlag(hitFlag.QuickHack) end, false) then way = "hack"
    elseif kind:find("Melee") or kind:find("Whip") then way = "melee"
    elseif kind == "Thrown" then way = "thrown"
    elseif kind == "Explosion" or kind == "PressureWave" then way = "explosion" end
    bump(s.ways, way)
    if way ~= "hack" then
        bump(s.weapons, try(function()
            local id = ItemID.GetTDBID(attack:GetWeapon():GetItemID())
            return text(GetSingleton("gamedataTweakDBInterface"):GetItemRecord(id):DisplayName())
        end, nil))
    end
    bump(s.factions, try(function() return text(entry.target:GetRecord():Affiliation():LocalizedName()) end, nil))
    if try(function() return entry.target:IsBoss() end, false) then
        s.bosses = s.bosses + 1
        addEvent("boss", try(function() return entry.target:GetDisplayName() end, ""))
    end
end

-- ---- missões: compara a lista de concluídas do diário
local known, questWait = nil, 0

local function readQuests()
    local filter = (gameJournalRequestStateFilter or JournalRequestStateFilter).new()
    filter.succeeded = true
    local ctx = (gameJournalRequestContext or JournalRequestContext).new()
    ctx.stateFilter = filter
    local jm = Game.GetJournalManager()
    local out = {}
    for _, q in ipairs(jm:GetQuests(ctx) or {}) do out[tostring(jm:GetEntryHash(q))] = q end
    return out, jm
end

local function checkQuests(dt)
    questWait = questWait - dt
    if questWait > 0 then return end
    questWait = 10
    probe("missions", function()
        local list, jm = readQuests()
        local fresh = {}
        if known then
            for h, q in pairs(list) do if not known[h] then fresh[#fresh + 1] = { h = h, q = q } end end
        end
        known = {}
        for h in pairs(list) do known[h] = true end
        -- Muitas de uma vez é o diário acabando de carregar, não o jogador.
        if #fresh > 5 then return end
        for _, x in ipairs(fresh) do
            local title = Game.GetLocalizedText(x.q:GetTitle(jm))
            local seen = false
            for _, done in ipairs(session.quests) do if done.h == x.h then seen = true end end
            if not seen and title ~= "" then
                session.quests[#session.quests + 1] = { h = x.h, n = title, k = try(function() return x.q:GetType().value end, ""), t = math.floor(session.played) }
            end
        end
    end)
end

-- ---- deslocamento
local lastPos = nil

local function travel(player, dt)
    local pos = player:GetWorldPosition()
    local car = player:GetMountedVehicle()
    local p = { x = pos.x, y = pos.y, z = pos.z }
    if lastPos then
        local d = math.sqrt((p.x - lastPos.x) ^ 2 + (p.y - lastPos.y) ^ 2 + (p.z - lastPos.z) ^ 2)
        -- Mais de 120 m/s é viagem rápida ou teleporte.
        if d / dt < 120 then
            if car then session.drive = session.drive + d else session.foot = session.foot + d end
        end
    end
    lastPos = p
    if car then
        session.driveTime = session.driveTime + dt
        session.topSpeed = math.max(session.topSpeed, math.abs(try(function() return car:GetCurrentSpeed() end, 0)))
        local name = try(function() return car:GetDisplayName() end, "")
        if name ~= "" then session.vehicles[name] = (session.vehicles[name] or 0) + dt end
    end
end

local function isPaused()
    if ModHub.open then return true end
    if try(function() return GetSingleton("inkMenuScenario"):GetSystemRequestsHandler():IsGamePaused() end, false) then return true end
    return try(function()
        local defs = Game.GetAllBlackboardDefs()
        return Game.GetBlackboardSystem():Get(defs.UI_System):GetBool(defs.UI_System.IsInMenu)
    end, false)
end

local function sample(player, dt)
    local money, level, cred = getMoney(player), getStat(player, "Level"), getStat(player, "StreetCred")
    local s = session
    if s.gap then
        -- Entrou num save (ou trocou de save): recomeça a comparação daqui.
        s.last, s.levelBase, s.credBase, s.gap, s.gift = money, level, cred, false, 0
        s.levelSum, s.credSum = s.levels or 0, s.creds or 0
        known, questWait, lastPos, s.lastLevel = nil, 5, nil, level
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
    if level and s.lastLevel and level > s.lastLevel then addEvent("level", tostring(level)) end
    s.lastLevel = level or s.lastLevel
    s.played = s.played + dt
    local paused = isPaused()
    commitFrames(not paused)
    if paused then s.menu, lastPos = s.menu + dt, nil else probe("travel", function() travel(player, dt) end) end
    checkQuests(dt)
    local d = getDistrict()
    s.district = d
    if d and d.main and d.main ~= "" then s.districts[d.main] = (s.districts[d.main] or 0) + dt end
    closeMinute(dt, d and d.main)
end

local function writeSession()
    local s = session
    if s.played < 1 or s.id == 0 then return end
    writeFile("session-" .. s.id .. ".json", toJson({
        id = s.id, elapsed = s.elapsed, played = s.played, earned = s.earned, spent = s.spent,
        levels = s.levels or 0, creds = s.creds or 0, level = s.level, streetCred = s.cred, money = s.money, districts = s.districts,
        v = 2, ended = s.ended, menu = s.menu, deaths = s.deaths, kills = s.kills, headshots = s.headshots, nonlethal = s.nonlethal, bosses = s.bosses,
        ways = s.ways, weapons = s.weapons, factions = s.factions, foot = s.foot, drive = s.drive, driveTime = s.driveTime, topSpeed = s.topSpeed,
        vehicles = s.vehicles, quests = s.quests, minutes = s.minutes, events = s.events, problems = problems,
        fps = frames.time > 5 and frames.n / frames.time or nil, fpsLow = lowFps(), fpsTime = frames.time,
    }))
end

local function writeState(player)
    local st = { playing = player ~= nil, god = live.god, arcade = live.arcade, speed = live.speed, weather = live.weather, ack = ack, cheats = live.cheats, fps = player and frames.last or nil }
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
    frames.pending[#frames.pending + 1] = dt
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
        if next(live.cheats) then
            local p = inGame()
            if p then keepCheats(p) end
        end
    end
    if second >= 1 or force then
        force = false
        local player = inGame()
        if player then sample(player, second) else
            session.gap = true
            commitFrames(false)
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
    try(function() setArcadeGod(false) end)
    session.ended = true
    writeSession()
end)

-- ---------------------------------------------------------------- janela

local ui = { hour = 12, minute = 0, amount = 10000, speed = 100 }

local function act(name, r)
    r = r or {}
    r.action = name
    local ok, msg = perform(r)
    if msg == "nosave" then msg = label("nosave", "Carregue um save primeiro.")
    elseif msg == "codeware" then msg = label("codeware", "O clima precisa do mod Codeware.")
    elseif msg == "arcade" then msg = label("noarcade", "Não consegui alterar o fliperama nesta versão do jogo.") end
    ModHub.last = ok and "OK" or tostring(msg)
end

local function drawMenu()
    ImGui.Text(label("time", "Hora"))
    ui.hour = ImGui.SliderInt("h##hora", ui.hour, 0, 23)
    ui.minute = ImGui.SliderInt("min##minuto", ui.minute, 0, 59)
    ImGui.SameLine()
    if ImGui.Button(label("apply", "Aplicar") .. "##t") then act("time", { a = ui.hour, b = ui.minute }) end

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
    local arcade, flipped = ImGui.Checkbox(label("arcade", "Modo deus no fliperama Trauma Drama"), live.arcade)
    if flipped then act("arcade", { a = arcade and 1 or 0 }) end
    ImGui.Separator()
    ImGui.Text(label("locks", "Sem acabar"))
    for i, name in ipairs(CHEATS) do
        local value, pressed = ImGui.Checkbox(label("lock_" .. name, name) .. "##lock", live.cheats[name] == true)
        if pressed then act("cheat", { s = name, a = value and 1 or 0 }) end
        if i % 2 == 1 then ImGui.SameLine(200) end
    end
    ImGui.Separator()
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
    probe("enemies", function()
        Observe("DataTrackingSystem", "OnNPCKillDataTrackingRequest", function(_, request)
            probe("enemies", function() onDowned(request) end)
        end)
    end)
    probe("deaths", function()
        Observe("PlayerPuppet", "OnDeath", function()
            session.deaths = session.deaths + 1
            addEvent("death")
        end)
    end)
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
