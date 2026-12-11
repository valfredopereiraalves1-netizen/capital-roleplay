const fs = require("node:fs");
const path = require("node:path");
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  Events,
  PermissionFlagsBits,
  SlashCommandBuilder,
} = require("discord.js");

const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "rankings.json");
const GUILD_ID = process.env.GUILD_ID || "1553568779282419764";
const RANK_GIF_URL = "https://cdn.discordapp.com/attachments/1571251205391523910/1580241716936581341/06491EF0-199D-4CDA-B64B-DF424E3A4105.gif?ex=6b1c13c8&is=6b1ac248&hm=a087c0348df236b3921c0c100bcefa233074a2aec9de92adc7e517b7c33cb99d";

let store = { messages: {}, voiceSeconds: {}, invites: {} };
let writeQueue = Promise.resolve();
const inviteSnapshots = new Map();
const activeVoice = new Map();

function ensureData() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2));
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    store = {
      messages: parsed.messages || {},
      voiceSeconds: parsed.voiceSeconds || {},
      invites: parsed.invites || {},
    };
  } catch (error) {
    console.error("[RANK] Não foi possível ler rankings.json:", error.message);
  }
}

function saveData() {
  const snapshot = JSON.stringify(store, null, 2);
  writeQueue = writeQueue.then(() => fs.promises.mkdir(DATA_DIR, { recursive: true })
    .then(() => fs.promises.writeFile(DATA_FILE, snapshot))).catch((error) => {
      console.error("[RANK] Falha ao salvar dados:", error.message);
    });
  return writeQueue;
}

function userRecord(bucket, userId) {
  bucket[userId] = Number(bucket[userId] || 0);
  return bucket[userId];
}

function formatDuration(seconds) {
  const totalMinutes = Math.floor(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return minutes + " min";
  return hours + "h " + minutes + "min";
}

function leaderboardLines(guild, bucket, formatter) {
  return Object.entries(bucket)
    .map(([userId, value]) => ({ userId, value: Number(value) || 0 }))
    .filter((entry) => entry.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 10)
    .map((entry, index) => {
      const medal = ["🥇", "🥈", "🥉"][index] || "**" + (index + 1) + ".**";
      return medal + " <@" + entry.userId + "> — **" + formatter(entry.value) + "**";
    });
}

function makeRankingEmbed(guild, type) {
  const definitions = {
    calls: {
      title: "🎙️ Ranking de call",
      description: "Tempo acumulado em canais de voz.",
      bucket: store.voiceSeconds,
      format: (value) => formatDuration(value),
    },
    messages: {
      title: "💬 Ranking de mensagens",
      description: "Quantidade de mensagens enviadas no servidor.",
      bucket: store.messages,
      format: (value) => Math.floor(value).toLocaleString("pt-BR") + " mensagens",
    },
    invites: {
      title: "📨 Ranking de convites",
      description: "Membros que entraram por convites atribuídos.",
      bucket: store.invites,
      format: (value) => Math.floor(value).toLocaleString("pt-BR") + (value === 1 ? " convite" : " convites"),
    },
  };
  const selected = definitions[type];
  const lines = leaderboardLines(guild, selected.bucket, selected.format);
  return new EmbedBuilder()
    .setColor(0x1677d2)
    .setTitle(selected.title)
    .setDescription(selected.description + "\n\n" + (lines.length ? lines.join("\n") : "Ainda não há dados suficientes para este ranking."))
    .setFooter({ text: "Metrópole Roleplay • Ranking atualizado automaticamente" })
    .setTimestamp();
}

function rankingButtons() {
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ranking:calls").setLabel("Rank de call").setEmoji("🎙️").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("ranking:messages").setLabel("Rank de mensagens").setEmoji("💬").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("ranking:invites").setLabel("Rank de convites").setEmoji("📨").setStyle(ButtonStyle.Primary),
  )];
}

const rankingCommand = new SlashCommandBuilder()
  .setName("painel-rank")
  .setDescription("Publica o painel de rankings da comunidade.")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);

async function refreshInviteSnapshot(guild) {
  try {
    const invites = await guild.invites.fetch();
    inviteSnapshots.set(guild.id, new Map(invites.map((invite) => [invite.code, {
      uses: invite.uses || 0,
      inviterId: invite.inviter?.id || null,
    }])));
  } catch (error) {
    console.warn("[RANK] Não foi possível atualizar convites. Confira a permissão Gerenciar servidor:", error.message);
  }
}

function startVoiceSession(userId, channelId) {
  if (!userId || !channelId) return;
  activeVoice.set(userId, { startedAt: Date.now(), channelId });
}

function finishVoiceSession(userId) {
  const active = activeVoice.get(userId);
  if (!active) return;
  const elapsed = Math.max(0, Math.floor((Date.now() - active.startedAt) / 1000));
  if (elapsed > 0) {
    store.voiceSeconds[userId] = userRecord(store.voiceSeconds, userId) + elapsed;
    saveData();
  }
  activeVoice.delete(userId);
}

