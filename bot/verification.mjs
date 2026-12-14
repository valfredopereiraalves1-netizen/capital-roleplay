import express from "express";
import session from "express-session";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, ContainerBuilder,
  MessageFlags, PermissionsBitField, SeparatorBuilder, TextDisplayBuilder,
  StringSelectMenuBuilder, RoleSelectMenuBuilder, ChannelSelectMenuBuilder,
  SlashCommandBuilder
} from "discord.js";

const required = ["DISCORD_CLIENT_ID", "DISCORD_CLIENT_SECRET", "SESSION_SECRET"];
const missing = required.filter((key) => !process.env[key]);
const GUILD_ID = process.env.DISCORD_GUILD_ID || process.env.GUILD_ID || "1553568779282419764";
const BOT_TOKEN = process.env.DISCORD_BOT_TOKEN || process.env.DISCORD_TOKEN || process.env.BOT_TOKEN;
const BASE = String(process.env.BASE_URL || "").replace(/\/$/, "");
const configurationMissing = [...missing, ...(!GUILD_ID ? ["DISCORD_GUILD_ID ou GUILD_ID"] : []),
  ...(!BASE ? ["BASE_URL"] : []),
  ...(!BOT_TOKEN ? ["DISCORD_BOT_TOKEN (ou DISCORD_TOKEN/BOT_TOKEN)"] : []),
  ...(BASE && !BASE.startsWith("https://") && !BASE.startsWith("http://localhost") ? ["BASE_URL HTTPS"] : [])];
const redirect = BASE + "/auth/callback";
const settingsPath = path.join(path.dirname(new URL(import.meta.url).pathname), "verification-settings.json");
const readSettings = () => {
  try { return JSON.parse(fs.readFileSync(settingsPath, "utf8")); }
  catch { return { roleId: null, logChannelId: null, verifyChannelId: null }; }
};
const saveSettings = (value) => fs.writeFileSync(settingsPath, JSON.stringify(value, null, 2));
const api = async (route, options = {}) => {
  const response = await fetch("https://discord.com/api/v10" + route, options);
  let data = {};
  try { data = await response.json(); } catch {}
  return { ok: response.ok, status: response.status, data };
};
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.urlencoded({ extended: false, limit: "10kb" }));
app.use(session({
  name: "metropole.verify.sid", secret: process.env.SESSION_SECRET,
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: BASE.startsWith("https://"), maxAge: 10 * 60 * 1000 }
}));
const page = (title, body) => '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#071426"><title>' +
  escapeHtml(title) + ' · METRÓPOLE</title><style>*{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(ellipse at 80% 0%,#123d70 0,transparent 45%),#071426;color:#f4f8ff;font:16px system-ui,sans-serif}.wrap{width:min(920px,calc(100% - 32px));margin:auto}.top{padding:28px 0;font-weight:900;letter-spacing:1px}.top span,h1 em{color:#55aaff;font-style:normal}.card{margin:8vh auto 30px;max-width:690px;padding:clamp(24px,5vw,42px);border:1px solid #24466a;border-radius:22px;background:#0e2036;box-shadow:0 24px 80px #0005}h1{font-size:clamp(30px,6vw,48px);line-height:1.08;margin:16px 0}p{color:#c2d3e8;line-height:1.7}.eyebrow{color:#69b5ff;font-size:12px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase}.btn{display:inline-flex;align-items:center;justify-content:center;margin:14px 10px 0 0;padding:14px 20px;border-radius:11px;background:#1677d2;color:white;text-decoration:none;font-weight:800;min-height:48px}.secondary{background:#19334f;border:1px solid #315577}.muted{font-size:12px;color:#8fa9c5}.foot{padding:20px 0;color:#8fa9c5;font-size:12px;border-top:1px solid #1d3854}@media(max-width:600px){.card{margin-top:5vh}}</style></head><body><div class="wrap"><header class="top">METRÓPOLE <span>ROLEPLAY</span></header><main class="card"><div class="eyebrow">Verificação oficial do servidor</div><h1>' +
  escapeHtml(title) + '</h1>' + body + '<p class="muted">A autorização é feita pelo Discord. Nunca informe sua senha ou token pessoal.</p></main><footer class="foot wrap">METRÓPOLE ROLEPLAY · Central de verificação</footer></div></body></html>';

