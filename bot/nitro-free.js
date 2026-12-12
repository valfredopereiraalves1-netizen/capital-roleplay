const fs = require("node:fs/promises");
const path = require("node:path");
const {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle,
  EmbedBuilder, PermissionFlagsBits, SlashCommandBuilder,
} = require("discord.js");
const { createCanvas, loadImage } = require("@napi-rs/canvas");

const GUILD_ID = process.env.GUILD_ID || "1553568779282419764";
const GOAL = 10;
const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "nitro-free.json");
let writeQueue = Promise.resolve();
let store = { panel: null, participants: {}, joins: {}, usedMemberIds: [] };
const inviteSnapshots = new Map();

const nitroFreeCommand = new SlashCommandBuilder()
  .setName("painel-nitro-free")
  .setDescription("Publica ou atualiza o painel Nitro Free.")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addChannelOption(o => o.setName("canal").setDescription("Canal onde o painel será publicado.").setRequired(false));

async function loadStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const parsed = JSON.parse(await fs.readFile(DATA_FILE, "utf8"));
    store = {
      panel: parsed.panel || null,
      participants: parsed.participants || {},
      joins: parsed.joins || {},
      usedMemberIds: Array.isArray(parsed.usedMemberIds) ? parsed.usedMemberIds : [],
    };
  } catch (error) {
    if (error.code !== "ENOENT") console.error("[NITRO FREE] Erro ao ler dados:", error.message);
    await persist();
  }
}
function persist() {
  const snapshot = JSON.stringify(store, null, 2);
  const task = writeQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const temp = DATA_FILE + ".tmp";
    await fs.writeFile(temp, snapshot, "utf8");
    await fs.rename(temp, DATA_FILE);
  });
  writeQueue = task.catch(error => console.error("[NITRO FREE] Erro ao salvar:", error.message));
  return task;
}
function activeJoins(userId) {
  return Object.values(store.joins).filter(j => j.inviterId === userId && j.active);
}
function progress(userId) {
  const count = activeJoins(userId).length;
  return { count, percent: Math.min(100, Math.round(count / GOAL * 100)), remaining: Math.max(0, GOAL - count) };
}
function panelComponents() {
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("nitro:join").setLabel("PARTICIPAR").setEmoji("🎁").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("nitro:progress").setLabel("MEU PROGRESSO").setEmoji("📊").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("nitro:participants").setLabel("VER PARTICIPANTES").setEmoji("👥").setStyle(ButtonStyle.Secondary),
  )];
}
function rounded(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}
function drawBackground(ctx, w, h) {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#061526"); bg.addColorStop(.52, "#0b3150"); bg.addColorStop(1, "#071a2c");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.save(); ctx.globalAlpha = .09; ctx.strokeStyle = "#6ecbff"; ctx.lineWidth = 1;
  for (let x = -h; x < w + h; x += 30) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + h, h); ctx.stroke(); }
  ctx.restore();
  const glow = ctx.createRadialGradient(w * .78, h * .15, 10, w * .78, h * .15, w * .65);
  glow.addColorStop(0, "rgba(0,170,255,.24)"); glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
  rounded(ctx, 3, 3, w - 6, h - 6, 28, "rgba(0,0,0,0)", "#258ac0");
}
async function createPanelImage(guild) {
  const w = 1200, h = 620, canvas = createCanvas(w, h), ctx = canvas.getContext("2d");
  drawBackground(ctx, w, h);
  rounded(ctx, 48, 42, 1104, 536, 30, "rgba(3,13,25,.64)", "rgba(74,180,235,.45)");
  ctx.textAlign = "left";
  ctx.font = "bold 23px Arial"; ctx.fillStyle = "#70d4ff"; ctx.fillText("METRÓPOLE ROLEPLAY  /  EVENTO ESPECIAL", 92, 112);
  ctx.font = "bold 78px Arial"; ctx.fillStyle = "#ffffff"; ctx.fillText("NITRO FREE", 88, 205);
  ctx.font = "25px Arial"; ctx.fillStyle = "#c5e4f5"; ctx.fillText("Convide 10 pessoas reais e alcance a meta!", 94, 252);
  rounded(ctx, 92, 294, 1016, 2, 1, "#318fc0");
  // Gift illustration built with vector shapes.
  ctx.save(); ctx.shadowColor = "#26b9ff"; ctx.shadowBlur = 28;
  rounded(ctx, 820, 145, 190, 145, 18, "#1269a1", "#8be0ff");
  rounded(ctx, 800, 128, 230, 42, 12, "#42bfff", "#b5edff");
  rounded(ctx, 895, 128, 42, 162, 8, "#d8f5ff");
  ctx.beginPath(); ctx.ellipse(890, 127, 38, 24, -.45, Math.PI, Math.PI * 2); ctx.ellipse(950, 127, 38, 24, .45, Math.PI, Math.PI * 2);
  ctx.fillStyle = "#b8eaff"; ctx.fill(); ctx.restore();
  ctx.font = "bold 28px Arial"; ctx.fillStyle = "#ffffff"; ctx.fillText("SUA META", 96, 370);
  ctx.font = "bold 74px Arial"; ctx.fillStyle = "#66d0ff"; ctx.fillText("10 CONVITES", 94, 452);
  ctx.font = "21px Arial"; ctx.fillStyle = "#c2d9e8"; ctx.fillText("Clique em PARTICIPAR para gerar seu link exclusivo.", 96, 500);
  ctx.font = "17px Arial"; ctx.fillStyle = "#8ba9bd"; ctx.fillText("Convites válidos são verificados automaticamente pelo bot.", 96, 540);
  ctx.textAlign = "right"; ctx.font = "bold 16px Arial"; ctx.fillStyle = "#71cfff";
  ctx.fillText("NITRO FREE  •  METRÓPOLE", 1090, 548);
  return canvas.toBuffer("image/png");
}
async function createProgressImage(guild, userId) {
  const w = 1200, h = 760, canvas = createCanvas(w, h), ctx = canvas.getContext("2d");
  drawBackground(ctx, w, h);
  const member = await guild.members.fetch(userId).catch(() => null);
  const name = member?.displayName || "Participante";
  const avatarUrl = member?.user.displayAvatarURL({ extension: "png", size: 256 });
  let avatar = null;
  if (avatarUrl) try { avatar = await loadImage(avatarUrl); } catch {}
  const p = progress(userId);
  rounded(ctx, 48, 42, 1104, 676, 30, "rgba(3,13,25,.67)", "rgba(74,180,235,.45)");
  ctx.font = "bold 22px Arial"; ctx.fillStyle = "#70d4ff"; ctx.fillText("METRÓPOLE ROLEPLAY  /  NITRO FREE", 88, 98);
  ctx.font = "bold 52px Arial"; ctx.fillStyle = "#fff"; ctx.fillText("SEU PROGRESSO", 88, 165);
  // Avatar ring.
  ctx.save(); ctx.shadowColor = "#39bfff"; ctx.shadowBlur = 22;
  ctx.beginPath(); ctx.arc(150, 270, 66, 0, Math.PI * 2); ctx.strokeStyle = "#5dcaff"; ctx.lineWidth = 7; ctx.stroke(); ctx.restore();
  ctx.save(); ctx.beginPath(); ctx.arc(150, 270, 58, 0, Math.PI * 2); ctx.clip();
  if (avatar) ctx.drawImage(avatar, 92, 212, 116, 116); else { ctx.fillStyle = "#24516e"; ctx.fillRect(92, 212, 116, 116); }
  ctx.restore();
  ctx.font = "bold 32px Arial"; ctx.fillStyle = "#fff"; ctx.fillText(name.slice(0, 28), 250, 258);
  ctx.font = "20px Arial"; ctx.fillStyle = "#a9cde1"; ctx.fillText("Convites válidos confirmados", 252, 295);
  ctx.font = "bold 64px Arial"; ctx.fillStyle = "#69d2ff"; ctx.fillText(p.count + " / " + GOAL, 250, 385);
  ctx.font = "bold 22px Arial"; ctx.fillStyle = "#d8edf8"; ctx.fillText(p.percent + "% concluído", 875, 365);
  rounded(ctx, 92, 420, 1016, 28, 14, "#183b53");
  if (p.percent > 0) {
    const bar = ctx.createLinearGradient(92, 0, 1108, 0);
    bar.addColorStop(0, "#168bd0"); bar.addColorStop(1, "#6ce1ff");
    rounded(ctx, 92, 420, 1016 * p.percent / 100, 28, 14, bar);
  }
  ctx.font = "20px Arial"; ctx.fillStyle = "#b7d4e5";
  ctx.fillText(p.remaining === 0 ? "Meta concluída! Aguarde a validação da equipe." : "Faltam " + p.remaining + " convite(s) para completar a meta.", 94, 485);
  rounded(ctx, 88, 520, 1024, 154, 20, "rgba(17,55,80,.72)", "rgba(70,164,210,.4)");
  ctx.font = "bold 22px Arial"; ctx.fillStyle = "#79d5ff"; ctx.fillText("PESSOAS CONVIDADAS", 116, 560);
  const entries = activeJoins(userId).slice(0, GOAL);
  if (!entries.length) {
    ctx.font = "19px Arial"; ctx.fillStyle = "#b9cedb"; ctx.fillText("Seu link ainda não trouxe participantes.", 116, 610);
  } else {
    ctx.font = "18px Arial"; ctx.fillStyle = "#e6f4fc";
    entries.forEach((entry, index) => {
      const col = index < 5 ? 0 : 1, row = index % 5;
      const label = entry.username || ("Membro " + (index + 1));
      ctx.fillText((index + 1) + ". " + label.slice(0, 28), 116 + col * 490, 598 + row * 24);
    });
  }
  return canvas.toBuffer("image/png");
}
async function createParticipantsImage(guild) {
  const w = 1200, h = 820, canvas = createCanvas(w, h), ctx = canvas.getContext("2d");
  drawBackground(ctx, w, h);
  rounded(ctx, 48, 42, 1104, 736, 30, "rgba(3,13,25,.67)", "rgba(74,180,235,.45)");
  ctx.font = "bold 22px Arial"; ctx.fillStyle = "#70d4ff";
  ctx.fillText("METRÓPOLE ROLEPLAY  /  NITRO FREE", 88, 98);
  ctx.font = "bold 52px Arial"; ctx.fillStyle = "#fff";
  ctx.fillText("QUEM ESTÁ CONVIDANDO", 88, 165);
  ctx.font = "20px Arial"; ctx.fillStyle = "#b8d8e9";
  ctx.fillText("Participantes do evento e progresso individual rumo aos 10 convites", 90, 205);

  const list = Object.keys(store.participants).map(userId => ({
    userId, count: progress(userId).count, percent: progress(userId).percent,
    completed: progress(userId).count >= GOAL
  })).sort((a, b) => b.count - a.count || a.userId.localeCompare(b.userId)).slice(0, 12);

  if (!list.length) {
    ctx.font = "24px Arial"; ctx.fillStyle = "#d3e8f4"; ctx.textAlign = "center";
    ctx.fillText("Ainda não há participantes. Clique em PARTICIPAR para começar!", w / 2, 420);
    ctx.textAlign = "left";
  } else {
    for (let i = 0; i < list.length; i++) {
      const item = list[i], col = i < 6 ? 0 : 1, row = i % 6;
      const x = 88 + col * 516, y = 240 + row * 82;
      const member = await guild.members.fetch(item.userId).catch(() => null);
      const name = member?.displayName || "Participante";
      let avatar = null;
      if (member) try {
        avatar = await loadImage(member.user.displayAvatarURL({ extension: "png", size: 128 }));
      } catch {}
      rounded(ctx, x, y, 488, 70, 15, "rgba(17,55,80,.78)", "rgba(70,164,210,.35)");
      ctx.save(); ctx.beginPath(); ctx.arc(x + 35, y + 35, 23, 0, Math.PI * 2); ctx.clip();
      if (avatar) ctx.drawImage(avatar, x + 12, y + 12, 46, 46);
      else { ctx.fillStyle = "#24516e"; ctx.fillRect(x + 12, y + 12, 46, 46); }
      ctx.restore();
      ctx.font = "bold 18px Arial"; ctx.fillStyle = "#f1f8fc";
      ctx.fillText(name.slice(0, 22), x + 72, y + 27);
      ctx.font = "15px Arial"; ctx.fillStyle = "#a9cde1";
      ctx.fillText(item.completed ? "META COMPLETA" : item.count + " de 10 convites", x + 72, y + 51);
      rounded(ctx, x + 300, y + 28, 130, 12, 6, "#183b53");
      if (item.percent > 0) {
        const bar = ctx.createLinearGradient(x + 300, 0, x + 430, 0);
        bar.addColorStop(0, "#168bd0"); bar.addColorStop(1, "#6ce1ff");
        rounded(ctx, x + 300, y + 28, 130 * item.percent / 100, 12, 6, bar);
      }
      ctx.font = "bold 14px Arial"; ctx.fillStyle = "#e5f6ff"; ctx.textAlign = "right";
      ctx.fillText(item.percent + "%", x + 454, y + 52); ctx.textAlign = "left";
    }
  }
  ctx.font = "15px Arial"; ctx.fillStyle = "#89aabd";
  ctx.fillText("Exibindo até 12 participantes • Ordenado por convites válidos", 90, 746);
  return canvas.toBuffer("image/png");
}

