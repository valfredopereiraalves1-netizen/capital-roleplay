const fs = require("node:fs");
const path = require("node:path");
const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  Events,
  PermissionFlagsBits,
  SlashCommandBuilder,
} = require("discord.js");
const { createCanvas, loadImage } = require("@napi-rs/canvas");

const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "rankings.json");
const GUILD_ID = process.env.GUILD_ID || "1553568779282419764";
const RANK_GIF_URL = "https://cdn.discordapp.com/attachments/1571251205391523910/1580241716936581341/06491EF0-199D-4CDA-B64B-DF424E3A4105.gif?ex=6b1c13c8&is=6b1ac248&hm=a087c0348df236b3921c0c100bcefa233074a2aec9de92adc7e517b7c33cb99d";

let store = { messages: {}, voiceSeconds: {}, invites: {}, panel: null };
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
      panel: parsed.panel || null,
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


function topThree(bucket) {
  return Object.entries(bucket).map(([userId, value]) => ({ userId, value: Number(value) || 0 }))
    .filter(x => x.value > 0).sort((a, b) => b.value - a.value).slice(0, 3);
}

async function createRankingImage(guild) {
  const W = 1200, H = 770;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  // Fundo verde escuro com textura diagonal, inspirado na referência enviada.
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#061b14");
  bg.addColorStop(0.55, "#102d22");
  bg.addColorStop(1, "#07150f");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalAlpha = 0.075;
  ctx.strokeStyle = "#a9c7b5";
  ctx.lineWidth = 1;
  for (let x = -H; x < W + H; x += 26) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + H, H); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = "#087b4c";
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(1.5, 1.5, W - 3, H - 3, 28); ctx.stroke();

  // Cabeçalho.
  ctx.beginPath(); ctx.arc(88, 80, 28, 0, Math.PI * 2);
  ctx.strokeStyle = "#e8f1eb"; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = "#f4f8f5"; ctx.font = "bold 31px Arial"; ctx.textAlign = "center";
  ctx.fillText("★", 88, 91);
  ctx.textAlign = "left";
  ctx.font = "bold 47px Arial"; ctx.fillStyle = "#f6f8f6";
  ctx.fillText("Ranking", 145, 94);
  const titleWidth = ctx.measureText("Ranking ").width;
  ctx.fillStyle = "#bfc8c2"; ctx.fillText("Geral", 145 + titleWidth, 94);
  ctx.font = "20px Arial"; ctx.fillStyle = "#9eaaa3";
  ctx.fillText("Os três maiores de cada área do /conhecer", 146, 126);

  // Pequena bandeira decorativa no canto superior direito.
  ctx.fillStyle = "#009246"; ctx.fillRect(1140, 27, 12, 25);
  ctx.fillStyle = "#f5f5f5"; ctx.fillRect(1152, 27, 12, 25);
  ctx.fillStyle = "#ce2b37"; ctx.fillRect(1164, 27, 12, 25);
  ctx.strokeStyle = "#b9c7bf"; ctx.lineWidth = 1; ctx.strokeRect(1140, 27, 36, 25);
  ctx.beginPath(); ctx.roundRect(982, 66, 182, 30, 15);
  ctx.fillStyle = "#063d2a"; ctx.fill();
  ctx.strokeStyle = "#087c4d"; ctx.stroke();
  ctx.font = "bold 13px Arial"; ctx.fillStyle = "#e7f4eb"; ctx.textAlign = "center";
  ctx.fillText("ATUALIZADO ÀS " + new Date().toLocaleTimeString("pt-BR", {hour:"2-digit",minute:"2-digit"}), 1073, 86);
  ctx.textAlign = "left";

  const groups = [
    { title: "TOP CHAT", data: store.messages, color: "#079653", metric: v => Math.floor(v).toLocaleString("pt-BR"), label: "Mensagens enviadas" },
    { title: "TOP DE CALL", data: store.voiceSeconds, color: "#d8ddd9", metric: v => {
      const sec = Math.floor(v), h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), ss = sec % 60;
      return h + "h " + m + "m " + ss + "s";
    }, label: "Tempo em call" },
    { title: "TOP REC/MIG", data: store.invites, color: "#d52c43", metric: v => Math.floor(v).toLocaleString("pt-BR"), label: "Convites" },
  ];

  async function getMemberData(entry) {
    const member = await guild.members.fetch(entry.userId).catch(() => null);
    let avatar = null;
    if (member) {
      try { avatar = await loadImage(member.user.displayAvatarURL({ extension: "png", size: 256 })); } catch {}
    }
    return { name: member?.displayName || "Membro", avatar };
  }

  function drawAvatar(image, cx, cy, radius, ringColor = "#f3bd00") {
    ctx.save();
    ctx.shadowColor = "#ffc400";
    ctx.shadowBlur = 19;
    ctx.beginPath(); ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
    ctx.strokeStyle = ringColor; ctx.lineWidth = 5; ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.clip();
    if (image) ctx.drawImage(image, cx - radius, cy - radius, radius * 2, radius * 2);
    else { ctx.fillStyle = "#315344"; ctx.fillRect(cx-radius, cy-radius, radius*2, radius*2); }
    ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = "#f7c400"; ctx.lineWidth = 3; ctx.stroke();
  }

  function drawCrown(cx, cy) {
    ctx.save();
    ctx.fillStyle = "#f3bd00";
    ctx.shadowColor = "#f3bd00"; ctx.shadowBlur = 13;
    ctx.beginPath();
    ctx.moveTo(cx - 28, cy + 15); ctx.lineTo(cx - 28, cy - 10);
    ctx.lineTo(cx - 13, cy + 1); ctx.lineTo(cx, cy - 20);
    ctx.lineTo(cx + 13, cy + 1); ctx.lineTo(cx + 28, cy - 10);
    ctx.lineTo(cx + 28, cy + 15); ctx.closePath(); ctx.fill();
    ctx.fillRect(cx - 28, cy + 15, 56, 7);
    ctx.restore();
  }

  for (let col = 0; col < groups.length; col++) {
    const g = groups[col];
    const x = 35 + col * 384, y = 164, w = 361, h = 540;
    const top = topThree(g.data);
    const cardBg = ctx.createLinearGradient(x, y, x + w, y + h);
    cardBg.addColorStop(0, "#17382b");
    cardBg.addColorStop(1, col === 2 ? "#211e1d" : "#1b3027");
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 28);
    ctx.fillStyle = cardBg; ctx.fill();
    ctx.strokeStyle = col === 1 ? "#7d8982" : g.color;
    ctx.lineWidth = 1.5; ctx.stroke();

    // Faixa superior colorida e etiqueta.
    ctx.beginPath(); ctx.roundRect(x + 28, y + 7, w - 56, 3, 2);
    ctx.fillStyle = g.color; ctx.fill();
    ctx.beginPath(); ctx.roundRect(x + 22, y + 28, col === 1 ? 138 : 112, 31, 16);
    ctx.fillStyle = g.color; ctx.fill();
    ctx.font = "bold 14px Arial"; ctx.fillStyle = col === 1 ? "#17221c" : "#ffffff";
    ctx.fillText(g.title, x + 36, y + 49);
    ctx.font = "bold 13px Arial"; ctx.fillStyle = "#aab5ae";
    ctx.textAlign = "right"; ctx.fillText("TOP 3", x + w - 22, y + 49); ctx.textAlign = "left";

    if (!top.length) {
      ctx.font = "17px Arial"; ctx.fillStyle = "#b8c8bf";
      ctx.textAlign = "center"; ctx.fillText("Aguardando dados...", x + w/2, y + 300); ctx.textAlign = "left";
      continue;
    }

    const first = top[0];
    const firstData = await getMemberData(first);
    const centerX = x + w / 2;
    drawCrown(centerX, y + 111);
    drawAvatar(firstData.avatar, centerX, y + 187, 72);
    ctx.beginPath(); ctx.arc(centerX + 54, y + 239, 19, 0, Math.PI * 2);
    ctx.fillStyle = "#ffbd00"; ctx.fill();
    ctx.strokeStyle = "#15251d"; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = "bold 18px Arial"; ctx.fillStyle = "#111a14";
    ctx.textAlign = "center"; ctx.fillText("1", centerX + 54, y + 246);
    ctx.font = "bold 25px Arial"; ctx.fillStyle = "#f4f6f4";
    ctx.fillText(firstData.name.slice(0, 22), centerX, y + 303);
    ctx.beginPath(); ctx.roundRect(x + 22, y + 316, w - 44, 58, 16);
    ctx.fillStyle = "rgba(255,255,255,0.07)"; ctx.fill();
    ctx.strokeStyle = g.color; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.font = "bold 30px Arial"; ctx.fillStyle = "#ffffff";
    ctx.fillText(g.metric(first.value), centerX, y + 356);
    ctx.font = "14px Arial"; ctx.fillStyle = "#9eaaa3";
    ctx.fillText(g.label, centerX, y + 397);
    ctx.textAlign = "left";

    // Segundo e terceiro colocados em linhas compactas.
    for (let i = 1; i < Math.min(top.length, 3); i++) {
      const e = top[i], info = await getMemberData(e);
      const ry = y + 420 + (i - 1) * 56;
      ctx.beginPath(); ctx.roundRect(x + 20, ry, w - 40, 48, 13);
      ctx.fillStyle = "rgba(255,255,255,0.055)"; ctx.fill();
      ctx.strokeStyle = "rgba(210,225,215,0.12)"; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.arc(x + 46, ry + 24, 14, 0, Math.PI * 2);
      ctx.fillStyle = i === 1 ? "#d6dadd" : "#d9822b"; ctx.fill();
      ctx.font = "bold 14px Arial"; ctx.fillStyle = "#18221c";
      ctx.textAlign = "center"; ctx.fillText(String(i + 1), x + 46, ry + 29);
      ctx.textAlign = "left";
      if (info.avatar) {
        ctx.save(); ctx.beginPath(); ctx.arc(x + 89, ry + 24, 17, 0, Math.PI * 2); ctx.clip();
        ctx.drawImage(info.avatar, x + 72, ry + 7, 34, 34); ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(x + 89, ry + 24, 17, 0, Math.PI * 2); ctx.fillStyle = "#385849"; ctx.fill();
      }
      ctx.font = "17px Arial"; ctx.fillStyle = "#e8eee9";
      ctx.fillText(info.name.slice(0, 15), x + 116, ry + 29);
      ctx.font = "bold 15px Arial"; ctx.fillStyle = "#ffffff";
      ctx.textAlign = "right"; ctx.fillText(g.metric(e.value), x + w - 32, ry + 29); ctx.textAlign = "left";
    }
  }

  ctx.font = "14px Arial"; ctx.fillStyle = "#82948a";
  ctx.fillText("Atualiza a cada 5 minutos", 40, 744);
  ctx.textAlign = "right";
  ctx.fillText("Obrigado por fazer parte do /conhecer", 1160, 744);
  ctx.textAlign = "left";
  return canvas.toBuffer("image/png");
}

