const WebSocket = require('ws');
const { loadTokens, validateToken } = require('./tokenManager');
const { checkTokenValidity } = require('./validationHelper');
const { isExecutionActive } = require('./executionManager');
const { ModalBuilder, ActionRowBuilder, TextInputBuilder, TextInputStyle, ContainerBuilder, SectionBuilder, TextDisplayBuilder, ThumbnailBuilder, SeparatorBuilder, SeparatorSpacingSize, ButtonBuilder, MessageFlags } = require('discord.js');
const { Emojis } = require('../DataBaseJson');
const fs = require('fs');
const path = require('path');

const funcoesBasicasPath = path.join(__dirname, '../DataBaseJson/FuncoesBasicas.json');

function loadFuncoesBasicas() {
    if (fs.existsSync(funcoesBasicasPath)) {
        try {
            return JSON.parse(fs.readFileSync(funcoesBasicasPath, 'utf8'));
        } catch (error) {
            return {};
        }
    }
    return {};
}

function saveFuncoesBasicas(data) {
    fs.writeFileSync(funcoesBasicasPath, JSON.stringify(data, null, 4));
}

function setUserVoiceConfig(userId, config) {
    const db = loadFuncoesBasicas();
    if (!db[userId]) {
        db[userId] = {};
    }
    db[userId].voiceFarmer = config;
    saveFuncoesBasicas(db);
}

function getUserVoiceConfig(userId) {
    const db = loadFuncoesBasicas();
    return db[userId]?.voiceFarmer || null;
}

function getConnectionTime(userId) {
    const connection = activeConnections.get(userId);
    if (!connection || !connection.connectedAt) return null;
    
    const timestamp = Math.floor(connection.connectedAt / 1000);
    return `<t:${timestamp}:R>`;
}

function deleteUserVoiceConfig(userId) {
    const db = loadFuncoesBasicas();
    if (db[userId]?.voiceFarmer) {
        delete db[userId].voiceFarmer;
        if (Object.keys(db[userId]).length === 0) {
            delete db[userId];
        }
        saveFuncoesBasicas(db);
    }
}

const activeConnections = new Map();

function setExecutionActive(userId, functionName) {
    const { setExecutionActive: setExec } = require('./executionManager');
    setExec(userId, functionName);
}

function removeExecution(userId, functionName) {
    const { removeExecution: removeExec } = require('./executionManager');
    removeExec(userId, functionName);
}

