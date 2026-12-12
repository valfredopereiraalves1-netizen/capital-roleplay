-- METRÓPOLE ROLEPLAY | KILL LOGS
-- Coloque este Script em ServerScriptService.
-- Ative Allow HTTP Requests nas configurações da experiência.
-- Cadastre a Secret METROPOLE_KILL_LOG_SECRET no Creator Dashboard.
-- Substitua a URL pelo domínio público do BOT METRÓPOLE na FadeHost.

local Players = game:GetService("Players")
local HttpService = game:GetService("HttpService")

local API_URL = "https://COLOQUE-AQUI-O-DOMINIO-DA-FADEHOST/api/roblox/kill"
local API_SECRET = HttpService:GetSecret("METROPOLE_KILL_LOG_SECRET")

local function getCreator(humanoid)
    local tag = humanoid:FindFirstChild("creator")
    if tag and tag:IsA("ObjectValue") and tag.Value and tag.Value:IsA("Player") then
        return tag.Value
    end
    return nil
end

local function connectCharacter(victim, character)
    local humanoid = character:WaitForChild("Humanoid", 15)
    if not humanoid then return end
    local alreadySent = false

    humanoid.Died:Connect(function()
        if alreadySent then return end
        alreadySent = true
        local killer = getCreator(humanoid)
        local payload = {
            killerName = killer and killer.Name or "Ambiente / não identificado",
            killerUserId = killer and tostring(killer.UserId) or "",
            victimName = victim.Name,
            victimUserId = tostring(victim.UserId),
            placeId = tostring(game.PlaceId),
            jobId = game.JobId,
        }

        task.spawn(function()
            local ok, result = pcall(function()
                return HttpService:RequestAsync({
                    Url = API_URL,
                    Method = "POST",
                    Headers = {
                        ["Content-Type"] = "application/json",
                        ["Authorization"] = API_SECRET,
                    },
                    Body = HttpService:JSONEncode(payload),
                })
            end)
            if not ok then
                warn("[METRÓPOLE KILL LOGS] Falha no envio:", result)
            elseif not result.Success then
                warn("[METRÓPOLE KILL LOGS] API respondeu:", result.StatusCode, result.Body)
            end
        end)
    end)
end

local function connectPlayer(player)
    player.CharacterAdded:Connect(function(character)
        connectCharacter(player, character)
    end)
    if player.Character then connectCharacter(player, player.Character) end
end

Players.PlayerAdded:Connect(connectPlayer)
for _, player in ipairs(Players:GetPlayers()) do connectPlayer(player) end
print("[METRÓPOLE KILL LOGS] Script carregado.")