function initRankingTracking(client) {
  ensureData();

  client.once(Events.ClientReady, async (readyClient) => {
    const guild = await readyClient.guilds.fetch(GUILD_ID).catch(() => null);
    if (!guild) {
      console.warn("[RANK] Servidor não encontrado; confira GUILD_ID.");
      return;
    }
    await refreshInviteSnapshot(guild);
    // Retoma a contagem de quem já estava em call quando o bot iniciou.
    const fullGuild = await guild.fetch().catch(() => guild);
    for (const state of fullGuild.voiceStates.cache.values()) {
      if (state.member && !state.member.user.bot && state.channelId) {
        startVoiceSession(state.id, state.channelId);
      }
    }
    console.log("[RANK] Rastreamento de mensagens, calls e convites iniciado.");
  });

  client.on(Events.MessageCreate, (message) => {
    if (!message.guild || message.guild.id !== GUILD_ID || message.author.bot) return;
    store.messages[message.author.id] = userRecord(store.messages, message.author.id) + 1;
    saveData();
  });

  client.on(Events.VoiceStateUpdate, (oldState, newState) => {
    if (newState.guild.id !== GUILD_ID || newState.member?.user.bot) return;
    const userId = newState.id;
    if (oldState.channelId && oldState.channelId !== newState.channelId) finishVoiceSession(userId);
    if (newState.channelId && oldState.channelId !== newState.channelId) startVoiceSession(userId, newState.channelId);
  });

  // Grava o tempo em blocos para preservar o progresso mesmo se o processo reiniciar.
  setInterval(() => {
    const now = Date.now();
    for (const [userId, active] of activeVoice.entries()) {
      const elapsed = Math.max(0, Math.floor((now - active.startedAt) / 1000));
      if (elapsed > 0) {
        store.voiceSeconds[userId] = userRecord(store.voiceSeconds, userId) + elapsed;
        active.startedAt = now;
      }
    }
    saveData();
  }, 30000);

  client.on(Events.GuildMemberAdd, async (member) => {
    if (member.guild.id !== GUILD_ID || member.user.bot) return;
    try {
      const previous = inviteSnapshots.get(member.guild.id) || new Map();
      const currentInvites = await member.guild.invites.fetch();
      let usedInvite = null;
      for (const invite of currentInvites.values()) {
        const before = previous.get(invite.code);
        if (invite.uses && (!before || invite.uses > before.uses)) {
          usedInvite = invite;
          break;
        }
      }
      inviteSnapshots.set(member.guild.id, new Map(currentInvites.map((invite) => [invite.code, {
        uses: invite.uses || 0,
        inviterId: invite.inviter?.id || null,
      }])));
      if (usedInvite?.inviter?.id && usedInvite.inviter.id !== member.id) {
        const inviterId = usedInvite.inviter.id;
        store.invites[inviterId] = userRecord(store.invites, inviterId) + 1;
        await saveData();
      }
    } catch (error) {
      console.warn("[RANK] Falha ao identificar convite usado:", error.message);
    }
  });

  client.on(Events.InviteCreate, (invite) => {
    if (invite.guild?.id === GUILD_ID) refreshInviteSnapshot(invite.guild);
  });
  client.on(Events.InviteDelete, (invite) => {
    if (invite.guild?.id === GUILD_ID) refreshInviteSnapshot(invite.guild);
  });
}

async function handleRankingInteraction(interaction) {
  if (interaction.isChatInputCommand() && interaction.commandName === "painel-rank") {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      await interaction.reply({ content: "Você precisa da permissão Gerenciar servidor para publicar o painel.", ephemeral: true });
      return true;
    }
    const embed = new EmbedBuilder()
      .setColor(0x1677d2)
      .setTitle("🏆 RANKING | METRÓPOLE")
      .setDescription("Acompanhe quem mais participa da nossa comunidade!\n\nEscolha abaixo o ranking que deseja consultar.")
      .setImage(RANK_GIF_URL)
      .setFooter({ text: "Metrópole Roleplay • Sua participação faz a diferença" });
    await interaction.reply({ content: "Painel de ranking publicado!", ephemeral: true });
    await interaction.channel.send({ embeds: [embed], components: rankingButtons() });
    return true;
  }

  if (interaction.isButton() && interaction.customId.startsWith("ranking:")) {
    const type = interaction.customId.split(":")[1];
    if (!["calls", "messages", "invites"].includes(type)) return false;
    await interaction.reply({
      embeds: [makeRankingEmbed(interaction.guild, type)],
      ephemeral: true,
    });
    return true;
  }
  return false;
}

module.exports = { rankingCommand, initRankingTracking, handleRankingInteraction };