const command = new SlashCommandBuilder()
  .setName("panel")
  .setDescription("Configurar a verificação OAuth2 da Metrópole")
  .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator);

function panelReply(content) {
  return {
    components: [new ContainerBuilder()
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(content))
      .addSeparatorComponents(new SeparatorBuilder())
      .addActionRowComponents(new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder().setCustomId("metropole-verify:menu")
          .setPlaceholder("Configurar verificação")
          .addOptions(
            { label: "Definir cargo Verificado", value: "role", emoji: "✅" },
            { label: "Definir canal de logs", value: "logs", emoji: "📋" },
            { label: "Publicar painel", value: "publish", emoji: "🛡️" },
            { label: "Ver configurações", value: "view", emoji: "⚙️" }
          )
      ))],
    flags: MessageFlags.IsComponentsV2, ephemeral: true
  };
}
function maskedIp(value) {
  const ip = String(value || "");
  if (!ip) return "Não identificado";
  if (ip.includes(":")) return "IPv6 (ocultado)";
  return ip.replace(/\.\d+$/, ".xxx");
}

export function initVerification(client) {
  if (configurationMissing.length) {
    console.warn("[METROPOLE OAUTH2] Sistema aguardando configuração:", configurationMissing.join(", "));
    client.on("interactionCreate", async (interaction) => {
      if (interaction.isChatInputCommand() && interaction.commandName === "panel" &&
          interaction.guildId === GUILD_ID) {
        await interaction.reply({
          content: "A verificação OAuth2 ainda não está configurada. Defina estas variáveis na hospedagem: " +
            configurationMissing.join(", ") + ". Os demais sistemas do bot continuam funcionando.",
          ephemeral: true
        }).catch(() => {});
      }
    });
    return { command, handles: () => false, handle: () => {} };
  }
  app.get("/", (req, res) => res.send(page("Entre na comunidade com segurança.", 
    '<p>Autorize sua conta Discord para concluir a verificação e receber o cargo configurado pela administração.</p><a class="btn" href="/auth/login">Verificar com Discord</a><a class="btn secondary" href="/sobre">Como funciona</a>')));
  app.get("/sobre", (req, res) => res.send(page("Como funciona", 
    '<p>1. Clique em Verificar com Discord.</p><p>2. Confira as permissões solicitadas pelo Discord.</p><p>3. Autorize se concordar. O sistema tentará adicionar sua conta ao servidor e atribuir o cargo configurado.</p><p>Os registros administrativos incluem o e-mail disponibilizado pelo Discord e o endereço IP parcialmente ocultado, conforme configuração deste sistema.</p><a class="btn" href="/">Voltar</a>')));
  app.get("/verify-health", (req, res) => res.json({ ok: true, service: "metropole-oauth2-verification" }));
  app.get("/auth/login", (req, res) => {
    const state = crypto.randomBytes(24).toString("hex");
    req.session.oauthState = state;
    const query = new URLSearchParams({
      client_id: process.env.DISCORD_CLIENT_ID, response_type: "code",
      redirect_uri: redirect, scope: "identify email guilds.join", state, prompt: "consent"
    });
    req.session.save((error) => error
      ? res.status(500).send(page("Não foi possível iniciar", "<p>Tente novamente mais tarde.</p>"))
      : res.redirect("https://discord.com/oauth2/authorize?" + query.toString()));
  });
  app.get("/auth/callback", async (req, res) => {
    if (!req.query.state || req.query.state !== req.session.oauthState) {
      return res.status(403).send(page("Sessão inválida", '<p>Inicie novamente a verificação.</p><a class="btn" href="/">Voltar</a>'));
    }
    delete req.session.oauthState;
    if (!req.query.code) return res.status(400).send(page("Autorização cancelada", "<p>A autorização não foi concluída.</p>"));
    try {
      const form = new URLSearchParams({
        client_id: process.env.DISCORD_CLIENT_ID,
        client_secret: process.env.DISCORD_CLIENT_SECRET,
        grant_type: "authorization_code", code: String(req.query.code), redirect_uri: redirect
      });
      const token = await api("/oauth2/token", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form
      });
      if (!token.ok || !token.data.access_token) throw new Error("Falha ao obter autorização OAuth2.");
      const access = token.data.access_token;
      const user = await api("/users/@me", { headers: { Authorization: "Bearer " + access } });
      if (!user.ok || !user.data.id) throw new Error("Não foi possível identificar a conta Discord.");
      const userId = user.data.id;
      const joined = await api("/guilds/" + GUILD_ID + "/members/" + userId, {
        method: "PUT",
        headers: { Authorization: "Bot " + BOT_TOKEN, "Content-Type": "application/json" },
        body: JSON.stringify({ access_token: access })
      });
      if (!joined.ok) throw new Error("O Discord não autorizou a entrada no servidor (HTTP " + joined.status + "). Verifique o bot e as permissões.");
      const settings = readSettings();
      let roleResult = "Não configurado";
      if (settings.roleId) {
        const role = await api("/guilds/" + GUILD_ID + "/members/" + userId + "/roles/" + settings.roleId, {
          method: "PUT", headers: { Authorization: "Bot " + BOT_TOKEN }
        });
        roleResult = role.ok ? "Entregue" : "Falhou; confira permissões e hierarquia do bot";
      }
      const guild = client.guilds.cache.get(GUILD_ID);
      if (settings.logChannelId && guild) {
        const channel = await guild.channels.fetch(settings.logChannelId).catch(() => null);
        if (channel && channel.isTextBased() && channel.isSendable()) {
          const email = String(user.data.email || "Não disponibilizado").replace(/[\`<>@]/g, "");
          const ip = maskedIp(req.ip);
          await channel.send({
            components: [new ContainerBuilder()
              .addTextDisplayComponents(new TextDisplayBuilder().setContent("## METRÓPOLE ROLEPLAY · Verificação OAuth2"))
              .addSeparatorComponents(new SeparatorBuilder())
              .addTextDisplayComponents(new TextDisplayBuilder().setContent(
                "**Informações do usuário**\nUsuário: <@" + userId + ">\nID: \`" + userId + "\`\nE-mail autorizado: " + email + "\nIP parcialmente oculto: " + ip
              ))
              .addSeparatorComponents(new SeparatorBuilder())
              .addTextDisplayComponents(new TextDisplayBuilder().setContent(
                "**Resultado:** ✅ Autorizado\n**Cargo:** " + roleResult + "\n**Horário:** <t:" + Math.floor(Date.now() / 1000) + ":F>\n**Token pessoal/OAuth2:** não exibido"
              ))],
            flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] }
          });
        }
      }
      res.send(page("Verificação concluída", "<p>Conta <b>" + escapeHtml(user.data.global_name || user.data.username) +
        "</b> autorizada com sucesso.</p><p>Cargo: " + escapeHtml(roleResult) + ".</p><a class=\"btn\" href=\"/\">Voltar</a>"));
    } catch (error) {
      console.error("[METROPOLE OAUTH2]", error.message);
      res.status(400).send(page("Não foi possível verificar", "<p>" + escapeHtml(error.message) + '</p><a class="btn" href="/">Tentar novamente</a>'));
    }
  });

  client.on("interactionCreate", async (interaction) => {
    try {
      if (!interaction.inGuild() || interaction.guildId !== GUILD_ID) return;
      const isPanelCommand = interaction.isChatInputCommand() && interaction.commandName === "panel";
      const isVerifyComponent = (interaction.isStringSelectMenu() || interaction.isRoleSelectMenu() || interaction.isChannelSelectMenu()) &&
        interaction.customId.startsWith("metropole-verify:");
      if (!isPanelCommand && !isVerifyComponent) return;
      if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.Administrator)) {
        return interaction.reply({ content: "Somente administradores podem configurar a verificação.", ephemeral: true });
      }
      if (isPanelCommand) return interaction.reply(panelReply(
        "## METRÓPOLE ROLEPLAY · Verificação OAuth2\nConfigure o cargo, o canal de logs e publique o painel de verificação.\n\nEndereço do site: " + BASE
      ));
      const settings = readSettings();
      if (interaction.isStringSelectMenu() && interaction.customId === "metropole-verify:menu") {
        const choice = interaction.values[0];
        if (choice === "view") return interaction.reply({
          content: "Cargo: " + (settings.roleId ? "<@&" + settings.roleId + ">" : "Não definido") +
            "\nLogs: " + (settings.logChannelId ? "<#" + settings.logChannelId + ">" : "Não definido") +
            "\nSite: " + BASE, ephemeral: true
        });
        if (choice === "role") return interaction.reply({
          content: "Selecione o cargo que será entregue após a verificação:",
          components: [new ActionRowBuilder().addComponents(new RoleSelectMenuBuilder().setCustomId("metropole-verify:role").setPlaceholder("Cargo Verificado"))],
          ephemeral: true
        });
        return interaction.reply({
          content: choice === "logs" ? "Selecione o canal privado de logs:" : "Selecione o canal para publicar o painel:",
          components: [new ActionRowBuilder().addComponents(new ChannelSelectMenuBuilder()
            .setCustomId("metropole-verify:" + choice).setPlaceholder("Escolha um canal").addChannelTypes(ChannelType.GuildText))],
          ephemeral: true
        });
      }
      if (interaction.isRoleSelectMenu() && interaction.customId === "metropole-verify:role") {
        settings.roleId = interaction.values[0]; saveSettings(settings);
        return interaction.reply({ content: "Cargo de verificação definido: <@&" + settings.roleId + ">.", ephemeral: true });
      }
      if (interaction.isChannelSelectMenu() && interaction.customId === "metropole-verify:logs") {
        settings.logChannelId = interaction.values[0]; saveSettings(settings);
        return interaction.reply({ content: "Canal de logs definido: <#" + settings.logChannelId + ">.", ephemeral: true });
      }
      if (interaction.isChannelSelectMenu() && interaction.customId === "metropole-verify:publish") {
        const channel = await interaction.guild.channels.fetch(interaction.values[0]);
        if (!channel || !channel.isTextBased() || !channel.isSendable()) {
          return interaction.reply({ content: "Canal inválido ou sem permissão para publicar.", ephemeral: true });
        }
        const button = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("Verificar com Discord").setURL(BASE)
        );
        await channel.send({
          components: [new ContainerBuilder()
            .addTextDisplayComponents(new TextDisplayBuilder().setContent(
              "## METRÓPOLE ROLEPLAY · Verificação\nAcesse o site oficial e autorize sua conta Discord para concluir a verificação."
            )).addActionRowComponents(button)],
          flags: MessageFlags.IsComponentsV2
        });
        settings.verifyChannelId = channel.id; saveSettings(settings);
        return interaction.reply({ content: "Painel de verificação publicado em <#" + channel.id + ">.", ephemeral: true });
      }
    } catch (error) {
      console.error("[METROPOLE VERIFY PANEL]", error);
      if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: "Não foi possível concluir a configuração. Confira os logs do bot.", ephemeral: true }).catch(() => {});
      }
    }
  });

  return {
    command,
    handles: (pathname) => pathname === "/" || pathname === "/sobre" ||
      pathname === "/verify-health" || pathname === "/auth/login" || pathname === "/auth/callback",
    handle: (req, res) => app(req, res)
  };
}