async function farmCall(interaction, token, guildId, channelId) {
    const fetch = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args));
    const baseUrl = 'https://discord.com/api/v10';

    const headers = {
        'Authorization': token,
        'Content-Type': 'application/json'
    };

    const userId = interaction.user.id;

    if (activeConnections.has(userId)) {
        await interaction.editReply({
            content: 'Você já está conectado a um canal de voz. Desconecte primeiro antes de iniciar outra conexão.'
        });
        return;
    }

    try {
        const channelResponse = await fetch(`${baseUrl}/channels/${channelId}`, { headers });
        if (!channelResponse.ok) {
            await interaction.editReply({
                content: 'Não foi possível encontrar o canal de voz. Verifique o ID e tente novamente.'
            });
            return;
        }

        const channel = await channelResponse.json();
        if (channel.type !== 2 && channel.type !== 13) {
            await interaction.editReply({
                content: 'O ID fornecido não é de um canal de voz.'
            });
            return;
        }

        const gatewayResponse = await fetch(`${baseUrl}/gateway`, { headers });
        if (!gatewayResponse.ok) {
            throw new Error('Não foi possível obter gateway.');
        }

        const gatewayData = await gatewayResponse.json();
        const gatewayUrl = `${gatewayData.url}/?v=10&encoding=json`;

        const ws = new WebSocket(gatewayUrl);
        let heartbeatInterval;
        let sessionId;
        let sequence = null;

        ws.on('open', () => {
            // WebSocket conectado
        });

        ws.on('message', async (data) => {
            const payload = JSON.parse(data);
            const { op, d, s, t } = payload;

            if (s) sequence = s;

            if (op === 10) {
                const { heartbeat_interval } = d;

                ws.send(JSON.stringify({
                    op: 2,
                    d: {
                        token: token,
                        properties: {
                            '$os': 'linux',
                            '$browser': 'Discord Client',
                            '$device': 'discord.js'
                        }
                    }
                }));

                heartbeatInterval = setInterval(() => {
                    ws.send(JSON.stringify({
                        op: 1,
                        d: sequence
                    }));
                }, heartbeat_interval);
            }

            if (t === 'READY') {
                sessionId = d.session_id;

                ws.send(JSON.stringify({
                    op: 4,
                    d: {
                        guild_id: guildId,
                        channel_id: channelId,
                        self_mute: false,
                        self_deaf: false
                    }
                }));

                await interaction.editReply({
                    content: `Conectado ao canal de voz! Caso queira desconectar é só sair do canal.`
                });

                activeConnections.set(userId, {
                    ws,
                    guildId,
                    channelId,
                    heartbeatInterval,
                    connectedAt: Date.now()
                });
                setUserVoiceConfig(userId, { servidorId: guildId, canalVozId: channelId, connectedAt: Date.now() });
                setExecutionActive(userId, 'farm_call');
            }

            if (t === 'VOICE_STATE_UPDATE') {
                if (d.user_id === userId && d.channel_id === null) {
                    if (heartbeatInterval) clearInterval(heartbeatInterval);
                    ws.close();
                    activeConnections.delete(userId);
                    deleteUserVoiceConfig(userId);
                    removeExecution(userId, 'farm_call');
                }
            }

            if (op === 11) {
                // Heartbeat ACK recebido
            }
        });

        ws.on('close', (code, reason) => {
            if (heartbeatInterval) clearInterval(heartbeatInterval);
        });

        ws.on('error', (error) => {
            if (heartbeatInterval) clearInterval(heartbeatInterval);
        });

    } catch (error) {
        console.error(error);
        await interaction.editReply({
            content: `Erro ao conectar ao canal de voz: ${error.message}`
        });
    }
}

function disconnectFromCall(userId) {
    if (activeConnections.has(userId)) {
        const connection = activeConnections.get(userId);
        const { ws, heartbeatInterval } = connection;

        ws.send(JSON.stringify({
            op: 4,
            d: {
                guild_id: null,
                channel_id: null,
                self_mute: false,
                self_deaf: false
            }
        }));

        if (heartbeatInterval) clearInterval(heartbeatInterval);
        ws.close();
        activeConnections.delete(userId);
        deleteUserVoiceConfig(userId);
        removeExecution(userId, 'farm_call');
        return true;
    }
    return false;
}

