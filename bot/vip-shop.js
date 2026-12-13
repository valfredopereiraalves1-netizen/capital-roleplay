const fs = require("node:fs");
const path = require("node:path");
const {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle,
  ChannelType, EmbedBuilder, Events, PermissionFlagsBits,
} = require("discord.js");
const { createCanvas } = require("@napi-rs/canvas");

const GUILD_ID = process.env.GUILD_ID || "1553568779282419764";
const SHOP_CHANNEL_ID = "1581665324804083832";
const SUPPORT_ROLE_ID = process.env.SUPPORT_ROLE_ID;
const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "vip-shop.json");
const VIPS = [
  { id: "1571582091995389952", name: "VIP BRONZE", price: 20, color: "#b97843", emoji: "⭐" },
  { id: "1571581824738795643", name: "VIP OURO", price: 20, color: "#f0c64c", emoji: "⭐" },
  { id: "1571581689086353489", name: "VIP SUPREMO", price: 30, color: "#8c4cff", emoji: "💜" },
  { id: "1571583332167188541", name: "VIP NATAL / ANO NOVO", price: 75, color: "#ed3948", emoji: "🎅" },
  { id: "1571600778643243140", name: "VIP POLÍCIA", price: 30, color: "#2878bd", emoji: "👮" },
  { id: "1572941868906324031", name: "VIP FACÇÃO PLUS", price: 30, color: "#a477ed", emoji: "🔫" },
  { id: "1573480141387071488", name: "VIP POLÍCIA PLUS", price: 30, color: "#a477ed", emoji: "🔫" },
  { id: "1571697325615611914", name: "VIP MAGNATA", price: 30, color: "#d7ed32", emoji: "👑" },
  { id: "1571607415676207244", name: "EXECUTIVO / VICE PRESIDENTE", price: 60, color: "#d6b45a", emoji: "🤵" },
];
let store = { panel: null };
let writeQueue = Promise.resolve();

