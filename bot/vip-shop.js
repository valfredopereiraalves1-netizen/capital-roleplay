const fs = require("node:fs");
const path = require("node:path");
const {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle,
  ChannelType, EmbedBuilder, Events, PermissionFlagsBits, StringSelectMenuBuilder,
} = require("discord.js");
const { createCanvas } = require("@napi-rs/canvas");
let QRCode;
try {
  QRCode = require("qrcode");
} catch (error) {
  console.warn("[VIP SHOP] qrcode não encontrado. Tentando instalar no ambiente do bot...");
  const { execFileSync } = require("node:child_process");
  execFileSync("npm", ["install", "--no-save", "--no-audit", "--no-fund", "qrcode@1.5.4"], {
    cwd: process.cwd(),
    stdio: "inherit",
    timeout: 120000,
  });
  QRCode = require("qrcode");
}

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
  { id: "1583116852916125766", name: "VIP MATADOR", price: 80, color: "#d93636", emoji: "⚔️" },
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

function emvField(id, value) {
  const text = String(value);
  return id + String(text.length).padStart(2, "0") + text;
}
function crc16(payload) {
  let crc = 0xFFFF;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
    crc &= 0xFFFF;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}
function makePixPayload(vip) {
  const key = (process.env.PIX_KEY || "").trim();
  const name = (process.env.PIX_RECEIVER_NAME || "").trim().slice(0, 25);
  const city = (process.env.PIX_CITY || "").trim().slice(0, 15);
  if (!key || !name || !city) return null;
  const merchant = emvField("00", "br.gov.bcb.pix") + emvField("01", key);
  const payload = emvField("00", "01") + emvField("26", merchant) +
    emvField("52", "0000") + emvField("53", "986") +
    emvField("54", vip.price.toFixed(2)) + emvField("58", "BR") +
    emvField("59", name) + emvField("60", city) +
    emvField("62", emvField("05", "***")) + "6304";
  return payload + crc16(payload);
}

