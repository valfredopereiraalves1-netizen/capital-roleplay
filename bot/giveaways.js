const fs = require("node:fs/promises");
const path = require("node:path");
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder,
  PermissionFlagsBits, SlashCommandBuilder,
} = require("discord.js");

const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "sorteios.json");
let writeQueue = Promise.resolve();

const sorteioCommand = new SlashCommandBuilder()
  .setName("sorteio")
  .setDescription("Cria e gerencia os sorteios da Metrópole.")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand((sub) => sub
    .setName("criar").setDescription("Publica um novo sorteio.")
    .addStringOption((o) => o.setName("tipo").setDescription("Tipo: VIP, veículo, dinheiro etc.").setRequired(true).setMaxLength(60))
    .addStringOption((o) => o.setName("premio").setDescription("Qual será o prêmio?").setRequired(true).setMaxLength(100))
    .addStringOption((o) => o.setName("descricao").setDescription("Informações e regras do sorteio.").setRequired(false).setMaxLength(900))
    .addChannelOption((o) => o.setName("canal").setDescription("Canal de publicação; opcional.").setRequired(false)))
  .addSubcommand((sub) => sub
    .setName("encerrar").setDescription("Encerra um sorteio e define o ganhador.")
    .addStringOption((o) => o.setName("sorteio_id").setDescription("ID exibido na mensagem do sorteio.").setRequired(true).setMaxLength(12))
    .addStringOption((o) => o.setName("modo").setDescription("Sorteio aleatório ou ganhador manual.").setRequired(true)
      .addChoices({ name: "Aleatório", value: "aleatorio" }, { name: "Escolher ganhador", value: "manual" }))
    .addUserOption((o) => o.setName("ganhador").setDescription("Obrigatório no modo manual; deve ter participado.").setRequired(false)));

async function readStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const parsed = JSON.parse(await fs.readFile(DATA_FILE, "utf8"));
    return parsed && parsed.sorteios ? parsed : { sorteios: {} };
  } catch (error) {
    if (error.code === "ENOENT") return { sorteios: {} };
    throw error;
  }
}

async function updateStore(mutator) {
  const task = writeQueue.then(async () => {
    const store = await readStore();
    const result = await mutator(store);
    const temp = DATA_FILE + ".tmp";
    await fs.writeFile(temp, JSON.stringify(store, null, 2), "utf8");
    await fs.rename(temp, DATA_FILE);
    return result;
  });
  writeQueue = task.catch(() => {});
  return task;
}

function buildGiveawayEmbed(g) {
  const embed = new EmbedBuilder()
    .setColor(g.status === "aberto" ? 0x1677d2 : 0x747f8d)
    .setTitle("SORTEIO | METRÓPOLE ROLEPLAY")
    .setDescription("**Tipo:** " + g.tipo + "\n**Prêmio:** " + g.premio + "\n\n" +
      (g.descricao ? g.descricao + "\n\n" : "") +
      (g.status === "aberto" ? "Clique no botão abaixo para participar!" : "**Sorteio encerrado.**"))
    .addFields(
      { name: "Participantes", value: String(g.participantes.length), inline: true },
      { name: "Status", value: g.status === "aberto" ? "Aberto" : "Encerrado", inline: true },
    )
    .setFooter({ text: "ID: " + g.id + " • Metrópole Roleplay" });
  if (g.ganhadorId) embed.addFields({ name: "Ganhador", value: "<@" + g.ganhadorId + ">" });
  else if (g.status === "encerrado") embed.addFields({ name: "Resultado", value: "Ninguém participou." });
  return embed;
}

function buildGiveawayRow(g) {
  return new ActionRowBuilder().addComponents(new ButtonBuilder()
    .setCustomId("giveaway:join:" + g.id)
    .setLabel(g.status === "aberto" ? "Participar" : "Sorteio encerrado")
    .setEmoji("🎉").setStyle(ButtonStyle.Success).setDisabled(g.status !== "aberto"));
}

async function refreshGiveawayMessage(client, g) {
  const channel = await client.channels.fetch(g.channelId);
  if (!channel || !channel.isTextBased()) throw new Error("Canal do sorteio não encontrado.");
  const message = await channel.messages.fetch(g.messageId);
  await message.edit({ embeds: [buildGiveawayEmbed(g)], components: [buildGiveawayRow(g)] });
}