async function farmCallRestore(userId, token, guildId, channelId) {
    const fetch = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args));
    const baseUrl = 'https://discord.com/api/v10';

    const headers = {
        'Authorization': token,
        'Content-Type': 'application/json'
    };

    if (activeConnections.has(userId)) {
        return;
    }

    try {
        const channelResponse = await fetch(`${baseUrl}/channels/${channelId}`, { headers });
        if (!channelResponse.ok) {
            deleteUserVoiceConfig(userId);
            return;
        }

        const channel = await channelResponse.json();
        if (channel.type !== 2 && channel.type !== 13) {
            deleteUserVoiceConfig(userId);
            return;
        }

        const gatewayResponse = await fetch(`${baseUrl}/gateway`, { headers });
        if (!gatewayResponse.ok) {
            throw new Error('Não foi possível obter gateway.');
        }

        const gatewayData = await gatewayResponse.json();
        const gatewayUrl = `${gatewayData.url}/?v=10&encoding=json`;

        const ws = new WebSocket(gatewayUrl);
        let heartbeatInterval;
        let sessionId;
        let sequence = null;

        ws.on('open', () => {
            // WebSocket conectado (restaurado)
        });

        ws.on('message', async (data) => {
            const payload = JSON.parse(data);
            const { op, d, s, t } = payload;

            if (s) sequence = s;

            if (op === 10) {
                const { heartbeat_interval } = d;

                ws.send(JSON.stringify({
                    op: 2,
                    d: {
                        token: token,
                        properties: {
                            '$os': 'linux',
                            '$browser': 'Discord Client',
                            '$device': 'discord.js'
                        }
                    }
                }));

                heartbeatInterval = setInterval(() => {
                    ws.send(JSON.stringify({
                        op: 1,
                        d: sequence
                    }));
                }, heartbeat_interval);
            }

            if (t === 'READY') {
                sessionId = d.session_id;

                ws.send(JSON.stringify({
                    op: 4,
                    d: {
                        guild_id: guildId,
                        channel_id: channelId,
                        self_mute: false,
                        self_deaf: false
                    }
                }));

                activeConnections.set(userId, {
                    ws,
                    guildId,
                    channelId,
                    heartbeatInterval,
                    connectedAt: Date.now()
                });
                setUserVoiceConfig(userId, { servidorId: guildId, canalVozId: channelId, connectedAt: Date.now() });
                setExecutionActive(userId, 'farm_call');
            }

            if (t === 'VOICE_STATE_UPDATE') {
                if (d.user_id === userId && d.channel_id === null) {
                    if (heartbeatInterval) clearInterval(heartbeatInterval);
                    ws.close();
                    activeConnections.delete(userId);
                    deleteUserVoiceConfig(userId);
                    removeExecution(userId, 'farm_call');
                }
            }

            if (op === 11) {
                // Heartbeat ACK recebido
            }
        });

        ws.on('close', (code, reason) => {
            if (heartbeatInterval) clearInterval(heartbeatInterval);
        });

        ws.on('error', (error) => {
            if (heartbeatInterval) clearInterval(heartbeatInterval);
        });

    } catch (error) {
        console.error('Erro ao restaurar conexão de voz:', error);
        deleteUserVoiceConfig(userId);
    }
}

async function handleFarmCallModal(interaction) {
    const servidorId = interaction.fields.getTextInputValue('servidor_id').trim();
    const canalVozId = interaction.fields.getTextInputValue('canal_voz_id').trim();
    const userId = interaction.user.id;

    setUserVoiceConfig(userId, { servidorId, canalVozId });

    const container = new ContainerBuilder();
    container.setAccentColor(0x8a2be2);

    container.addSectionComponents(
        new SectionBuilder()
            .addTextDisplayComponents(
                new TextDisplayBuilder({
                    content: `# Voice Farmer\n\nOlá **${interaction.user.username}** ao painel de gerenciamento do Voice Farmer\n\n**Status Configurações**\n-# ID do Servidor: \`${servidorId}\`\n-# ID da call: \`${canalVozId}\``
                })
            )
            .setThumbnailAccessory(
                new ThumbnailBuilder({
                    media: { url: interaction.client.user.displayAvatarURL() }
                })
            )
    );

    container.addSeparatorComponents(
        new SeparatorBuilder({ spacing: SeparatorSpacingSize.Small, divider: true })
    );

    const actionRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId('voice_farmer_iniciar')
            .setLabel('Iniciar')
            .setEmoji(`${Emojis.get('play')}`)
            .setStyle(3),
        new ButtonBuilder()
            .setCustomId('voice_farmer_configurar')
            .setLabel('Configurar')
            .setEmoji(`${Emojis.get('configurar')}`)
            .setStyle(2)
    );

    container.addActionRowComponents(actionRow);

    const voltarButton = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId('voltar_funcoes')
            .setEmoji(`${Emojis.get('voltar') || '◀️'}`)
            .setStyle(2)
    );

    await interaction.update({
        components: [container.toJSON(), voltarButton],
        flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2]
    });

    return true;
}

