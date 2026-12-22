-- ModHub Companion
-- Instalado e atualizado automaticamente pelo Cyberpunk 2077 ModHub.
-- Mostra, no menu do CET, os comandos e atalhos dos seus mods ativos.
-- Os dados vêm de data.lua, gerado pelo app (não edite: ele é reescrito).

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
    print("[ModHub] Companion carregado.")
end)

registerForEvent("onOverlayOpen", function()
    ModHub.open = true
    loadData()
end)

registerForEvent("onOverlayClose", function()
    ModHub.open = false
end)

registerForEvent("onDraw", function()
    if not ModHub.open then return end
    local d = ModHub.data
    ImGui.SetNextWindowSize(460, 560, ImGuiCond.FirstUseEver)
    if ImGui.Begin("ModHub", true) then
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
        if ModHub.last ~= "" then
            ImGui.Separator()
            ImGui.TextWrapped(ModHub.last)
        end
    end
    ImGui.End()
end)

return ModHub
