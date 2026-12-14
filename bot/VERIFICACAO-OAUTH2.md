# Verificação OAuth2 — Metrópole Roleplay

O módulo `verification.mjs` foi integrado ao processo atual do BOT METRÓPOLE. Ele reutiliza o cliente Discord e o servidor HTTP existentes; não inicia um segundo bot nem abre outra porta.

## Variáveis de ambiente

Configure na hospedagem, sem publicar os valores:

- `DISCORD_CLIENT_ID`: ID da aplicação Discord usada pelo bot.
- `DISCORD_CLIENT_SECRET`: OAuth2 Client Secret da mesma aplicação.
- `SESSION_SECRET`: segredo aleatório longo para as sessões web (gere com `openssl rand -hex 32`).
- `BASE_URL`: endereço público HTTPS do serviço, sem barra no final.
- `DISCORD_GUILD_ID`: ID do servidor Metrópole. Se já existir `GUILD_ID`, ele também é reutilizado.
- O token do bot já existente é reutilizado: `DISCORD_BOT_TOKEN`, `DISCORD_TOKEN` ou `BOT_TOKEN`.

## Discord Developer Portal

Em OAuth2 > Redirects, cadastre exatamente:

```
https://SEU-DOMINIO-PUBLICO/auth/callback
```

O endereço precisa corresponder exatamente a `BASE_URL/auth/callback`. Não use localhost para membros externos.

## Configuração no Discord

1. Confirme que o bot está no servidor Metrópole.
2. Dê ao bot `Manage Roles`, `View Channels` e acesso para enviar mensagens no canal de logs.
3. Mova o cargo mais alto do bot acima do cargo que será entregue aos membros.
4. Reinicie a hospedagem para instalar as dependências `express` e `express-session`.
5. Quando o bot estiver online, use `/panel` como administrador.
6. Escolha o cargo Verificado, o canal privado de logs e publique o painel no canal de verificação.

## Rotas

- `/`: página de verificação.
- `/sobre`: explicação do fluxo e dos dados registrados.
- `/auth/login`: início do OAuth2.
- `/auth/callback`: retorno do Discord.
- `/verify-health`: verificação de saúde do módulo.

O endpoint já existente `/health` e a API de registros Roblox continuam preservados.

## Privacidade

O fluxo solicita os escopos `identify`, `email` e `guilds.join`. O canal de logs recebe o e-mail disponibilizado pelo Discord e o IP parcialmente ocultado, conforme o código original do pacote integrado. Restrinja esse canal à equipe autorizada. Tokens OAuth2 não são gravados nos logs nem armazenados pelo módulo. Não compartilhe os segredos da hospedagem.