function rounded(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}
function createShopImage() {
  const w = 1200, h = 760, canvas = createCanvas(w, h), ctx = canvas.getContext("2d");
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#061321"); bg.addColorStop(.52, "#12385d"); bg.addColorStop(1, "#07101d");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  const glow = ctx.createRadialGradient(600, 210, 20, 600, 210, 600);
  glow.addColorStop(0, "rgba(75,165,245,.30)"); glow.addColorStop(1, "rgba(75,165,245,0)");
  ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
  ctx.save(); ctx.globalAlpha = .09; ctx.strokeStyle = "#a8d6ff"; ctx.lineWidth = 1;
  for (let x = -h; x < w + h; x += 38) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + h, h); ctx.stroke(); }
  ctx.restore();
  rounded(ctx, 20, 20, w - 40, h - 40, 34, "rgba(3,10,20,.35)", "#527da8");
  rounded(ctx, 46, 46, w - 92, h - 92, 28, "rgba(5,14,26,.65)", "rgba(164,205,245,.25)");
  ctx.textAlign = "center";
  ctx.font = "bold 24px Arial"; ctx.fillStyle = "#a9d5ff";
  ctx.fillText("METRÓPOLE ROLEPLAY  •  LOJA OFICIAL", w / 2, 150);
  ctx.font = "bold 100px Arial"; ctx.fillStyle = "#ffffff";
  ctx.fillText("ÁREA VIP", w / 2, 285);
  rounded(ctx, 440, 320, 320, 4, 2, "#d8b86a");
  ctx.font = "28px Arial"; ctx.fillStyle = "#d3e4f5";
  ctx.fillText("Exclusividade, benefícios e vantagens", w / 2, 395);
  ctx.fillText("para sua experiência na cidade.", w / 2, 438);
  rounded(ctx, 330, 515, 540, 78, 22, "rgba(32,83,130,.48)", "rgba(160,205,245,.55)");
  ctx.font = "bold 25px Arial"; ctx.fillStyle = "#ffffff";
  ctx.fillText("💎  CLIQUE EM  VER VIPs  ABAIXO", w / 2, 563);
  ctx.font = "18px Arial"; ctx.fillStyle = "#9fbad5";
  ctx.fillText("Consulte opções e valores antes de abrir seu atendimento.", w / 2, 655);
  return canvas.toBuffer("image/png");
}
function shopButtons() {
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("vip:view").setLabel("Ver VIPs").setEmoji("💎").setStyle(ButtonStyle.Primary)
  )];
}
function shopEmbed() {
  return new EmbedBuilder().setColor(0x2776b8)
    .setTitle("LOJA OFICIAL | METRÓPOLE")
    .setDescription("Toque em **💎 Ver VIPs** para abrir o catálogo completo com opções, valores e botões de compra. Os detalhes ficam ocultos até você solicitar a visualização.")
    .setImage("https://cdn.discordapp.com/attachments/1581005007270969474/1581703211247734877/D89DF821-9EFF-490C-80B8-279F4A6826EC.gif")
    .setFooter({ text: "Metrópole Roleplay • Compras oficiais" });
}
async function publishShop(client, channel) {
  const payload = { embeds: [shopEmbed()], components: shopButtons(),
    allowedMentions: { parse: [] } };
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
  if (interaction.isChatInputCommand() && interaction.commandName === "pagamento") {
    if (!isStaff(interaction)) {
      await interaction.reply({ content: "Somente a equipe pode escolher e publicar um pagamento.", ephemeral: true });
      return true;
    }
    const menu = new StringSelectMenuBuilder()
      .setCustomId("vip:staffpayment:select")
      .setPlaceholder("Escolha o VIP que será anunciado")
      .addOptions(VIPS.map(vip => ({
        label: vip.name.slice(0, 100),
        description: "Publicar forma de pagamento • R$ " + vip.price + ",00",
        value: vip.id,
        emoji: "💳",
      })));
    await interaction.reply({
      content: "**PUBLICAR PAGAMENTO | METRÓPOLE**\nEscolha abaixo qual VIP deseja anunciar. Somente a equipe consegue usar esta seleção; o pagamento será publicado no canal atual.",
      components: [new ActionRowBuilder().addComponents(menu)],
      ephemeral: true,
    });
    return true;
  }
  if (interaction.isStringSelectMenu() && interaction.customId === "vip:staffpayment:select") {
    if (interaction.guildId !== GUILD_ID || !isStaff(interaction)) {
      await interaction.reply({ content: "Somente a equipe autorizada pode escolher e publicar pagamentos.", ephemeral: true });
      return true;
    }
    const vip = VIPS.find(item => item.id === interaction.values[0]);
    if (!vip) {
      await interaction.reply({ content: "VIP inválido. Execute /pagamento novamente.", ephemeral: true });
      return true;
    }
    await interaction.deferUpdate();
    const pixPayload = makePixPayload(vip);
    const paymentEmbed = new EmbedBuilder()
      .setColor(vip.color.startsWith("#") ? parseInt(vip.color.slice(1), 16) : 0x2776b8)
      .setTitle("💳 PAGAMENTO DISPONÍVEL | " + vip.name)
      .setDescription("**VIP:** " + vip.name + "\n**Valor:** R$ " + vip.price.toFixed(2).replace(".", ",") +
        (pixPayload
          ? "\n**Recebedor:** " + process.env.PIX_RECEIVER_NAME.trim() + "\n**Cidade:** " + process.env.PIX_CITY.trim() +
            "\n\nEscaneie o QR Code ou toque em **Copiar chave PIX**. Depois, abra um ticket na loja e envie o comprovante. A equipe conferirá o pagamento antes de liberar o cargo."
          : "\n\n⚠️ **PIX ainda não configurado.** A equipe responsável precisa cadastrar PIX_KEY, PIX_RECEIVER_NAME e PIX_CITY nas variáveis privadas do Fadehost."));
    const files = [];
    const components = [];
    if (pixPayload) {
      const qrBuffer = await QRCode.toBuffer(pixPayload, { type: "png", width: 420, margin: 2, errorCorrectionLevel: "M" });
      files.push(new AttachmentBuilder(qrBuffer, { name: "pix-qr.png" }));
      paymentEmbed.setImage("attachment://pix-qr.png");
      components.push(new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("vip:pixkey:" + vip.id)
          .setLabel("Copiar chave PIX").setEmoji("📋").setStyle(ButtonStyle.Secondary)
      ));
    }
    const published = await interaction.channel.send({
      embeds: [paymentEmbed],
      files,
      components,
      allowedMentions: { parse: [] },
    });
    await interaction.followUp({
      content: "Pagamento de **" + vip.name + "** publicado com sucesso neste canal: " + published.url,
      ephemeral: true,
    });
    return true;
  }
  if (!interaction.isButton() || !interaction.customId.startsWith("vip:")) return false;
  if (interaction.guildId !== GUILD_ID) {
    await interaction.reply({ content: "Esta loja não está configurada neste servidor.", ephemeral: true });
    return true;
  }
  const [, action, roleId, ticketChannelId] = interaction.customId.split(":");
  if (action === "view") {
    const list = VIPS.map((vip, index) =>
      "**" + (index + 1) + ". " + vip.name + "** — R$ " + vip.price + ",00\nCargo: <@&" + vip.id + ">"
    ).join("\n\n");
    const embed = new EmbedBuilder()
      .setColor(0x2776b8)
      .setTitle("💎 CATÁLOGO COMPLETO DE VIPs")
      .setDescription(list + "\n\n**Para comprar:** selecione um dos botões abaixo. O bot abrirá um atendimento privado.")
      .setFooter({ text: "Metrópole Roleplay • Catálogo visível somente para você" });
    const purchaseRows = [];
    for (let start = 0; start < VIPS.length; start += 5) {
      const row = new ActionRowBuilder();
      VIPS.slice(start, start + 5).forEach(vip => row.addComponents(
        new ButtonBuilder().setCustomId("vip:buy:" + vip.id)
          .setLabel(vip.name.replace(" / ANO NOVO", "").replace(" / VICE PRESIDENTE", "").slice(0, 45) + " • R$ " + vip.price)
          .setStyle(ButtonStyle.Primary)
      ));
      purchaseRows.push(row);
    }
    await interaction.reply({ embeds: [embed], components: purchaseRows, ephemeral: true });
    return true;
  }
  if (action === "buy") {
    const vip = VIPS.find(v => v.id === roleId);
    if (!vip) { await interaction.reply({ content: "Este VIP não está disponível.", ephemeral: true }); return true; }
    await interaction.deferReply({ ephemeral: true });
    const existing = await findOpenVipTicket(interaction.guild, interaction.user.id);
    if (existing) {
      const existingVipId = existing.topic?.match(/vip-role:(\d+)/)?.[1];
      const existingVip = VIPS.find(v => v.id === existingVipId);
      if (existingVip) {
        const paymentButton = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("vip:payment:" + existingVip.id + ":" + existing.id)
            .setLabel("Pagamento").setEmoji("💳").setStyle(ButtonStyle.Success)
        );
        await existing.send({
          content: "💳 **Consulte aqui a forma de pagamento do seu VIP:**",
          components: [paymentButton],
          allowedMentions: { parse: [] }
        });
      }
      await interaction.editReply({
        content: "Você já possui um atendimento de VIP aberto: " + existing.toString() +
          ". Adicionei o botão **Pagamento** dentro do próprio ticket.",
      });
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
      parent: "1581704284284919920",
      topic: "ticket-owner:" + interaction.user.id + ";ticket-type:vip;vip-role:" + vip.id,
      permissionOverwrites: overwrites,
      reason: "Compra de " + vip.name + " solicitada por " + interaction.user.tag,
    });
    const embed = new EmbedBuilder().setColor(vip.color.startsWith("#") ? parseInt(vip.color.slice(1), 16) : 0x2776b8)
      .setTitle("SOLICITAÇÃO DE COMPRA | " + vip.name)
      .setDescription("Olá, " + interaction.user.toString() + "! Seu atendimento foi aberto.\n\n**VIP escolhido:** " + vip.name +
        "\n**Valor:** R$ " + vip.price + ",00\n**Cargo:** <@&" + vip.id + ">\n\nConfira a área de pagamento abaixo. Depois de pagar, envie o comprovante neste ticket. A equipe verificará o pagamento antes de liberar o VIP.")
      .setFooter({ text: "Metrópole Roleplay • Atendimento de compras" });
    const pixPayload = makePixPayload(vip);
    const paymentEmbed = new EmbedBuilder().setColor(0x2776b8)
      .setTitle("💳 ÁREA DE PAGAMENTO")
      .setDescription("**Produto:** " + vip.name + "\n**Total:** R$ " + vip.price.toFixed(2).replace(".", ",") +
        (pixPayload ? "\n**Recebedor:** " + process.env.PIX_RECEIVER_NAME.trim() + "\n**Cidade:** " + process.env.PIX_CITY.trim() +
          "\n\nEscaneie o QR Code ou toque em **Copiar chave PIX**. Após pagar, envie o comprovante aqui no ticket."
          : "\n\n⚠️ **PIX ainda não configurado.** A equipe responsável precisa cadastrar PIX_KEY, PIX_RECEIVER_NAME e PIX_CITY nas variáveis privadas do Fadehost antes de receber pagamentos."));
    const files = [];
    if (pixPayload) {
      const qrBuffer = await QRCode.toBuffer(pixPayload, { type: "png", width: 420, margin: 2, errorCorrectionLevel: "M" });
      files.push(new AttachmentBuilder(qrBuffer, { name: "pix-qr.png" }));
      paymentEmbed.setImage("attachment://pix-qr.png");
    }
    const controls = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("vip:confirm:" + vip.id).setLabel("Aprovar pagamento").setEmoji("✅").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId("vip:close").setLabel("Fechar atendimento").setEmoji("🔒").setStyle(ButtonStyle.Danger)
    );
    const paymentRows = [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("vip:payment:" + vip.id + ":" + channel.id)
        .setLabel("Ver formas de pagamento").setEmoji("💳").setStyle(ButtonStyle.Primary)
    )];
    if (pixPayload) paymentRows.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("vip:pixkey:" + vip.id).setLabel("Copiar chave PIX").setEmoji("📋").setStyle(ButtonStyle.Secondary)
    ));
    await channel.send({ content: (SUPPORT_ROLE_ID ? "<@&" + SUPPORT_ROLE_ID + "> " : "") + interaction.user.toString(),
      embeds: [embed, paymentEmbed], files, components: [...paymentRows, controls],
      allowedMentions: { users: [interaction.user.id], roles: SUPPORT_ROLE_ID ? [SUPPORT_ROLE_ID] : [] } });
    await interaction.editReply({ content: "Seu atendimento para **" + vip.name + "** foi criado: " + channel.toString() });
    return true;
  }
  if (action === "publicpayment") {
    if (!isStaff(interaction)) {
      await interaction.reply({ content: "Somente a equipe pode escolher e publicar formas de pagamento. Peça à equipe para usar /pagamento.", ephemeral: true });
      return true;
    }
    const vip = VIPS.find(v => v.id === roleId);
    if (!vip) {
      await interaction.reply({ content: "Este VIP não está disponível.", ephemeral: true });
      return true;
    }
    const pixPayload = makePixPayload(vip);
    const paymentEmbed = new EmbedBuilder().setColor(0x2776b8)
      .setTitle("💳 PAGAMENTO | " + vip.name)
      .setDescription("**Produto:** " + vip.name + "\n**Total:** R$ " + vip.price.toFixed(2).replace(".", ",") +
        (pixPayload
          ? "\n**Recebedor:** " + process.env.PIX_RECEIVER_NAME.trim() + "\n**Cidade:** " + process.env.PIX_CITY.trim() +
            "\n\nEscaneie o QR Code ou copie a chave PIX. Depois, abra um ticket na loja e envie o comprovante. A liberação é feita após conferência da equipe."
          : "\n\n⚠️ **PIX ainda não configurado.** A equipe responsável precisa cadastrar as variáveis privadas de pagamento no Fadehost."));
    const files = [];
    const components = [];
    if (pixPayload) {
      const qrBuffer = await QRCode.toBuffer(pixPayload, { type: "png", width: 420, margin: 2, errorCorrectionLevel: "M" });
      files.push(new AttachmentBuilder(qrBuffer, { name: "pix-qr.png" }));
      paymentEmbed.setImage("attachment://pix-qr.png");
      components.push(new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("vip:pixkey:" + vip.id).setLabel("Copiar chave PIX").setEmoji("📋").setStyle(ButtonStyle.Secondary)
      ));
    }
    await interaction.reply({ embeds: [paymentEmbed], files, components, ephemeral: true });
    return true;
  }
  if (action === "payment") {
    const channel = await interaction.guild.channels.fetch(ticketChannelId).catch(() => null);
    const ownerId = channel?.topic?.match(/ticket-owner:(\d+)/)?.[1];
    const ticketVipId = channel?.topic?.match(/vip-role:(\d+)/)?.[1];
    const vip = VIPS.find(v => v.id === roleId && v.id === ticketVipId);
    if (!channel || channel.type !== ChannelType.GuildText || ownerId !== interaction.user.id ||
        !channel.topic?.includes("ticket-type:vip") || !vip) {
      await interaction.reply({ content: "Não consegui validar seu atendimento. Abra o ticket correspondente e tente novamente.", ephemeral: true });
      return true;
    }
    const pixPayload = makePixPayload(vip);
    const paymentEmbed = new EmbedBuilder().setColor(0x2776b8)
      .setTitle("💳 PAGAMENTO | " + vip.name)
      .setDescription("**Produto:** " + vip.name + "\n**Total:** R$ " + vip.price.toFixed(2).replace(".", ",") +
        (pixPayload
          ? "\n**Recebedor:** " + process.env.PIX_RECEIVER_NAME.trim() + "\n**Cidade:** " + process.env.PIX_CITY.trim() +
            "\n\nEscaneie o QR Code ou use o botão para copiar a chave PIX. Depois, envie o comprovante no ticket " + channel.toString() + "."
          : "\n\n⚠️ **PIX ainda não configurado.** A equipe responsável precisa cadastrar as variáveis privadas de pagamento no Fadehost."));
    const files = [];
    const components = [];
    if (pixPayload) {
      const qrBuffer = await QRCode.toBuffer(pixPayload, { type: "png", width: 420, margin: 2, errorCorrectionLevel: "M" });
      files.push(new AttachmentBuilder(qrBuffer, { name: "pix-qr.png" }));
      paymentEmbed.setImage("attachment://pix-qr.png");
      components.push(new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("vip:pixkey:" + vip.id).setLabel("Copiar chave PIX").setEmoji("📋").setStyle(ButtonStyle.Secondary)
      ));
    }
    await interaction.reply({ embeds: [paymentEmbed], files, components, ephemeral: true });
    return true;
  }
  if (action === "pixkey") {
    const vip = VIPS.find(v => v.id === roleId);
    const key = (process.env.PIX_KEY || "").trim();
    if (!vip || !key || !makePixPayload(vip)) {
      await interaction.reply({ content: "A chave PIX ainda não está configurada. Avise a equipe.", ephemeral: true });
      return true;
    }
    await interaction.reply({ content: "**Chave PIX para " + vip.name + ":**\n\u0060" + key + "\u0060\n**Valor:** R$ " + vip.price.toFixed(2).replace(".", ","), ephemeral: true });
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
