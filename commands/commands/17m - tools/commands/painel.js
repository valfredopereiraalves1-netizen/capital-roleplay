function createWelcomePanel(interaction) {

    const container = new ContainerBuilder().setAccentColor(0x8a2be2);

    const section = new SectionBuilder()
        .addTextDisplayComponents(
            new TextDisplayBuilder({
                content: require("../config.json").welcomeText ||
                    `# 🛠️ 17M Tools

Bem-vindo ao painel de ferramentas!

Clique no botão abaixo para acessar o painel completo.`
            })
        )
        .setThumbnailAccessory(
            new ThumbnailBuilder().setURL(
                interaction.client.user.displayAvatarURL()
            )
        );

    container.addSectionComponents(section);

    container.addSeparatorComponents(
        new SeparatorBuilder({
            spacing: SeparatorSpacingSize.Small,
            divider: true
        })
    );

    container.addActionRowComponents(
        new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId("painel_acessar")
                .setLabel("Acessar Painel")
                .setEmoji("<:funcoes:1482872883666485390>")
                .setStyle(1)
        )
    );

    return container;
}
