
const { 
    SlashCommandBuilder,
    ApplicationCommandType,
    MessageFlags,
    SectionBuilder,
    TextDisplayBuilder,
    ButtonBuilder,
    ContainerBuilder,
    ThumbnailBuilder,
    ActionRowBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    ButtonStyle,
    Events
} = require("discord.js");

const config = require("../config.json");
const { Emojis } = require("../DataBaseJson");

// Helper pra emoji nunca quebrar o length
const safeEmoji = (key) => Emojis.get(key) || '❓'; // fallback se undefined/vazio

function createConfigPanel(interaction) {
    const container = new ContainerBuilder();

    container.addSectionComponents(
        new SectionBuilder()
            .addTextDisplayComponents(
                new TextDisplayBuilder({
                    content: `# Painel de Controle`
                })
            )
            .addTextDisplayComponents(
                new TextDisplayBuilder({
                    content: `-# Seja bem vindo(a) **${interaction.user.username || 'Usuário'}** ao painel de gerenciamento.`
                })
            )
            .setThumbnailAccessory(
                new ThumbnailBuilder({
                    media: {
                        url: interaction.client.user.displayAvatarURL() || 'https://cdn.discordapp.com/embed/avatars/0.png'
                    }
                })
            )
    );

    container.addSeparatorComponents(
        new SeparatorBuilder({
            spacing: SeparatorSpacingSize.Small,
            divider: true
        })
    );

    container.addActionRowComponents(
        new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId("config_gerenciar_tools")
                .setLabel("Gerenciar Tools")
                .setEmoji(safeEmoji("gerenciar"))
                .setStyle(ButtonStyle.Secondary),

            new ButtonBuilder()
                .setCustomId("config_definicoes")
                .setLabel("Definições")
                .setEmoji(safeEmoji("definicoes"))
                .setStyle(ButtonStyle.Secondary),

            new ButtonBuilder()
                .setCustomId("config_cargo_acesso")
                .setLabel("Cargo Acesso")
                .setEmoji("🛡️")
                .setStyle(ButtonStyle.Secondary),

            new ButtonBuilder()
                .setCustomId("config_criar_keys")
                .setLabel("Gerenciar Keys")
                .setEmoji(safeEmoji("keySystem"))
                .setStyle(ButtonStyle.Secondary)
        )
    );

    container.addActionRowComponents(
        new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId("config_blacklist")
                .setLabel("Gerenciar Blacklist")
                .setEmoji(safeEmoji("martelo"))
                .setStyle(ButtonStyle.Secondary),

            new ButtonBuilder()
                .setCustomId("config_gerenciar_rpc")
                .setLabel("Gerenciar RPC")
                .setEmoji(safeEmoji("rich"))
                .setStyle(ButtonStyle.Secondary),

            new ButtonBuilder()
                .setCustomId("config_welcome_text")
                .setLabel("Texto Boas-vindas")
                .setEmoji("👋")
                .setStyle(ButtonStyle.Secondary),

            new ButtonBuilder()
                .setCustomId("config_main_text")
                .setLabel("Texto Principal")
                .setEmoji("🏠")
                .setStyle(ButtonStyle.Secondary)
        )
    );

    const linkButton = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setLabel("Suf Applications")
            .setStyle(ButtonStyle.Link)
            .setURL("https://discord.gg/qSaT3YvEbH")
    );

    container.addActionRowComponents(linkButton);

    return container;
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName("config")
        .setDescription("Painel de gerenciamento da 17M"),

    type: ApplicationCommandType.ChatInput,

    async execute(interaction) {
        if (!config.ownerId.includes(interaction.user.id)) {
            return interaction.reply({
                content: "Apenas o dono pode usar este comando!",
                ephemeral: true
            });
        }

        try {
            const container = createConfigPanel(interaction);

            // Debug no console pra ver se tá montando certo
            console.log('[DEBUG /config] Enviando painel com flags V2');

            await interaction.reply({
                components: [container],
                flags: 32768,  // valor direto pra IsComponentsV2 (evita problema se constante não existir)
                ephemeral: true
            });

            console.log('[DEBUG /config] Reply enviado OK');

        } catch (err) {
            console.error('[ERRO /config]', err);

            await interaction.reply({
                content: 'Erro ao carregar o painel. Verifique o console do bot (provável bug em Components V2 ou emojis vazios).',
                ephemeral: true
            }).catch(() => {});
        }

        // Se quiser adicionar o collector pros botões aqui, pode colar o código anterior
    }
};