async function handleFarmCallSelect(interaction) {
    const userId = interaction.user.id;
    const voiceConfig = getUserVoiceConfig(userId);
    const isActive = isExecutionActive(userId, 'farm_call');

    const servidorId = voiceConfig?.servidorId || 'Não configurado';
    const canalId = voiceConfig?.canalVozId || 'Não configurado';
    const connectionTime = isActive ? getConnectionTime(userId) : null;

    let statusText = `# Voice Farmer\n\nOlá **${interaction.user.username}** ao painel de gerenciamento do Voice Farmer\n\n**Status Configurações**\n-# ID do Servidor: \`${servidorId}\`\n-# ID da call: \`${canalId}\``;
    
    if (connectionTime) {
        statusText += `\n-# Conectado: ${connectionTime}`;
    }

    const container = new ContainerBuilder();
    container.setAccentColor(0x8a2be2);

    container.addSectionComponents(
        new SectionBuilder()
            .addTextDisplayComponents(
                new TextDisplayBuilder({
                    content: statusText
                })
            )
            .setThumbnailAccessory(
                new ThumbnailBuilder({
                    media: { url: interaction.client.user.displayAvatarURL() }
                })
            )
    );

    container.addSeparatorComponents(
        new SeparatorBuilder({ spacing: SeparatorSpacingSize.Small, divider: true })
    );

    const isConfigured = voiceConfig && voiceConfig.servidorId && voiceConfig.canalVozId;

    const actionRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(isActive ? 'voice_farmer_parar' : 'voice_farmer_iniciar')
            .setLabel(isActive ? 'Parar' : 'Iniciar')
            .setEmoji(`${Emojis.get(isActive ? 'pausar' : 'play')}`)
            .setStyle(isActive ? 4 : 3)
            .setDisabled(!isConfigured),
        new ButtonBuilder()
            .setCustomId('voice_farmer_configurar')
            .setLabel('Configurar')
            .setEmoji(`${Emojis.get('configurar')}`)
            .setStyle(2)
    );

    container.addActionRowComponents(actionRow);

    const voltarButton = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId('voltar_funcoes')
            .setEmoji(`${Emojis.get('voltar') || '◀️'}`)
            .setStyle(2)
    );

    await interaction.update({
        components: [container.toJSON(), voltarButton],
        flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2]
    });

    return true;
}

async function handleVoiceFarmerConfigurar(interaction) {
    try {
        const modal = new ModalBuilder()
            .setCustomId('modal_farm_call')
            .setTitle('Configurar Voice Farmer');

        const servidorIdInput = new TextInputBuilder()
            .setCustomId('servidor_id')
            .setLabel('ID do Servidor')
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('Digite o ID do servidor')
            .setRequired(true);

        const canalVozIdInput = new TextInputBuilder()
            .setCustomId('canal_voz_id')
            .setLabel('ID do Canal de Voz')
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('Digite o ID do canal de voz')
            .setRequired(true);

        const firstActionRow = new ActionRowBuilder().addComponents(servidorIdInput);
        const secondActionRow = new ActionRowBuilder().addComponents(canalVozIdInput);

        modal.addComponents(firstActionRow, secondActionRow);

        await interaction.showModal(modal);
    } catch (error) {
        console.error('Erro ao abrir modal de configuração:', error);
    }
    return true;
}

