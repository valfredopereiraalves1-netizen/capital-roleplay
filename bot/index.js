require("dotenv").config();

const http = require("node:http");
const crypto = require("node:crypto");

const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
} = require("discord.js");

const { joinVoiceChannel, entersState, VoiceConnectionStatus } = require("@discordjs/voice");

const { sorteioCommand, handleGiveawayInteraction } = require("./giveaways");
const { rankingCommand, initRankingTracking, handleRankingInteraction } = require("./rankings");
const { nitroFreeCommand, initNitroFree, handleNitroFreeInteraction } = require("./nitro-free");
const { initVipShop, handleShopInteraction } = require("./vip-shop");

const TOKEN = process.env.DISCORD_TOKEN || process.env.DISCORD_BOT_TOKEN || process.env.BOT_TOKEN;
const GUILD_ID = process.env.GUILD_ID || "1553568779282419764";
const SUPPORT_ROLE_ID = process.env.SUPPORT_ROLE_ID;
const TICKET_GIF_URL = "https://cdn.discordapp.com/attachments/1571254102888026207/1581823255524806937/A8C6C547-1B23-4864-8246-9E0F24B4D2DB.gif";
const TICKET_CATEGORY_NAME = "🎫・TICKETS";
const WELCOME_CHANNEL_ID = "1571254628853743778";
const WELCOME_GIF_URL = "https://cdn.discordapp.com/attachments/1571251205391523910/1580242577913942026/93F19115-B605-4611-BC58-9D52217E0809.gif?ex=6b1c1496&is=6b1ac316&hm=b54799cf0c3fb04945ba87b0895f989c357742e1d9b42d8630945622f0a2583b&";
const DEVELOPMENT_CHANNEL_ID = "1580059306773057546";
const developmentTasks = [
  "Terminar de melhorar o minimapa",
  "Melhorar o visual do painel admin",
  "Aplicar adaptabilidade no visual do painel admin",
  "Remover o antigo sistema de configurações",
  "Remover o sistema antigo de inventário",
  "Criar o novo inventário",
  "Aplicar funcionalidades no novo inventário",
  "Criar tela de morte estilo GTA RP, com desmaio, temporizador, luz diminuindo e batimentos decorativos",
];
function canUseDevelopmentPanel(interaction) {
  return interaction.channelId === DEVELOPMENT_CHANNEL_ID &&
    interaction.channel?.permissionsFor(interaction.user)?.has(PermissionFlagsBits.ViewChannel);
}

const taskStatuses = [
  { id: "pending", label: "Pendente", style: ButtonStyle.Secondary },
  { id: "doing", label: "Em andamento", style: ButtonStyle.Primary },
  { id: "done", label: "Concluída", style: ButtonStyle.Success },
  { id: "blocked", label: "Bloqueada", style: ButtonStyle.Danger },
];

function developmentPanel(statuses = developmentTasks.map(() => "pending"), tasks = developmentTasks) {
  const counts = { pending: 0, doing: 0, done: 0, blocked: 0 };
  statuses.forEach((status) => { counts[status] = (counts[status] || 0) + 1; });
  const statusLabel = (id) => taskStatuses.find((status) => status.id === id)?.label || "Pendente";
  const description = tasks.map((task, index) =>
    "**" + (index + 1) + ". " + task + "**\n" +
    "Status: **" + statusLabel(statuses[index]) + "**"
  ).join("\n\n");
  const embed = new EmbedBuilder()
    .setColor(0x1677d2)
    .setTitle("METRÓPOLE RP | Desenvolvimento")
    .setDescription(description)
    .addFields({
      name: "Progresso",
      value: "**" + counts.done + "/" + developmentTasks.length + " concluídas**\n" +
        "Em andamento: " + counts.doing + " • Pendentes: " + counts.pending + " • Bloqueadas: " + counts.blocked,
    })
    .setFooter({ text: "Membros com acesso ao canal podem alterar status e editar tarefas." });
  const rows = [];
  for (let start = 0; start < tasks.length; start += 4) {
    const row = new ActionRowBuilder();
    for (let index = start; index < Math.min(start + 4, tasks.length); index++) {
      const status = taskStatuses.find((item) => item.id === statuses[index]) || taskStatuses[0];
      row.addComponents(new ButtonBuilder()
        .setCustomId("devtask:" + index + ":" + status.id)
        .setLabel((index + 1) + ". " + status.label)
        .setStyle(status.style));
    }
    rows.push(row);
  }
  rows.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("devtask:edit")
      .setLabel("Editar tarefas")
      .setEmoji("✏️")
      .setStyle(ButtonStyle.Secondary)
  ));
  return { embeds: [embed], components: rows };
}

function getPanelTasks(message) {
  const description = message.embeds?.[0]?.description || "";
  const matches = [...description.matchAll(/\*\*\d+\. ([^*]+)\*\*\nStatus:/g)];
  return matches.length === developmentTasks.length ? matches.map((match) => match[1]) : [...developmentTasks];
}

function getPanelStatuses(message) {
  const statuses = developmentTasks.map(() => "pending");
  for (const row of message.components) {
    for (const component of row.components) {
      const match = component.customId?.match(/^devtask:(\d+):(pending|doing|done|blocked)$/);
      if (match) statuses[Number(match[1])] = match[2];
    }
  }
  return statuses;
}

function nextTaskStatus(current) {
  const index = taskStatuses.findIndex((status) => status.id === current);
  return taskStatuses[(index + 1) % taskStatuses.length].id;
}


if (!TOKEN) {
  console.error("ERRO: configure DISCORD_TOKEN nas variáveis de ambiente da Fadehost.");
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildInvites] });
const farmCallConnections = new Map();
const verificationReady = import("./verification.mjs").then(({ initVerification }) => initVerification(client));
initRankingTracking(client);
initNitroFree(client);
initVipShop(client);