async function refreshPanel(client) {
  if (!store.panel?.channelId || !store.panel?.messageId) return;
  try {
    const channel = await client.channels.fetch(store.panel.channelId);
    const message = await channel.messages.fetch(store.panel.messageId);
    const guild = await client.guilds.fetch(GUILD_ID);
    const image = await createPanelImage(guild);
    const embed = new EmbedBuilder().setColor(0x168ac7)
      .setTitle("NITRO FREE | METRÓPOLE ROLEPLAY")
      .setDescription("Convide **10 pessoas** usando seu link exclusivo e acompanhe seu progresso pelo botão abaixo.")
      .setImage("attachment://nitro-free.png")
      .setFooter({ text: "Convites válidos • Progresso automático • Metrópole Roleplay" });
    await message.edit({ embeds: [embed], components: panelComponents(),
      files: [new AttachmentBuilder(image, { name: "nitro-free.png" })], attachments: [] });
  } catch (error) { console.error("[NITRO FREE] Não foi possível atualizar o painel:", error.message); }
}
async function refreshInviteSnapshot(guild) {
  const invites = await guild.invites.fetch();
  inviteSnapshots.set(guild.id, new Map(invites.map(inv => [inv.code, inv.uses || 0])));
}
async function handleNitroFreeInteraction(interaction) {
  if (interaction.isChatInputCommand() && interaction.commandName === "painel-nitro-free") {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      await interaction.reply({ content: "Você precisa da permissão Gerenciar servidor para publicar o painel.", ephemeral: true });
      return true;
    }
    await interaction.deferReply({ ephemeral: true });
    const channel = interaction.options.getChannel("canal") || interaction.channel;
    if (!channel?.isTextBased() || !channel.isSendable()) {
      await interaction.editReply({ content: "Escolha um canal de texto onde o bot possa enviar mensagens." });
      return true;
    }
    const image = await createPanelImage(interaction.guild);
    const embed = new EmbedBuilder().setColor(0x168ac7)
      .setTitle("NITRO FREE | METRÓPOLE ROLEPLAY")
      .setDescription("Convide **10 pessoas** usando seu link exclusivo e acompanhe seu progresso pelo botão abaixo.")
      .setImage("attachment://nitro-free.png")
      .setFooter({ text: "Convites válidos • Progresso automático • Metrópole Roleplay" });
    const message = await channel.send({ embeds: [embed], components: panelComponents(),
      files: [new AttachmentBuilder(image, { name: "nitro-free.png" })] });
    store.panel = { channelId: channel.id, messageId: message.id };
    await persist();
    await interaction.editReply({ content: "Painel Nitro Free publicado em " + channel.toString() + "." });
    return true;
  }

  if (!interaction.isButton() || !interaction.customId.startsWith("nitro:")) return false;
  if (interaction.guildId !== GUILD_ID) {
    await interaction.reply({ content: "Este sistema não está configurado neste servidor.", ephemeral: true });
    return true;
  }
  const action = interaction.customId.split(":")[1];
  if (action === "join") {
    await interaction.deferReply({ ephemeral: true });
    const existing = store.participants[interaction.user.id];
    if (existing?.inviteCode) {
      await interaction.editReply({ content: "Seu link exclusivo: https://discord.gg/" + existing.inviteCode + "\n\nUse esse mesmo link para continuar sua meta." });
      return true;
    }
    try {
      const invite = await interaction.channel.createInvite({ maxAge: 0, maxUses: 0, unique: true,
        reason: "Link individual do evento Nitro Free para " + interaction.user.tag });
      store.participants[interaction.user.id] = { inviteCode: invite.code, createdAt: new Date().toISOString() };
      await persist();
      await refreshInviteSnapshot(interaction.guild);
      await interaction.editReply({ content: "Seu link exclusivo está pronto:\nhttps://discord.gg/" + invite.code +
        "\n\nConvide 10 pessoas que ainda não fazem parte do servidor. Seu progresso será atualizado automaticamente." });
    } catch (error) {
      console.error("[NITRO FREE] Erro ao criar convite:", error.message);
      await interaction.editReply({ content: "Não consegui criar seu convite. O bot precisa da permissão **Criar convite** neste canal e **Gerenciar servidor** para acompanhar os usos." });
    }
    return true;
  }
  if (action === "progress") {
    await interaction.deferReply({ ephemeral: true });
    const image = await createProgressImage(interaction.guild, interaction.user.id);
    const attachment = new AttachmentBuilder(image, { name: "meu-progresso-nitro.png" });
    await interaction.editReply({ content: "Seu acompanhamento Nitro Free:", files: [attachment] });
    return true;
  }
  if (action === "participants") {
    await interaction.deferReply({ ephemeral: true });
    const image = await createParticipantsImage(interaction.guild);
    const attachment = new AttachmentBuilder(image, { name: "participantes-nitro-free.png" });
    await interaction.editReply({ content: "Veja quem está participando e quantos convites válidos cada pessoa já conseguiu:", files: [attachment] });
    return true;
  }
  return false;
}
function initNitroFree(client) {
  loadStore().catch(error => console.error("[NITRO FREE] Erro ao inicializar:", error.message));
  client.once("ready", async () => {
    const guild = await client.guilds.fetch(GUILD_ID).catch(() => null);
    if (guild) await refreshInviteSnapshot(guild).catch(error => console.warn("[NITRO FREE] Snapshot inicial falhou:", error.message));
    await refreshPanel(client);
    setInterval(() => refreshPanel(client), 5 * 60 * 1000);
  });
  client.on("inviteCreate", invite => {
    if (invite.guild?.id === GUILD_ID) refreshInviteSnapshot(invite.guild).catch(() => {});
  });
  client.on("inviteDelete", invite => {
    if (invite.guild?.id === GUILD_ID) refreshInviteSnapshot(invite.guild).catch(() => {});
  });
  client.on("guildMemberAdd", async member => {
    if (member.guild.id !== GUILD_ID || member.user.bot) return;
    try {
      const before = inviteSnapshots.get(member.guild.id) || new Map();
      const current = await member.guild.invites.fetch();
      let used = null;
      for (const invite of current.values()) {
        if ((invite.uses || 0) > (before.get(invite.code) || 0)) { used = invite; break; }
      }
      inviteSnapshots.set(member.guild.id, new Map(current.map(inv => [inv.code, inv.uses || 0])));
      if (!used?.code || !used.inviter?.id || used.inviter.id === member.id) return;
      const inviterId = used.inviter.id;
      const participant = store.participants[inviterId];
      if (!participant || participant.inviteCode !== used.code) return;
      if (store.usedMemberIds.includes(member.id)) return;
      store.usedMemberIds.push(member.id);
      store.joins[member.id] = { inviterId, username: member.user.username, active: true, joinedAt: new Date().toISOString() };
      await persist();
      const p = progress(inviterId);
      if (p.count >= GOAL && !participant.completedAt) {
        participant.completedAt = new Date().toISOString();
        await persist();
        const inviter = await member.guild.members.fetch(inviterId).catch(() => null);
        if (inviter) await inviter.send("Parabéns! Você atingiu 10 convites válidos no Nitro Free da Metrópole. Sua meta foi registrada e aguarda validação da equipe.").catch(() => {});
      }
      await refreshPanel(client);
      console.log("[NITRO FREE] Convite contabilizado:", { inviterId, joined: member.id, count: p.count });
    } catch (error) { console.warn("[NITRO FREE] Não foi possível atribuir o convite:", error.message); }
  });
  client.on("guildMemberRemove", async member => {
    const join = store.joins[member.id];
    if (!join || !join.active) return;
    join.active = false;
    join.leftAt = new Date().toISOString();
    await persist();
    console.log("[NITRO FREE] Participante saiu; progresso recalculado:", member.id, progress(join.inviterId).count);
    await refreshPanel(client);
  });
}
module.exports = { nitroFreeCommand, initNitroFree, handleNitroFreeInteraction };