async function handleVoiceFarmerIniciar(interaction) {
    const userId = interaction.user.id;
    const voiceConfig = getUserVoiceConfig(userId);

    if (!voiceConfig || !voiceConfig.servidorId || !voiceConfig.canalVozId) {
        await interaction.reply({
            content: 'Configure o Voice Farmer antes de iniciar.',
            ephemeral: true
        });
        return true;
    }

    const tokens = loadTokens();
    const token = tokens[userId];

    if (!token) {
        await interaction.reply({
            content: 'Token não encontrado. Configure seu token primeiro.',
            ephemeral: true
        });
        return true;
    }

    await interaction.deferUpdate();

    try {
        const fetch = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args));
        const baseUrl = 'https://discord.com/api/v10';
        const headers = { 'Authorization': token, 'Content-Type': 'application/json' };

        const channelResponse = await fetch(`${baseUrl}/channels/${voiceConfig.canalVozId}`, { headers });
        if (!channelResponse.ok) {
            await interaction.followUp({
                content: 'Não foi possível encontrar o canal de voz. Verifique o ID e tente novamente.',
                ephemeral: true
            });
            return true;
        }

        const channel = await channelResponse.json();
        if (channel.type !== 2 && channel.type !== 13) {
            await interaction.followUp({
                content: 'O ID fornecido não é de um canal de voz.',
                ephemeral: true
            });
            return true;
        }

        const gatewayResponse = await fetch(`${baseUrl}/gateway`, { headers });
        if (!gatewayResponse.ok) {
            throw new Error('Não foi possível obter gateway.');
        }

        const gatewayData = await gatewayResponse.json();
        const gatewayUrl = `${gatewayData.url}/?v=10&encoding=json`;

        const ws = new WebSocket(gatewayUrl);
        let heartbeatInterval;
        let sessionId;
        let sequence = null;

        ws.on('message', async (data) => {
            const payload = JSON.parse(data);
            const { op, d, s, t } = payload;

            if (s) sequence = s;

            if (op === 10) {
                const { heartbeat_interval } = d;

                ws.send(JSON.stringify({
                    op: 2,
                    d: {
                        token: token,
                        properties: {
                            '$os': 'linux',
                            '$browser': 'Discord Client',
                            '$device': 'discord.js'
                        }
                    }
                }));

                heartbeatInterval = setInterval(() => {
                    ws.send(JSON.stringify({ op: 1, d: sequence }));
                }, heartbeat_interval);
            }

            if (t === 'READY') {
                sessionId = d.session_id;

                ws.send(JSON.stringify({
                    op: 4,
                    d: {
                        guild_id: voiceConfig.servidorId,
                        channel_id: voiceConfig.canalVozId,
                        self_mute: false,
                        self_deaf: false
                    }
                }));

                const connectedAt = Date.now();
                activeConnections.set(userId, {
                    ws,
                    guildId: voiceConfig.servidorId,
                    channelId: voiceConfig.canalVozId,
                    heartbeatInterval,
                    connectedAt
                });
                setUserVoiceConfig(userId, { servidorId: voiceConfig.servidorId, canalVozId: voiceConfig.canalVozId, connectedAt });
                setExecutionActive(userId, 'farm_call');

                const connectionTime = getConnectionTime(userId);
                const statusText = `# Voice Farmer\n\nOlá **${interaction.user.username}** ao painel de gerenciamento do Voice Farmer\n\n**Status Configurações**\n-# ID do Servidor: \`${voiceConfig.servidorId}\`\n-# ID da call: \`${voiceConfig.canalVozId}\`\n-# Conectado: ${connectionTime || 'agora'}`;

                const container = new ContainerBuilder();
                container.setAccentColor(0x8a2be2);

                container.addSectionComponents(
                    new SectionBuilder()
                        .addTextDisplayComponents(
                            new TextDisplayBuilder({
                                content: statusText
                            })
                        )
                        .setThumbnailAccessory(
                            new ThumbnailBuilder({
                                media: { url: interaction.client.user.displayAvatarURL() }
                            })
                        )
                );

                container.addSeparatorComponents(
                    new SeparatorBuilder({ spacing: SeparatorSpacingSize.Small, divider: true })
                );

                const actionRow = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId('voice_farmer_parar')
                        .setLabel('Parar')
                        .setEmoji(`${Emojis.get('pausar')}`)
                        .setStyle(4),
                    new ButtonBuilder()
                        .setCustomId('voice_farmer_configurar')
                        .setLabel('Configurar')
                        .setEmoji(`${Emojis.get('configurar')}`)
                        .setStyle(2)
                );

                container.addActionRowComponents(actionRow);

                const voltarButton = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId('voltar_funcoes')
                        .setEmoji(`${Emojis.get('voltar') || '◀️'}`)
                        .setStyle(2)
                );

                await interaction.editReply({
                    components: [container.toJSON(), voltarButton],
                    flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2]
                });
            }

            if (t === 'VOICE_STATE_UPDATE') {
                if (d.user_id === userId && d.channel_id === null) {
                    if (heartbeatInterval) clearInterval(heartbeatInterval);
                    ws.close();
                    activeConnections.delete(userId);
                    deleteUserVoiceConfig(userId);
                    removeExecution(userId, 'farm_call');
                }
            }
        });

        ws.on('close', (code, reason) => {
            if (heartbeatInterval) clearInterval(heartbeatInterval);
        });

        ws.on('error', (error) => {
            if (heartbeatInterval) clearInterval(heartbeatInterval);
        });

    } catch (error) {
        console.error(error);
        await interaction.followUp({
            content: `Erro ao conectar ao canal de voz: ${error.message}`,
            ephemeral: true
        });
    }
    return true;
}