const ticketTypes = [
  { id: "suporte", label: "Suporte geral", emoji: "🛠️" },
  { id: "denuncia", label: "Denúncia", emoji: "🚨" },
  { id: "equipe", label: "Assuntos da equipe", emoji: "🛡️" },
];
const purchaseType = { id: "compras", label: "Compras", emoji: "🛒" };
const aiServerDrafts = new Map();
async function generateAiServerStructure(prompt) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY não está configurada na hospedagem.");
  const configuredModel = process.env.GEMINI_MODEL;
  const model = !configuredModel || configuredModel === "gemini-2.5-flash"
    ? "gemini-3.5-flash-lite"
    : configuredModel;
  const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(apiKey);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{
          text: 'Responda somente com JSON válido neste formato: {"roles":["Nome"],"categories":[{"name":"Nome","channels":[{"name":"canal","type":"text ou voice"}]}]}. Máximo 15 cargos, 10 categorias e 50 canais no total. Não inclua permissões administrativas nos cargos. Use nomes apropriados e seguros.'
        }]
      },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.5, maxOutputTokens: 2500, responseMimeType: "application/json" }
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.error?.message || "Falha na API Gemini: HTTP " + response.status;
    throw new Error(message);
  }
  let raw = data.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("").trim();
  if (!raw) throw new Error(data.promptFeedback?.blockReason
    ? "A solicitação foi bloqueada pelos filtros de segurança do Gemini."
    : "A IA não retornou uma estrutura.");
  const fence = String.fromCharCode(96).repeat(3);
  raw = raw.replace(new RegExp("^" + fence + "(?:json)?\\s*", "i"), "")
    .replace(new RegExp("\\s*" + fence + "$"), "").trim();
  const result = JSON.parse(raw);
  if (!Array.isArray(result.roles) || !Array.isArray(result.categories)) throw new Error("Resposta da IA incompleta.");
  result.roles = result.roles.slice(0,15).map(v => String(v).trim()).filter(Boolean);
  result.categories = result.categories.slice(0,10).map(c => ({
    name: String(c.name || "categoria").trim().slice(0,90),
    channels: (Array.isArray(c.channels) ? c.channels : []).slice(0,10).map(ch => ({
      name: String(ch.name || "canal").toLowerCase().replace(/[^a-z0-9-]/g,"-").replace(/-+/g,"-").slice(0,90),
      type: ch.type === "voice" ? "voice" : "text"
    }))
  }));
  const count = result.categories.reduce((n,c) => n + c.channels.length, 0);
  if (!result.categories.length || count > 50) throw new Error("Estrutura fora dos limites permitidos.");
  return result;
}
function aiStructurePreview(data) {
  const roles = data.roles.map(v => "• " + v).join("\n") || "Nenhum";
  const cats = data.categories.map(c => "**" + c.name + "**\n" + c.channels.map(ch => (ch.type === "voice" ? "🔊 " : "# ") + ch.name).join("\n")).join("\n\n");
  return new EmbedBuilder().setColor(0x1677d2).setTitle("Estrutura gerada pela IA")
    .setDescription(("**Cargos**\n" + roles + "\n\n**Categorias e canais**\n" + cats).slice(0,4000))
    .setFooter({text:"A estrutura será criada neste servidor após sua confirmação."});
}


const panelCommand = new SlashCommandBuilder()
  .setName("painel-tickets")
  .setDescription("Publica o painel geral de atendimento.")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);

const paymentCommand = new SlashCommandBuilder()
  .setName("pagamento")
  .setDescription("Publica o painel para os membros consultarem as formas de pagamento dos VIPs.");

const purchasesCommand = new SlashCommandBuilder()
  .setName("compras")
  .setDescription("Abre um atendimento privado para assuntos de compras.");

const developmentCommand = new SlashCommandBuilder()
  .setName("painel-desenvolvimento")
  .setDescription("Publica o painel de acompanhamento do desenvolvimento do RP.");

const toolsPanelCommand = new SlashCommandBuilder()
  .setName("ferramentas")
  .setDescription("Exibe o catálogo de ferramentas importado do projeto 11M.");

async function registerCommands() {
  const rest = new REST({ version: "10" }).setToken(TOKEN);
  const verification = await verificationReady;
  const body = [panelCommand.toJSON(), paymentCommand.toJSON(), purchasesCommand.toJSON(), developmentCommand.toJSON(), toolsPanelCommand.toJSON(), sorteioCommand.toJSON(), rankingCommand.toJSON(), nitroFreeCommand.toJSON(), verification.command.toJSON()];
  if (GUILD_ID) {
    await rest.put(Routes.applicationGuildCommands(client.application.id, GUILD_ID), { body });
    console.log("Comandos /painel-tickets, /compras e /painel-desenvolvimento registrados no servidor", GUILD_ID);
  } else {
    await rest.put(Routes.applicationCommands(client.application.id), { body });
    console.log("Comandos globais /painel-tickets, /compras e /painel-desenvolvimento registrados.");
  }
}

function panelRows() {
  return [
    new ActionRowBuilder().addComponents(
      ticketTypes.map((t) =>
        new ButtonBuilder()
          .setCustomId("ticket:create:" + t.id)
          .setLabel(t.label)
          .setEmoji(t.emoji)
          .setStyle(ButtonStyle.Primary)
      )
    ),
  ];
}

function closeRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("ticket:close")
      .setLabel("Fechar ticket")
      .setEmoji("🔒")
      .setStyle(ButtonStyle.Danger)
  );
}

function safeChannelPart(value) {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").slice(0, 18) || "membro";
}