async function loadStore() {
  await fs.promises.mkdir(DATA_DIR, { recursive: true });
  try { store = { panel: JSON.parse(await fs.promises.readFile(DATA_FILE, "utf8")).panel || null }; }
  catch (e) { if (e.code !== "ENOENT") console.error("[VIP SHOP] Erro ao ler dados:", e.message); }
}
function saveStore() {
  const snapshot = JSON.stringify(store, null, 2);
  writeQueue = writeQueue.then(async () => {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    const tmp = DATA_FILE + ".tmp";
    await fs.promises.writeFile(tmp, snapshot);
    await fs.promises.rename(tmp, DATA_FILE);
  }).catch(e => console.error("[VIP SHOP] Erro ao salvar:", e.message));
  return writeQueue;
}
function rounded(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}
function createShopImage() {
  const w = 1200, h = 1000, canvas = createCanvas(w, h), ctx = canvas.getContext("2d");
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#071321"); bg.addColorStop(.48, "#102b49"); bg.addColorStop(1, "#080f1c");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  // Luzes suaves e textura discreta para dar profundidade.
  const glow = ctx.createRadialGradient(600, 120, 30, 600, 120, 620);
  glow.addColorStop(0, "rgba(67,153,230,.25)"); glow.addColorStop(1, "rgba(67,153,230,0)");
  ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
  ctx.save(); ctx.globalAlpha = .10; ctx.strokeStyle = "#8fc8ff"; ctx.lineWidth = 1;
  for (let x = -h; x < w + h; x += 34) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + h, h); ctx.stroke(); }
  ctx.restore();
  rounded(ctx, 18, 18, w - 36, h - 36, 34, "rgba(3,10,20,.35)", "#527da8");
  rounded(ctx, 42, 38, w - 84, h - 76, 28, "rgba(5,14,26,.72)", "rgba(164,205,245,.25)");
  ctx.textAlign = "center";
  ctx.font = "bold 22px Arial"; ctx.fillStyle = "#9dcfff";
  ctx.fillText("METRÓPOLE ROLEPLAY  •  LOJA OFICIAL", w / 2, 91);
  ctx.font = "bold 76px Arial"; ctx.fillStyle = "#ffffff";
  ctx.fillText("ÁREA VIP", w / 2, 174);
  ctx.font = "23px Arial"; ctx.fillStyle = "#c3d5e8";
  ctx.fillText("Benefícios exclusivos para elevar sua experiência na cidade", w / 2, 216);
  rounded(ctx, 420, 237, 360, 3, 2, "#d8b86a");
  const left = 68, top = 275, gapX = 22, gapY = 20, cardW = 333, cardH = 190;
  VIPS.forEach((vip, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = left + col * (cardW + gapX), y = top + row * (cardH + gapY);
    // Sombra e cartão com acabamento premium.
    rounded(ctx, x + 4, y + 7, cardW, cardH, 20, "rgba(0,0,0,.28)");
    const card = ctx.createLinearGradient(x, y, x + cardW, y + cardH);
    card.addColorStop(0, "#172b42"); card.addColorStop(1, "#101d30");
    rounded(ctx, x, y, cardW, cardH, 20, card, "rgba(145,190,232,.36)");
    rounded(ctx, x + 17, y + 17, 5, cardH - 34, 3, vip.color);
    ctx.textAlign = "left";
    ctx.font = "bold 21px Arial"; ctx.fillStyle = vip.color;
    ctx.fillText(vip.name, x + 39, y + 53, cardW - 58);
    ctx.font = "bold 42px Arial"; ctx.fillStyle = "#ffffff";
    ctx.fillText("R$ " + vip.price + ",00", x + 39, y + 112);
    ctx.font = "bold 13px Arial"; ctx.fillStyle = "#9fb5cc";
    ctx.fillText("BENEFÍCIO EXCLUSIVO", x + 39, y + 151);
    rounded(ctx, x + cardW - 48, y + 24, 24, 24, 12, vip.color);
    ctx.textAlign = "center"; ctx.font = "bold 13px Arial"; ctx.fillStyle = "#071321";
    ctx.fillText(String(i + 1), x + cardW - 36, y + 41);
  });
  rounded(ctx, 245, 900, 710, 48, 16, "rgba(32,83,130,.45)", "rgba(145,190,232,.35)");
  ctx.textAlign = "center"; ctx.font = "bold 17px Arial"; ctx.fillStyle = "#d7e8f8";
  ctx.fillText("ESCOLHA SEU VIP NOS BOTÕES  •  PAGAMENTO VALIDADO PELA EQUIPE", w / 2, 930);
  return canvas.toBuffer("image/png");
}
function shopButtons() {
  const rows = [];
  for (let start = 0; start < VIPS.length; start += 5) {
    const row = new ActionRowBuilder();
    VIPS.slice(start, start + 5).forEach(vip => row.addComponents(
      new ButtonBuilder().setCustomId("vip:buy:" + vip.id)
        .setLabel(vip.name.replace(" / ANO NOVO", "").replace(" / VICE PRESIDENTE", "").slice(0, 55) + " • R$ " + vip.price)
        .setStyle(ButtonStyle.Primary)
    ));
    rows.push(row);
  }
  rows.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("vip:view").setLabel("Ver todos os VIPs").setEmoji("💎").setStyle(ButtonStyle.Secondary)
  ));
  return rows;
}
function shopEmbed() {
  return new EmbedBuilder().setColor(0x2776b8)
    .setTitle("LOJA OFICIAL | METRÓPOLE")
    .setDescription("Confira os VIPs na imagem e selecione o botão correspondente para abrir seu atendimento privado. A equipe confirmará o pagamento e liberará o cargo.")
    .setImage("attachment://loja-vips-metropole.png")
    .setFooter({ text: "Metrópole Roleplay • Compras oficiais" });
}
async function publishShop(client, channel) {
  const image = createShopImage();
  const payload = { embeds: [shopEmbed()], components: shopButtons(),
    files: [new AttachmentBuilder(image, { name: "loja-vips-metropole.png" })], allowedMentions: { parse: [] } };
  let message = null;
  if (store.panel?.channelId === channel.id && store.panel?.messageId) {
    message = await channel.messages.fetch(store.panel.messageId).catch(() => null);
  }
  if (message) await message.edit({ ...payload, attachments: [] });
  else message = await channel.send(payload);
  store.panel = { channelId: channel.id, messageId: message.id };
  await saveStore();
  return message;
}
function isStaff(interaction) {
  return Boolean(interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ||
    interaction.memberPermissions?.has(PermissionFlagsBits.ManageRoles) ||
    (SUPPORT_ROLE_ID && interaction.member?.roles?.cache?.has(SUPPORT_ROLE_ID)));
}
async function findOpenVipTicket(guild, userId) {
  const channels = await guild.channels.fetch();
  return channels.find(c => c?.type === ChannelType.GuildText &&
    c.topic?.split(";").includes("ticket-owner:" + userId) &&
    c.topic?.split(";").includes("ticket-type:vip")) || null;
}
async function handleShopInteraction(interaction) {
  if (!interaction.isButton() || !interaction.customId.startsWith("vip:")) return false;
  if (interaction.guildId !== GUILD_ID) {
    await interaction.reply({ content: "Esta loja não está configurada neste servidor.", ephemeral: true });
    return true;
  }
  const [, action, roleId] = interaction.customId.split(":");
  if (action === "view") {
    const list = VIPS.map((vip, index) =>
      "**" + (index + 1) + ". " + vip.name + "** — R$ " + vip.price + ",00\nCargo: <@&" + vip.id + ">"
    ).join("\n\n");
    const embed = new EmbedBuilder()
      .setColor(0x2776b8)
      .setTitle("💎 CATÁLOGO COMPLETO DE VIPs")
      .setDescription(list)
      .setFooter({ text: "Metrópole Roleplay • Selecione um VIP na mensagem da loja para comprar" });
    await interaction.reply({ embeds: [embed], ephemeral: true });
    return true;
  }
  if (action === "buy") {
    const vip = VIPS.find(v => v.id === roleId);
    if (!vip) { await interaction.reply({ content: "Este VIP não está disponível.", ephemeral: true }); return true; }
    await interaction.deferReply({ ephemeral: true });
    const existing = await findOpenVipTicket(interaction.guild, interaction.user.id);
    if (existing) {
      await interaction.editReply({ content: "Você já possui um atendimento de VIP aberto: " + existing.toString() + ". Finalize esse atendimento antes de abrir outro." });
      return true;
    }
    const role = await interaction.guild.roles.fetch(vip.id).catch(() => null);
    if (!role) { await interaction.editReply({ content: "Não encontrei o cargo deste VIP no servidor. Avise a equipe." }); return true; }
    const overwrites = [
      { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks] },
      { id: interaction.client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AttachFiles] },
    ];
    if (SUPPORT_ROLE_ID) overwrites.push({ id: SUPPORT_ROLE_ID, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] });
    const channel = await interaction.guild.channels.create({
      name: "vip-" + interaction.user.username.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 16),
      type: ChannelType.GuildText,
      topic: "ticket-owner:" + interaction.user.id + ";ticket-type:vip;vip-role:" + vip.id,
      permissionOverwrites: overwrites,
      reason: "Compra de " + vip.name + " solicitada por " + interaction.user.tag,
    });
    const embed = new EmbedBuilder().setColor(vip.color.startsWith("#") ? parseInt(vip.color.slice(1), 16) : 0x2776b8)
      .setTitle("SOLICITAÇÃO DE COMPRA | " + vip.name)
      .setDescription("Olá, " + interaction.user.toString() + "! Seu atendimento foi aberto.\n\n**VIP escolhido:** " + vip.name +
        "\n**Valor:** R$ " + vip.price + ",00\n**Cargo:** <@&" + vip.id + ">\n\nAguarde a equipe para receber as instruções de pagamento. Após a confirmação, a equipe poderá liberar seu VIP pelo botão abaixo.")
      .setFooter({ text: "Metrópole Roleplay • Atendimento de compras" });
    const controls = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("vip:confirm:" + vip.id).setLabel("Aprovar pagamento").setEmoji("✅").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId("vip:close").setLabel("Fechar atendimento").setEmoji("🔒").setStyle(ButtonStyle.Danger)
    );
    await channel.send({ content: (SUPPORT_ROLE_ID ? "<@&" + SUPPORT_ROLE_ID + "> " : "") + interaction.user.toString(),
      embeds: [embed], components: [controls], allowedMentions: { users: [interaction.user.id], roles: SUPPORT_ROLE_ID ? [SUPPORT_ROLE_ID] : [] } });
    await interaction.editReply({ content: "Seu atendimento para **" + vip.name + "** foi criado: " + channel.toString() });
    return true;
  }
  if (action === "confirm") {
    if (!isStaff(interaction)) {
      await interaction.reply({ content: "Somente a equipe autorizada pode confirmar pagamentos e entregar VIPs.", ephemeral: true });
      return true;
    }
    const vip = VIPS.find(v => v.id === roleId);
    const ownerId = interaction.channel?.topic?.match(/ticket-owner:(\d+)/)?.[1];
    if (!vip || !ownerId || !interaction.channel?.topic?.includes("ticket-type:vip")) {
      await interaction.reply({ content: "Não consegui validar os dados deste atendimento.", ephemeral: true });
      return true;
    }
    await interaction.deferReply({ ephemeral: true });
    const member = await interaction.guild.members.fetch(ownerId).catch(() => null);
    const role = await interaction.guild.roles.fetch(vip.id).catch(() => null);
    if (!member || !role) {
      await interaction.editReply({ content: "Não encontrei o membro ou o cargo. Verifique se o membro continua no servidor e se o cargo existe." });
      return true;
    }
    const botMember = await interaction.guild.members.fetchMe();
    if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles) || !role.editable) {
      await interaction.editReply({ content: "Não foi possível entregar o VIP: confira a permissão Gerenciar cargos e deixe o cargo do bot acima do cargo VIP na hierarquia." });
      return true;
    }
    if (member.roles.cache.has(role.id)) {
      await interaction.editReply({ content: "Este membro já possui o cargo <@&" + vip.id + ">. Não foi feita uma segunda liberação." });
      return true;
    }
    await member.roles.add(role, "Pagamento de " + vip.name + " aprovado por " + interaction.user.tag);
    const approvedRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("vip:confirm:" + vip.id).setLabel("Pagamento aprovado").setEmoji("✅").setStyle(ButtonStyle.Success).setDisabled(true),
      new ButtonBuilder().setCustomId("vip:close").setLabel("Fechar atendimento").setEmoji("🔒").setStyle(ButtonStyle.Danger)
    );
    await interaction.message.edit({ components: [approvedRow] });
    await interaction.channel.send({
      content: "✅ **Pagamento aprovado!**\nVIP: <@&" + vip.id + ">\nComprador: <@" + ownerId + ">\nAprovado por: <@" + interaction.user.id + ">",
      allowedMentions: { users: [ownerId, interaction.user.id], roles: [vip.id] }
    });
    await interaction.editReply({ content: "Pagamento aprovado e cargo VIP entregue com sucesso a <@" + ownerId + ">." });
    return true;
  }
  if (action === "close") {
    const ownerId = interaction.channel?.topic?.match(/ticket-owner:(\d+)/)?.[1];
    if (interaction.user.id !== ownerId && !isStaff(interaction)) {
      await interaction.reply({ content: "Somente quem abriu o atendimento ou a equipe pode fechá-lo.", ephemeral: true });
      return true;
    }
    await interaction.reply({ content: "Atendimento encerrado. O canal será removido em 5 segundos.", ephemeral: true });
    setTimeout(() => interaction.channel.delete("Atendimento VIP encerrado por " + interaction.user.tag).catch(() => {}), 5000);
    return true;
  }
  return false;
}
function initVipShop(client) {
  loadStore().catch(error => console.error("[VIP SHOP] Erro ao inicializar:", error.message));
  client.once(Events.ClientReady, async readyClient => {
    await loadStore();
    const channel = await readyClient.channels.fetch(SHOP_CHANNEL_ID).catch(() => null);
    if (!channel?.isTextBased() || !channel.isSendable()) {
      console.error("[VIP SHOP] Canal da loja indisponível ou sem permissão:", SHOP_CHANNEL_ID);
      return;
    }
    await publishShop(readyClient, channel).catch(error => console.error("[VIP SHOP] Falha ao publicar loja:", error.message));
  });
}
module.exports = { initVipShop, handleShopInteraction };
