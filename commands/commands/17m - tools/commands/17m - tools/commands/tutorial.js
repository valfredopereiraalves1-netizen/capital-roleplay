const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('tutorial')
        .setDescription('Mostra um tutorial sobre como pegar o token do Discord.'),
    async execute(interaction) {
        const row = new ActionRowBuilder()
            .addComponents(
                new ButtonBuilder()
                    .setCustomId('token_celular')
                    .setLabel('Como pegar token no celular')
                    .setStyle(ButtonStyle.Primary),
                new ButtonBuilder()
                    .setCustomId('token_pc')
                    .setLabel('Como pegar token no PC')
                    .setStyle(ButtonStyle.Success),
            );

        await interaction.reply({
            content: 'Olá! Escolha uma opção abaixo para ver o tutorial de como pegar seu token do Discord:',
            components: [row],
            ephemeral: true,
        });
    },
};