async function refreshRankingPanel(client) {
  if (!store.panel?.channelId || !store.panel?.messageId) return;
  try {
    const channel=await client.channels.fetch(store.panel.channelId);
    const msg=await channel.messages.fetch(store.panel.messageId);
    const guild=await client.guilds.fetch(GUILD_ID);
    const png=await createRankingImage(guild);
    const panel = new EmbedBuilder()
      .setColor(0x126342)
      .setTitle("🏆 Ranking Geral")
      .setDescription("Clique em um botão abaixo para ver o Top 10 de cada área • Atualiza a cada 5 min")
      .setImage("attachment://ranking-geral.png")
      .setFooter({text:"Metrópole Roleplay • Ranking atualizado automaticamente"})
      .setTimestamp();
    await msg.edit({embeds:[panel],components:rankingButtons(),
      files:[new AttachmentBuilder(png,{name:"ranking-geral.png"})],attachments:[]});
  } catch(e) { console.error("[RANK] Erro ao atualizar imagem:",e.message); }
}

async function findRankingPanel(channel, client) {
  const msgs=await channel.messages.fetch({limit:50}).catch(()=>null);
  if (!msgs) return null;
  return msgs.find(m=>m.author.id===client.user.id &&
    m.components.some(r=>r.components.some(c=>c.customId?.startsWith("ranking:")))) || null;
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
    if (store.panel?.messageId) await refreshRankingPanel(readyClient);
    setInterval(() => refreshRankingPanel(readyClient), 5 * 60 * 1000);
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
    await interaction.deferReply({ ephemeral: true });
    const existing = await findRankingPanel(interaction.channel, interaction.client);
    const png = await createRankingImage(interaction.guild);
    const embed = new EmbedBuilder()
      .setColor(0x126342)
      .setTitle("🏆 Ranking Geral")
      .setDescription("Clique em um botão abaixo para ver o Top 10 de cada área • Atualiza a cada 5 min")
      .setImage("attachment://ranking-geral.png")
      .setFooter({ text: "Metrópole Roleplay • Ranking atualizado automaticamente" })
      .setTimestamp();
    const options = { embeds: [embed], components: rankingButtons(),
      files: [new AttachmentBuilder(png, { name: "ranking-geral.png" })], attachments: [] };
    const panelMessage = existing ? await existing.edit(options) : await interaction.channel.send(options);
    store.panel = { channelId: interaction.channelId, messageId: panelMessage.id };
    await saveData();
    await interaction.editReply({ content: existing
      ? "Painel existente atualizado com a imagem. Os botões foram mantidos."
      : "Painel publicado com a imagem e os botões atuais." });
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