async function handleGiveawayInteraction(interaction) {
  if (interaction.isChatInputCommand() && interaction.commandName === "sorteio") {
    const sub = interaction.options.getSubcommand();
    if (sub === "criar") {
      await interaction.deferReply({ ephemeral: true });
      const channel = interaction.options.getChannel("canal") || interaction.channel;
      if (!channel || !channel.isTextBased() || !channel.isSendable()) {
        await interaction.editReply({ content: "Escolha um canal de texto onde o bot possa enviar mensagens." });
        return true;
      }
      const g = {
        id: Math.random().toString(36).slice(2, 8).toUpperCase(),
        guildId: interaction.guildId, channelId: channel.id, messageId: null,
        criadorId: interaction.user.id,
        tipo: interaction.options.getString("tipo", true).trim(),
        premio: interaction.options.getString("premio", true).trim(),
        descricao: interaction.options.getString("descricao")?.trim() || "",
        participantes: [], status: "aberto", ganhadorId: null,
        criadoEm: new Date().toISOString(), encerradoEm: null,
      };
      const message = await channel.send({ embeds: [buildGiveawayEmbed(g)], components: [buildGiveawayRow(g)] });
      g.messageId = message.id;
      await updateStore((store) => { store.sorteios[g.id] = g; });
      await interaction.editReply({ content: "Sorteio publicado em " + channel.toString() +
        ". ID: **" + g.id + "**. Guarde esse ID para encerrar depois." });
      return true;
    }

    if (sub === "encerrar") {
      await interaction.deferReply({ ephemeral: true });
      const id = interaction.options.getString("sorteio_id", true).trim().toUpperCase();
      const mode = interaction.options.getString("modo", true);
      const selected = interaction.options.getUser("ganhador");
      if (mode === "manual" && !selected) {
        await interaction.editReply({ content: "No modo manual, informe também o usuário no campo ganhador." });
        return true;
      }
      const result = await updateStore((store) => {
        const g = store.sorteios[id];
        if (!g || g.guildId !== interaction.guildId) return { error: "Não encontrei esse sorteio neste servidor. Confira o ID." };
        if (g.status !== "aberto") return { error: "Esse sorteio já foi encerrado." };
        if (!g.participantes.length) {
          g.status = "encerrado";
          g.encerradoEm = new Date().toISOString();
          return { giveaway: g, empty: true };
        }
        let winner;
        if (mode === "manual") {
          if (!g.participantes.includes(selected.id)) return { error: "Esse usuário não está participando. O ganhador manual precisa estar inscrito." };
          winner = selected.id;
        } else {
          winner = g.participantes[Math.floor(Math.random() * g.participantes.length)];
        }
        g.status = "encerrado";
        g.ganhadorId = winner;
        g.encerradoEm = new Date().toISOString();
        return { giveaway: g };
      });
      if (result.error) {
        await interaction.editReply({ content: result.error });
        return true;
      }
      await refreshGiveawayMessage(interaction.client, result.giveaway);
      if (result.empty) await interaction.editReply({ content: "Sorteio " + id + " encerrado, mas ninguém participou." });
      else await interaction.editReply({
        content: "Sorteio encerrado! Ganhador: <@" + result.giveaway.ganhadorId + ">.",
        allowedMentions: { users: [result.giveaway.ganhadorId] },
      });
      return true;
    }
  }

  if (interaction.isButton() && interaction.customId.startsWith("giveaway:join:")) {
    await interaction.deferReply({ ephemeral: true });
    const id = interaction.customId.split(":")[2].toUpperCase();
    const result = await updateStore((store) => {
      const g = store.sorteios[id];
      if (!g || g.guildId !== interaction.guildId || g.messageId !== interaction.message.id) return { error: "Não consegui localizar este sorteio." };
      if (g.status !== "aberto") return { error: "Este sorteio já foi encerrado." };
      if (g.participantes.includes(interaction.user.id)) return { duplicate: true };
      g.participantes.push(interaction.user.id);
      return { giveaway: g };
    });
    if (result.error) await interaction.editReply({ content: result.error });
    else if (result.duplicate) await interaction.editReply({ content: "Você já está participando deste sorteio!" });
    else {
      await refreshGiveawayMessage(interaction.client, result.giveaway);
      await interaction.editReply({ content: "Sua participação foi registrada. Boa sorte!" });
    }
    return true;
  }
  return false;
}

module.exports = { sorteioCommand, handleGiveawayInteraction };