async function getTicketCategory(guild) {
  const channels = await guild.channels.fetch();
  const existing = channels.find((channel) =>
    channel && channel.type === ChannelType.GuildCategory &&
    channel.name === TICKET_CATEGORY_NAME
  );
  if (existing) { console.log("[TICKETS] Categoria encontrada:", existing.id); return existing; }

  console.log("[TICKETS] Criando categoria dedicada:", TICKET_CATEGORY_NAME);
  const category = await guild.channels.create({
    name: TICKET_CATEGORY_NAME,
    type: ChannelType.GuildCategory,
    reason: "Categoria automática dos tickets do Metrópole Roleplay",
  });
  console.log("[TICKETS] Categoria criada:", category.id);
  return category;
}

async function findOpenTicket(guild, userId) {
  const channels = await guild.channels.fetch();
  const ownerMarker = "ticket-owner:" + userId;
  return channels.find((channel) =>
    channel &&
    typeof channel.id === "string" &&
    /^\d{17,20}$/.test(channel.id) &&
    channel.type === ChannelType.GuildText &&
    channel.topic?.split(";").includes(ownerMarker)
  ) || null;
}

function existingTicketMessage(guild, channel) {
  const channelLink = "https://discord.com/channels/" + guild.id + "/" + channel.id;
  return "⛔ Você já possui um ticket aberto!\n\n" +
    "Seu atendimento atual é: <#" + channel.id + "> (**#" + channel.name + "**).\n" +
    "Acesse: " + channelLink + "\n\n" +
    "Feche esse atendimento antes de abrir outro.";
}

client.once(Events.ClientReady, async (readyClient) => {
  console.log("BOT METRÓPOLE online como " + readyClient.user.tag);
  try {
    await registerCommands();
  } catch (error) {
    console.error("Falha ao registrar comandos:", error);
  }
});

