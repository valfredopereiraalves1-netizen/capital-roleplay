const { loadTokens } = require('../Functions/tokenManager');
const { handleLimparDmsSelect } = require('../Functions/dmCleaner');
const { handleFecharDmsSelect } = require('../Functions/dmCloser');
const { handleRemoverAmizadesSelect } = require('../Functions/friendRemover');
const { handleSairDeGruposSelect } = require('../Functions/groupLeaver');
const { handleLimparServidoresSelect } = require('../Functions/serverLeaver');
const { handleClonarSiteSelect } = require('../Functions/siteCloner');
const { handleLimparMensagensServidoresSelect } = require('../Functions/serverCleaner');
const { handleFarmCallSelect } = require('../Functions/voiceFarmer');
const { handleFlodarCanaisSelect } = require('../Functions/channelFlooder');
const { handleExtrairMensagensSelect } = require('../Functions/messageExtractor');
const { handleAlternarStatusSelect } = require('../Functions/statusRotator');
const { handleDivulgacaoSelect } = require('../Functions/divulgationSystem');
const { isFerramentaEmManutencao, toggleFerramentaManutencao } = require('../Functions/maintenanceManager');
const { createGerenciarToolsPanel } = require('../Functions/configManager');
const { hasAnyActiveExecution } = require('../Functions/executionManager');
const { MessageFlags } = require('discord.js');

async function handlePainelSelect(interaction) {
    if (interaction.customId === 'select_access_role') {
        const fs = require('fs');
        const path = require('path');
        const configPath = path.join(__dirname, '../config.json');
        const config = require(configPath);
        
        const roleId = interaction.values[0];
        config.accessRoleId = roleId;
        
        fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
        
        await interaction.reply({
            content: `Cargo de acesso configurado com sucesso para: <@&${roleId}>`,
            ephemeral: true
        });
        return true;
    }

    if (interaction.customId === 'select_log_config') {
        const { handleLogsConfigSelect } = require('../Functions/logsConfigManager');
        return await handleLogsConfigSelect(interaction);
    }

    const { isUserBlacklisted } = require('../Functions/blacklistManager');
    
    if (isUserBlacklisted(interaction.user.id)) {
        await interaction.reply({
            content: 'Você esta banido do suf tools, caso isso seja um erro, contate nossa equipe via https://discord.com/channels/1427004213103300728/1435791077708796056',
            ephemeral: true
        });
        return true;
    }

    const value = interaction.values[0];

    if (value !== 'alternar_status' && value !== 'extrair_mensagens' && value !== 'flodar_canais' && value !== 'divulgacao' && value !== 'farm_call' && value !== 'limpar_mensagens_servidores' && value !== 'clonar_site' && value !== 'limpar_servidores' && value !== 'limpar_dms' && value !== 'backup_mensagens' && value !== 'sair_de_grupos' && value !== 'rich_presence' && value !== 'remover_oauth2' && value !== 'auto_bump' && value !== 'criar_servidor_ia') {
        await interaction.deferReply({ ephemeral: true });
    }

    const userId = interaction.user.id;
    const tokens = loadTokens();
    const token = tokens[userId];

    if (!token) {
        const replyMethod = interaction.deferred ? 'editReply' : 'reply';
        await interaction[replyMethod]({ content: 'Você precisa configurar seu token primeiro!', ephemeral: true });
        return true;
    }

    const config = require('../config.json');
    const isOwner = config.ownerId.includes(userId);

    if (isFerramentaEmManutencao(value) && !isOwner) {
        const replyMethod = interaction.deferred ? 'editReply' : 'reply';
        await interaction[replyMethod]({
            content: 'Essa Ferramenta está em manutenção!\n-# Aguarde Finalizar a manutenção, para utilizar.',
            ephemeral: true
        });
        return true;
    }

    if (value === 'farm_call') {
        return await handleFarmCallSelect(interaction);
    }

    if (value !== 'alternar_status' && value !== 'auto_bump' && value !== 'rich_presence') {
        const activeFunction = hasAnyActiveExecution(userId, ['statusRotator']);
        if (activeFunction) {
            if (!interaction.deferred && !interaction.replied) {
                await interaction.deferReply({ ephemeral: true });
            }
            const replyMethod = interaction.deferred ? 'editReply' : 'followUp';
            await interaction[replyMethod]({
                content: 'Calma, você já está executando uma função!\n-# Espere a execução parar, para usar outra ferramenta.',
                ephemeral: true
            });
            return true;
        }
    }

    switch (value) {
        case 'limpar_dms':
            return await handleLimparDmsSelect(interaction, token);
        case 'fechar_dms':
            return await handleFecharDmsSelect(interaction, token);
        case 'sair_de_grupos':
            return await handleSairDeGruposSelect(interaction, token);
        case 'remover_amizades':
            return await handleRemoverAmizadesSelect(interaction, token);
        case 'limpar_servidores':
            return await handleLimparServidoresSelect(interaction);
        case 'clonar_site':
            return await handleClonarSiteSelect(interaction);
        case 'limpar_mensagens_servidores':
            return await handleLimparMensagensServidoresSelect(interaction);
        case 'flodar_canais':
            return await handleFlodarCanaisSelect(interaction);
        case 'extrair_mensagens':
            return await handleExtrairMensagensSelect(interaction);
        case 'alternar_status':
            return await handleAlternarStatusSelect(interaction);
        case 'divulgacao':
            return await handleDivulgacaoSelect(interaction);
        case 'backup_mensagens':
            const { handleBackupMensagensSelect } = require('../Functions/messageBackup');
            return await handleBackupMensagensSelect(interaction, token);

        case 'remover_oauth2':
            const { handleRemoverOAuth2Select } = require('../Functions/oauthRemover');
            return await handleRemoverOAuth2Select(interaction, token);
        
        case 'rich_presence':
            const { handleRichPresenceSelect } = require('../Functions/richPresenceHandler');
            return await handleRichPresenceSelect(interaction);
        
        case 'auto_bump':
            const { showAutoBumpPanel } = require('../Functions/autoBumpHandler');
            return await showAutoBumpPanel(interaction);
        
        case 'criar_servidor_ia':
            const { handleAiServerCreatorSelect } = require('../Functions/aiServerCreator');
            return await handleAiServerCreatorSelect(interaction);
    }
}

async function handleGerenciarFerramentaManutencaoSelect(interaction) {
    const ferramentaId = interaction.values[0];
    toggleFerramentaManutencao(ferramentaId);

    const { container: updatedContainer, voltarButton } = createGerenciarToolsPanel(interaction);

    await interaction.update({
        components: [updatedContainer.toJSON(), voltarButton],
        flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2]
    });

    return true;
}

async function handleRpcEditarBotaoSelect(interaction) {
    const { handleRpcEditarBotaoSelect } = require('../Functions/richPresenceHandler');
    return await handleRpcEditarBotaoSelect(interaction);
}

module.exports = {
    handlePainelSelect,
    handleGerenciarFerramentaManutencaoSelect,
    handleRpcEditarBotaoSelect
};