async function handleVoiceFarmerParar(interaction) {
    const userId = interaction.user.id;
    const voiceConfig = getUserVoiceConfig(userId);

    await interaction.deferUpdate();

    if (disconnectFromCall(userId)) {
        const servidorId = voiceConfig?.servidorId || 'Não configurado';
        const canalId = voiceConfig?.canalVozId || 'Não configurado';

        const container = new ContainerBuilder();
        container.setAccentColor(0x8a2be2);

        container.addSectionComponents(
            new SectionBuilder()
                .addTextDisplayComponents(
                    new TextDisplayBuilder({
                        content: `# Voice Farmer\n\nOlá **${interaction.user.username}** ao painel de gerenciamento do Voice Farmer\n\n**Status Configurações**\n-# ID do Servidor: \`${servidorId}\`\n-# ID da call: \`${canalId}\``
                    })
                )
                .setThumbnailAccessory(
                    new ThumbnailBuilder({
                        media: { url: interaction.client.user.displayAvatarURL() }
                    })
                )
        );

        container.addSeparatorComponents(
            new SeparatorBuilder({ spacing: SeparatorSpacingSize.Small, divider: true })
        );

        const isConfigured = voiceConfig && voiceConfig.servidorId && voiceConfig.canalVozId;

        const actionRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId('voice_farmer_iniciar')
                .setLabel('Iniciar')
                .setEmoji(`${Emojis.get('play')}`)
                .setStyle(3)
                .setDisabled(!isConfigured),
            new ButtonBuilder()
                .setCustomId('voice_farmer_configurar')
                .setLabel('Configurar')
                .setEmoji(`${Emojis.get('configurar')}`)
                .setStyle(2)
        );

        container.addActionRowComponents(actionRow);

        const voltarButton = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId('voltar_funcoes')
                .setEmoji(`${Emojis.get('voltar') || '◀️'}`)
                .setStyle(2)
        );

        await interaction.editReply({
            components: [container.toJSON(), voltarButton],
            flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2]
        });
    } else {
        await interaction.followUp({
            content: 'Você não está conectado a nenhum canal de voz.',
            ephemeral: true
        });
    }
    return true;
}

module.exports = { 
    farmCall, 
    disconnectFromCall, 
    farmCallRestore, 
    handleFarmCallModal, 
    handleFarmCallSelect, 
    getUserVoiceConfig,
    handleVoiceFarmerConfigurar,
    handleVoiceFarmerIniciar,
    handleVoiceFarmerParar
};