client.on(Events.GuildMemberAdd, async (member) => {
  const AUTO_ROLE_ID = "1571474203675328552";

  // Cargo automático com validação explícita de servidor, cargo, permissão e hierarquia.
  try {
    if (member.guild.id !== GUILD_ID) {
      throw new Error("Evento recebido em servidor inesperado: " + member.guild.id);
    }

    const role = await member.guild.roles.fetch(AUTO_ROLE_ID);
    if (!role) {
      throw new Error("O cargo " + AUTO_ROLE_ID + " não existe neste servidor.");
    }

    const botMember = await member.guild.members.fetchMe();
    if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
      throw new Error("O bot não possui a permissão Gerenciar cargos.");
    }
    if (!role.editable) {
      throw new Error("O cargo está acima do cargo mais alto do bot ou é gerenciado pelo Discord. Mova o cargo do bot para cima dele.");
    }

    await member.roles.add(role, "Cargo automático ao entrar no Metrópole RP");
    console.log("[AUTO ROLE] SUCESSO: cargo " + role.name + " (" + AUTO_ROLE_ID + ") atribuído a " + member.user.tag);
  } catch (error) {
    console.error("[AUTO ROLE] FALHA AO ATRIBUIR CARGO:", {
      servidor: member.guild?.id,
      usuario: member.user?.tag,
      cargo: AUTO_ROLE_ID,
      mensagem: error?.message,
      codigo: error?.code,
      dica: "Verifique o intent GuildMembers no Developer Portal e a permissão/hierarquia Gerenciar cargos.",
    });
  }

  // Boas-vindas completas no canal original.
  try {
    const channel = await member.client.channels.fetch(WELCOME_CHANNEL_ID);
    if (!channel || !channel.isTextBased()) {
      throw new Error("Canal de boas-vindas completo não encontrado ou não é de texto: " + WELCOME_CHANNEL_ID);
    }

    const welcome = new EmbedBuilder()
      .setColor(0x1677d2)
      .setTitle("BEM-VINDO(A) À METRÓPOLE")
      .setDescription(
        "Seja muito bem-vindo(a)!\n\n" +
        "Esperamos que você tenha uma ótima experiência no Metrópole Roleplay. " +
        "Confira as orientações do servidor e aproveite!"
      )
      .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
      .setImage(WELCOME_GIF_URL)
      .setFooter({ text: "Metrópole Roleplay • Boas-vindas" });

    await channel.send({
      content: member.toString(),
      embeds: [welcome],
      allowedMentions: { users: [member.id] },
    });
    console.log("[WELCOME] Mensagem completa enviada para:", member.user.tag);
  } catch (error) {
    console.error("[WELCOME] Erro na mensagem completa:", {
      user: member.user?.tag,
      message: error?.message,
      code: error?.code,
    });
  }

  // Mensagem curta no segundo canal, independente do resultado acima.
  try {
    const shortChannel = await member.client.channels.fetch("1571261015902126231");
    if (!shortChannel || !shortChannel.isTextBased()) {
      throw new Error("Canal da mensagem curta não encontrado ou não é de texto.");
    }
    await shortChannel.send({
      content: member.toString() + " Seja bem-vindo(a) ao Metrópole RP! Aproveite a cidade e divirta-se.",
      allowedMentions: { users: [member.id] },
    });
    console.log("[WELCOME] Mensagem curta enviada para:", member.user.tag);
  } catch (error) {
    console.error("[WELCOME] Erro na mensagem curta:", {
      user: member.user?.tag,
      message: error?.message,
      code: error?.code,
    });
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  const startedAt = Date.now();
  const interactionLabel = interaction.isChatInputCommand()
    ? "/" + interaction.commandName
    : interaction.isButton()
      ? "button:" + interaction.customId
      : "type:" + interaction.type;

  console.log("[INTERACTION] recebida", {
    label: interactionLabel,
    user: interaction.user?.tag,
    guild: interaction.guildId,
    interactionId: interaction.id,
  });

  try {
    if (await handleGiveawayInteraction(interaction)) return;
    if (await handleRankingInteraction(interaction)) return;
    if (await handleNitroFreeInteraction(interaction)) return;
    if (await handleShopInteraction(interaction)) return;

    if (interaction.isChatInputCommand() && interaction.commandName === "painel-desenvolvimento") {
      if (interaction.channelId !== DEVELOPMENT_CHANNEL_ID ||
          !interaction.channel?.permissionsFor(interaction.user)?.has(PermissionFlagsBits.ViewChannel)) {
        await interaction.reply({ content: "Este comando só pode ser usado por quem tem acesso ao canal do painel de desenvolvimento.", ephemeral: true });
        return;
      }
      await interaction.deferReply({ ephemeral: true });
      const developmentChannel = await client.channels.fetch(DEVELOPMENT_CHANNEL_ID);
      if (!developmentChannel || !developmentChannel.isTextBased() || !developmentChannel.isSendable()) {
        await interaction.editReply({ content: "Não consegui acessar o canal configurado para o painel de desenvolvimento. Confira o ID e as permissões do bot." });
        return;
      }
      await developmentChannel.send(developmentPanel());
      await interaction.editReply({ content: "Painel de desenvolvimento publicado no canal <#" + DEVELOPMENT_CHANNEL_ID + ">." });
      return;
    }

    if (interaction.isChatInputCommand() && interaction.commandName === "painel-tickets") {
      await interaction.deferReply({ ephemeral: true });
      console.log("[INTERACTION] confirmada", interactionLabel);
      const embed = new EmbedBuilder()
        .setColor(0x1677d2)
        .setImage(TICKET_GIF_URL)
        .setFooter({ text: "METRÓPOLE ROLEPLAY • CENTRAL DE ATENDIMENTO" });

      if (!interaction.channel || !interaction.channel.isTextBased()) {
        await interaction.editReply({ content: "Não consegui identificar um canal de texto para publicar o painel." });
        return;
      }

      await interaction.channel.send({
        content: "**🎫 CENTRAL DE ATENDIMENTO | METRÓPOLE**\n*Metrópole Roleplay*\n\nPrecisa de ajuda? Selecione abaixo o tipo de atendimento.\nNossa equipe responderá assim que possível.\n\n**Escolha uma opção para continuar:**",
        embeds: [embed],
        components: panelRows(),
        allowedMentions: { parse: [] },
      });
      await interaction.editReply({ content: "Painel de atendimento publicado neste canal." });
      console.log("[INTERACTION] concluída", interactionLabel, Date.now() - startedAt + "ms");
      return;
    }

    if (interaction.isChatInputCommand() && interaction.commandName === "compras") {
      await interaction.deferReply({ ephemeral: true });
      console.log("[INTERACTION] confirmada", interactionLabel);
      const type = purchaseType;
      const existing = await findOpenTicket(interaction.guild, interaction.user.id);
      if (existing) {
        await interaction.editReply({
          content: existingTicketMessage(interaction.guild, existing),
        });
        return;
      }

      const overwrites = [
        { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks] },
        { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AttachFiles] },
      ];
      if (SUPPORT_ROLE_ID) overwrites.push({
        id: SUPPORT_ROLE_ID,
        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
      });

      const ticketCategory = await getTicketCategory(interaction.guild);
      const options = {
        name: "compras-" + safeChannelPart(interaction.user.username),
        type: ChannelType.GuildText,
        topic: "ticket-owner:" + interaction.user.id + ";ticket-type:compras",
        permissionOverwrites: overwrites,
        reason: "Atendimento de compras aberto por " + interaction.user.tag,
      };
      options.parent = ticketCategory.id;
      const channel = await interaction.guild.channels.create(options);
      const welcome = new EmbedBuilder()
        .setColor(0x1677d2)
        .setTitle("Atendimento de compras aberto")
        .setDescription("Olá, " + interaction.user.toString() + "! Explique sua dúvida ou solicitação de compra. Nossa equipe responderá assim que possível.")
        .setFooter({ text: "Metrópole Roleplay • Para encerrar, use o botão abaixo" });
      await channel.send({
        content: SUPPORT_ROLE_ID ? "<@&" + SUPPORT_ROLE_ID + "> " + interaction.user.toString() : interaction.user.toString(),
        embeds: [welcome],
        components: [closeRow()],
        allowedMentions: { users: [interaction.user.id], roles: SUPPORT_ROLE_ID ? [SUPPORT_ROLE_ID] : [] },
      });
      await channel.send({ embeds: [new EmbedBuilder().setImage(TICKET_GIF_URL)] });
      console.log("[TICKETS] GIF enviado no canal:", channel.id);
      await interaction.editReply({ content: "Seu atendimento de compras foi criado: " + channel.toString() });
      return;
    }

    if (interaction.isButton() && interaction.customId === "devtask:edit") {
      if (!canUseDevelopmentPanel(interaction)) {
        await interaction.reply({ content: "Somente membros com acesso ao canal do painel podem editar estas tarefas.", ephemeral: true });
        return;
      }
      const menu = new StringSelectMenuBuilder()
        .setCustomId("devtask:edit-select:" + interaction.message.id)
        .setPlaceholder("Selecione a tarefa que deseja editar")
        .addOptions(getPanelTasks(interaction.message).map((task, index) => ({
          label: (index + 1) + ". " + task.slice(0, 85),
          value: String(index),
        })));
      await interaction.reply({
        content: "Escolha abaixo qual tarefa deseja alterar:",
        components: [new ActionRowBuilder().addComponents(menu)],
        ephemeral: true,
      });
      return;
    }

    if (interaction.isStringSelectMenu() && interaction.customId.startsWith("devtask:edit-select:")) {
      if (!canUseDevelopmentPanel(interaction)) {
        await interaction.reply({ content: "Somente membros com acesso ao canal do painel podem editar estas tarefas.", ephemeral: true });
        return;
      }
      const panelMessageId = interaction.customId.split(":")[2];
      const index = Number(interaction.values[0]);
      const panelMessage = await interaction.channel.messages.fetch(panelMessageId);
      const tasks = getPanelTasks(panelMessage);
      if (!Number.isInteger(index) || index < 0 || index >= tasks.length) {
        await interaction.reply({ content: "Tarefa inválida.", ephemeral: true });
        return;
      }
      const modal = new ModalBuilder()
        .setCustomId("devtask:edit-modal:" + panelMessageId + ":" + index)
        .setTitle("Editar tarefa " + (index + 1));
      const input = new TextInputBuilder()
        .setCustomId("devtask-edit-name")
        .setLabel("Novo nome da tarefa")
        .setStyle(TextInputStyle.Paragraph)
        .setMinLength(3)
        .setMaxLength(100)
        .setRequired(true)
        .setValue(tasks[index]);
      modal.addComponents(new ActionRowBuilder().addComponents(input));
      await interaction.showModal(modal);
      return;
    }

    if (interaction.isModalSubmit() && interaction.customId.startsWith("devtask:edit-modal:")) {
      if (!canUseDevelopmentPanel(interaction)) {
        await interaction.reply({ content: "Somente membros com acesso ao canal do painel podem editar estas tarefas.", ephemeral: true });
        return;
      }
      const [, , panelMessageId, rawIndex] = interaction.customId.split(":");
      const index = Number(rawIndex);
      const newName = interaction.fields.getTextInputValue("devtask-edit-name").trim();
      if (!newName || newName.length < 3 || newName.length > 100) {
        await interaction.reply({ content: "Use um nome entre 3 e 100 caracteres.", ephemeral: true });
        return;
      }
      const panelMessage = await interaction.channel.messages.fetch(panelMessageId);
      const tasks = getPanelTasks(panelMessage);
      if (!Number.isInteger(index) || index < 0 || index >= tasks.length) {
        await interaction.reply({ content: "Tarefa inválida.", ephemeral: true });
        return;
      }
      tasks[index] = newName;
      await panelMessage.edit(developmentPanel(getPanelStatuses(panelMessage), tasks));
      await interaction.reply({ content: "Tarefa " + (index + 1) + " atualizada com sucesso.", ephemeral: true });
      return;
    }

    if (interaction.isButton() && interaction.customId.startsWith("devtask:")) {
      if (interaction.channelId !== DEVELOPMENT_CHANNEL_ID ||
          !interaction.channel?.permissionsFor(interaction.user)?.has(PermissionFlagsBits.ViewChannel)) {
        await interaction.reply({ content: "Somente membros com acesso ao canal do painel podem alterar estas tarefas.", ephemeral: true });
        return;
      }
      const [, rawIndex, currentStatus] = interaction.customId.split(":");
      const index = Number(rawIndex);
      if (!Number.isInteger(index) || index < 0 || index >= developmentTasks.length ||
          !taskStatuses.some((status) => status.id === currentStatus)) {
        await interaction.reply({ content: "Este botão de tarefa não é válido.", ephemeral: true });
        return;
      }
      const statuses = getPanelStatuses(interaction.message);
      const tasks = getPanelTasks(interaction.message);
      statuses[index] = nextTaskStatus(currentStatus);
      await interaction.update(developmentPanel(statuses, tasks));
      return;
    }

    if (interaction.isChatInputCommand() && interaction.commandName === "ferramentas") {
      const toolCatalog = [
        ["Limpar DMs", "limpar-dms"],
        ["Fechar DMs", "fechar-dms"],
        ["Sair de Grupos", "sair-grupos"],
        ["Sair de Servidores", "sair-servidores"],
        ["Remover Amizades", "remover-amizades"],
        ["Clonar Site", "clonar-site"],
        ["Farm Call", "farm-call"],
        ["Flodar Canais", "flodar-canais"],
        ["Extrair Mensagens", "extrair-mensagens"],
        ["Alternar Status", "alternar-status"],
        ["Divulgação", "divulgacao"],
        ["Backup Mensagens", "backup-mensagens"],
        ["Remover OAuth2", "remover-oauth2"],
        ["Rich Presence", "rich-presence"],
        ["Auto Bump", "auto-bump"],
        ["Criar Servidor com IA", "criar-servidor-ia"],
        ["Clonar Servidor", "clonar-servidor"],
      ];

      const menu = new StringSelectMenuBuilder()
        .setCustomId("metropole:tools-catalog")
        .setPlaceholder("Selecione uma ferramenta do catálogo")
        .addOptions(toolCatalog.map(([label, value]) => ({
          label,
          value,
          description: "Nome preservado do catálogo original.",
        })));

      const embed = new EmbedBuilder()
        .setColor(0x1677d2)
        .setTitle("METRÓPOLE | Catálogo de ferramentas")
        .setDescription(
          "Os nomes originais foram preservados. Este painel é apenas um catálogo: " +
          "as opções ainda não executam ações."
        )
        .setFooter({ text: "Metrópole Roleplay • Catálogo importado" });

      await interaction.reply({
        embeds: [embed],
        components: [new ActionRowBuilder().addComponents(menu)],
        ephemeral: true,
      });
      return;
    }

    if (interaction.isStringSelectMenu() && interaction.customId === "metropole:tools-catalog") {
      const selected = interaction.values[0];
      if (selected === "farm-call") {
        const voiceChannel = interaction.member?.voice?.channel;
        if (!voiceChannel || !interaction.guild) {
          await interaction.reply({ content: "Entre em um canal de voz deste servidor antes de iniciar o Farm Call.", ephemeral: true });
          return;
        }
        const existing = farmCallConnections.get(interaction.guildId);
        if (existing?.state?.status === VoiceConnectionStatus.Ready) {
          await interaction.reply({ content: "O Metrópole já está conectado a um canal de voz neste servidor.", ephemeral: true });
          return;
        }
        const botMember = interaction.guild.members.me;
        const permissions = voiceChannel.permissionsFor(botMember);
        if (!permissions?.has(PermissionFlagsBits.Connect)) {
          await interaction.reply({ content: "O Metrópole não tem permissão para entrar nesse canal de voz.", ephemeral: true });
          return;
        }
        await interaction.deferReply({ ephemeral: true });
        let connection;
        try {
          connection = joinVoiceChannel({
            channelId: voiceChannel.id,
            guildId: interaction.guildId,
            adapterCreator: interaction.guild.voiceAdapterCreator,
            selfDeaf: true,
            selfMute: true,
          });
          await entersState(connection, VoiceConnectionStatus.Ready, 15_000);
          farmCallConnections.set(interaction.guildId, { connection, ownerId: interaction.user.id, channelId: voiceChannel.id });
          connection.on("stateChange", (_oldState, newState) => {
            if (newState.status === VoiceConnectionStatus.Destroyed &&
                farmCallConnections.get(interaction.guildId)?.connection === connection) {
              farmCallConnections.delete(interaction.guildId);
            }
          });
          const disconnectRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId("farm-call:disconnect").setLabel("Desconectar").setStyle(ButtonStyle.Danger)
          );
          await interaction.editReply({
            content: "Farm Call iniciado. **Metrópole** está conectado em " + voiceChannel.toString() + ".",
            components: [disconnectRow],
          });
        } catch (error) {
          if (connection) connection.destroy();
          farmCallConnections.delete(interaction.guildId);
          console.error("[FARM CALL]", error);
          await interaction.editReply({ content: "Não foi possível conectar o Metrópole ao canal de voz. Verifique as permissões do bot e tente novamente." });
        }
        return;
      }
      if (selected === "criar-servidor-ia") {
        const modal = new ModalBuilder().setCustomId("metropole:ai-server:prompt").setTitle("Criar servidor com IA");
        const input = new TextInputBuilder().setCustomId("prompt").setLabel("Descreva o servidor que deseja montar")
          .setStyle(TextInputStyle.Paragraph).setPlaceholder("Ex.: servidor de roleplay com polícia, hospital e comunidade")
          .setRequired(true).setMaxLength(1000);
        modal.addComponents(new ActionRowBuilder().addComponents(input));
        await interaction.showModal(modal);
        return;
      }
      const labels = {
        "limpar-dms": "Limpar DMs",
        "fechar-dms": "Fechar DMs",
        "sair-grupos": "Sair de Grupos",
        "sair-servidores": "Sair de Servidores",
        "remover-amizades": "Remover Amizades",
        "clonar-site": "Clonar Site",
        "farm-call": "Farm Call",
        "flodar-canais": "Flodar Canais",
        "extrair-mensagens": "Extrair Mensagens",
        "alternar-status": "Alternar Status",
        "divulgacao": "Divulgação",
        "backup-mensagens": "Backup Mensagens",
        "remover-oauth2": "Remover OAuth2",
        "rich-presence": "Rich Presence",
        "auto-bump": "Auto Bump",
        "criar-servidor-ia": "Criar Servidor com IA",
        "clonar-servidor": "Clonar Servidor",
      };
      const label = labels[selected];
      if (!label) {
        await interaction.reply({ content: "Opção inválida.", ephemeral: true });
        return;
      }
      await interaction.reply({
        content: "**" + label + "** está no catálogo, mas sua execução ainda não foi integrada ao Metrópole.",
        ephemeral: true,
      });
      return;
    }


    if (interaction.isModalSubmit() && interaction.customId === "metropole:ai-server:prompt") {
      await interaction.deferReply({ephemeral:true});
      try {
        const data = await generateAiServerStructure(interaction.fields.getTextInputValue("prompt").trim());
        aiServerDrafts.set(interaction.user.id,{guildId:interaction.guildId,data});
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("metropole:ai-server:confirm").setLabel("Criar no servidor atual").setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId("metropole:ai-server:cancel").setLabel("Cancelar").setStyle(ButtonStyle.Secondary)
        );
        await interaction.editReply({embeds:[aiStructurePreview(data)],components:[row]});
      } catch(error) {
        console.error("[AI SERVER CREATOR]",error);
        await interaction.editReply({content:"Não foi possível gerar a estrutura: " + error.message});
      }
      return;
    }
    if (interaction.isButton() && interaction.customId === "metropole:ai-server:cancel") {
      aiServerDrafts.delete(interaction.user.id);
      await interaction.update({content:"Criação cancelada.",embeds:[],components:[]});
      return;
    }
    if (interaction.isButton() && interaction.customId === "metropole:ai-server:confirm") {
      const draft = aiServerDrafts.get(interaction.user.id);
      if (!draft || draft.guildId !== interaction.guildId) {
        await interaction.reply({content:"Não há estrutura pendente. Gere uma nova.",ephemeral:true});
        return;
      }
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels) || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageRoles)) {
        await interaction.reply({content:"Você precisa das permissões Gerenciar Canais e Gerenciar Cargos.",ephemeral:true});
        return;
      }
      await interaction.deferUpdate();
      try {
        let roles = 0, channels = 0;
        for (const name of draft.data.roles) {
          await interaction.guild.roles.create({name,permissions:[],reason:"Estrutura criada pela IA do Metrópole"});
          roles++;
        }
        for (const item of draft.data.categories) {
          const category = await interaction.guild.channels.create({name:item.name,type:ChannelType.GuildCategory,reason:"Estrutura criada pela IA do Metrópole"});
          for (const ch of item.channels) {
            await interaction.guild.channels.create({
              name:ch.name,type:ch.type === "voice" ? ChannelType.GuildVoice : ChannelType.GuildText,
              parent:category.id,reason:"Estrutura criada pela IA do Metrópole"
            });
            channels++;
          }
        }
        aiServerDrafts.delete(interaction.user.id);
        await interaction.editReply({content:"Estrutura criada!\nCargos: **"+roles+"**\nCanais: **"+channels+"**\nCategorias: **"+draft.data.categories.length+"**",embeds:[],components:[]});
      } catch(error) {
        console.error("[AI SERVER CREATOR CREATE]",error);
        await interaction.editReply({content:"A criação foi interrompida: "+error.message,embeds:[],components:[]});
      }
      return;
    }

    if (interaction.isButton() && interaction.customId === "farm-call:disconnect") {
      const active = farmCallConnections.get(interaction.guildId);
      if (!active) {
        await interaction.reply({ content: "O Metrópole não está conectado a um canal de voz neste servidor.", ephemeral: true });
        return;
      }
      if (active.ownerId !== interaction.user.id && !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        await interaction.reply({ content: "Somente quem iniciou o Farm Call ou um administrador pode desconectar o bot.", ephemeral: true });
        return;
      }
      active.connection.destroy();
      farmCallConnections.delete(interaction.guildId);
      await interaction.update({ content: "Farm Call encerrado. O Metrópole saiu do canal de voz.", components: [] });
      return;
    }

    if (!interaction.isButton()) return;

    if (interaction.customId.startsWith("ticket:create:")) {
      await interaction.deferReply({ ephemeral: true });
      console.log("[INTERACTION] confirmada", interactionLabel);
      const typeId = interaction.customId.split(":")[2];
      const type = ticketTypes.find((item) => item.id === typeId);
      if (!type) {
        await interaction.editReply({ content: "Este tipo de ticket não é válido." });
        return;
      }

      const existing = await findOpenTicket(interaction.guild, interaction.user.id);
      if (existing) {
        await interaction.editReply({
          content: existingTicketMessage(interaction.guild, existing),
        });
        return;
      }

      const overwrites = [
        { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        {
          id: interaction.user.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AttachFiles,
            PermissionFlagsBits.EmbedLinks,
          ],
        },
        {
          id: client.user.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.ManageChannels,
            PermissionFlagsBits.EmbedLinks,
            PermissionFlagsBits.AttachFiles,
          ],
        },
      ];

      if (SUPPORT_ROLE_ID) {
        overwrites.push({
          id: SUPPORT_ROLE_ID,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
          ],
        });
      }

      const ticketCategory = await getTicketCategory(interaction.guild);
      const channelOptions = {
        name: "ticket-" + safeChannelPart(interaction.user.username),
        type: ChannelType.GuildText,
        topic: "ticket-owner:" + interaction.user.id + ";ticket-type:" + type.id,
        permissionOverwrites: overwrites,
        reason: "Abertura de ticket por " + interaction.user.tag,
      };
      channelOptions.parent = ticketCategory.id;

      const channel = await interaction.guild.channels.create(channelOptions);
      const welcome = new EmbedBuilder()
        .setColor(0x1677d2)
        .setTitle("Atendimento aberto")
        .setDescription(
          "Olá, " + interaction.user.toString() + "! Seu ticket de **" + type.label +
          "** foi criado.\n\nExplique sua solicitação com detalhes e aguarde a equipe."
        )
        .setFooter({ text: "Metrópole Roleplay • Para encerrar, use o botão abaixo" });

      await channel.send({
        content: SUPPORT_ROLE_ID ? "<@&" + SUPPORT_ROLE_ID + "> " + interaction.user.toString() : interaction.user.toString(),
        embeds: [welcome],
        components: [closeRow()],
        allowedMentions: {
          users: [interaction.user.id],
          roles: SUPPORT_ROLE_ID ? [SUPPORT_ROLE_ID] : [],
        },
      });
      await channel.send({
        embeds: [new EmbedBuilder().setImage(TICKET_GIF_URL)],
      });

      await interaction.editReply({
        content: "Seu ticket foi criado: " + channel.toString(),
      });
      return;
    }

    if (interaction.customId === "ticket:close") {
      await interaction.deferReply({ ephemeral: true });
      console.log("[INTERACTION] confirmada", interactionLabel);
      const ownerId = interaction.channel.topic?.match(/ticket-owner:(\d+)/)?.[1];
      const isOwner = ownerId === interaction.user.id;
      const isSupport = SUPPORT_ROLE_ID && interaction.member.roles?.cache?.has(SUPPORT_ROLE_ID);
      const isManager = interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels);

      if (!isOwner && !isSupport && !isManager) {
        await interaction.editReply({
          content: "Somente quem abriu o ticket ou a equipe responsável pode fechá-lo.",
        });
        return;
      }

      await interaction.editReply({ content: "Ticket encerrado. Este canal será removido em alguns segundos." });
      console.log("[INTERACTION] concluída", interactionLabel, Date.now() - startedAt + "ms");
      setTimeout(() => {
        interaction.channel.delete("Ticket encerrado por " + interaction.user.tag).catch(console.error);
      }, 5000);
    }
  } catch (error) {
    console.error("[INTERACTION ERROR]", {
      label: interactionLabel,
      interactionId: interaction.id,
      elapsedMs: Date.now() - startedAt,
      message: error?.message,
      code: error?.code,
      stack: error?.stack,
    });
    const message = "Não foi possível concluir essa ação. A equipe já pode verificar o erro nos logs.";
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp({ content: message, ephemeral: true }).catch((replyError) => {
        console.error("[INTERACTION REPLY ERROR]", replyError?.message || replyError);
      });
    } else if (interaction.isRepliable()) {
      await interaction.reply({ content: message, ephemeral: true }).catch((replyError) => {
        console.error("[INTERACTION REPLY ERROR]", replyError?.message || replyError);
      });
    }
  }
});

client.on(Events.Error, (error) => {
  console.error("[DISCORD CLIENT ERROR]", error?.stack || error);
});

client.on(Events.ShardError, (error, shardId) => {
  console.error("[DISCORD SHARD ERROR]", { shardId, error: error?.stack || error });
});

client.on(Events.ShardDisconnect, (closeEvent, shardId) => {
  console.error("[DISCORD SHARD DISCONNECT]", { shardId, code: closeEvent?.code, reason: closeEvent?.reason });
});

client.on(Events.ShardReconnecting, (shardId) => {
  console.warn("[DISCORD SHARD RECONNECTING]", shardId);
});

client.on(Events.ShardResume, (replayedEvents, shardId) => {
  console.log("[DISCORD SHARD RESUMED]", { shardId, replayedEvents });
});

process.on("unhandledRejection", (reason) => {
  console.error("[UNHANDLED REJECTION]", reason?.stack || reason);
});


const KILL_LOG_CHANNEL_ID = "1581135060281721013";
const KILL_LOG_SECRET = process.env.ROBLOX_KILL_LOG_SECRET;

function safeKillLogText(value, maxLength = 80) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, maxLength);
}
function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

const killLogServer = http.createServer(async (req, res) => {
  // O proxy da hospedagem pode acrescentar barra final ou query string.
  let pathname = "/";
  try {
    pathname = new URL(req.url || "/", "http://localhost").pathname;
    while (pathname.length > 1 && pathname.endsWith("/")) pathname = pathname.slice(0, -1);
  } catch {
    return sendJson(res, 400, { ok: false, error: "invalid_url" });
  }

  const verification = await verificationReady;
  if (req.method === "GET" && verification.handles(pathname)) {
    return verification.handle(req, res);
  }

  if ((req.method === "GET" || req.method === "HEAD") && pathname === "/health") {
    return sendJson(res, 200, { ok: true, service: "metropole-kill-logs" });
  }
  if (req.method !== "POST" || pathname !== "/api/roblox/kill") {
    console.warn("[KILL LOGS] Rota não encontrada:", req.method, pathname);
    return sendJson(res, 404, { ok: false, error: "not_found", method: req.method, path: pathname });
  }
  if (!KILL_LOG_SECRET) return sendJson(res, 503, { ok: false, error: "kill_logs_not_configured" });

  const expected = Buffer.from(KILL_LOG_SECRET);
  const received = Buffer.from(req.headers.authorization || "");
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
    return sendJson(res, 401, { ok: false, error: "unauthorized" });
  }

  let raw = "";
  try {
    for await (const chunk of req) {
      raw += chunk.toString("utf8");
      if (raw.length > 8192) {
        req.destroy();
        return;
      }
    }
    const data = JSON.parse(raw);
    const killerName = safeKillLogText(data.killerName, 32);
    const victimName = safeKillLogText(data.victimName, 32);
    const killerUserId = String(data.killerUserId ?? "");
    const victimUserId = String(data.victimUserId ?? "");
    const placeId = String(data.placeId ?? "");
    if (!victimName || !/^\d{1,20}$/.test(victimUserId) ||
        (killerUserId && !/^\d{1,20}$/.test(killerUserId)) ||
        (placeId && !/^\d{1,20}$/.test(placeId))) {
      return sendJson(res, 400, { ok: false, error: "invalid_payload" });
    }
    if (!client.isReady()) return sendJson(res, 503, { ok: false, error: "discord_not_ready" });

    const channel = await client.channels.fetch(KILL_LOG_CHANNEL_ID);
    if (!channel || !channel.isTextBased() || !channel.isSendable()) {
      console.error("[KILL LOGS] Canal indisponível:", KILL_LOG_CHANNEL_ID);
      return sendJson(res, 503, { ok: false, error: "discord_channel_unavailable" });
    }
    const embed = new EmbedBuilder()
      .setColor(0xD93636)
      .setTitle("REGISTRO DE ELIMINAÇÃO")
      .addFields(
        { name: "QUEM ELIMINOU", value: killerName ? "**" + killerName + "**\nID Roblox: " + (killerUserId || "não identificado") : "**Ambiente / não identificado**", inline: true },
        { name: "QUEM FOI ELIMINADO", value: "**" + victimName + "**\nID Roblox: " + victimUserId, inline: true },
        { name: "EXPERIÊNCIA", value: placeId || "Não informado", inline: true }
      )
      .setFooter({ text: "Metrópole Roleplay • Kill Logs" })
      .setTimestamp(new Date());
    await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
    console.log("[KILL LOGS] Registro enviado:", { killerUserId, victimUserId, placeId });
    return sendJson(res, 200, { ok: true });
  } catch (error) {
    console.error("[KILL LOGS] Erro:", error?.message || error);
    if (!res.headersSent) return sendJson(res, 400, { ok: false, error: "invalid_request" });
  }
});

const HTTP_PORT = Number(process.env.SERVER_PORT || process.env.PORT || 3000);
killLogServer.listen(HTTP_PORT, "0.0.0.0", () => console.log("[KILL LOGS] API ativa na porta", HTTP_PORT));

client.login(TOKEN).catch((error) => {
  console.error("[DISCORD LOGIN ERROR]", error?.stack || error);
  process.exit(1);
});
