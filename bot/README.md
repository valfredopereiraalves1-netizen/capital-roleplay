# BOT METRÓPOLE

Bot Discord em Node.js, separado na pasta `bot/` do repositório.

## Fadehost

Configure o serviço para executar a partir da pasta `bot` (Root Directory / Working Directory: `bot`) e use o runtime Node.js.

- Build/install: `npm install`
- Start command: `npm start`

## Variáveis de ambiente

Obrigatória:
- `DISCORD_TOKEN`: token do bot (somente nas variáveis privadas da Fadehost).

Opcionais:
- `GUILD_ID`: ID do servidor para registrar o comando imediatamente no servidor.
- `TICKET_CATEGORY_ID`: ID da categoria onde os canais de ticket serão criados.
- `SUPPORT_ROLE_ID`: ID do cargo que terá acesso aos tickets.
- `TICKET_IMAGE_URL`: imagem exibida quando um ticket abrir. Se omitida, usa a imagem definida no código.

## Uso

1. Convide o bot para o servidor com permissões de gerenciar canais, ver canais, enviar mensagens e incorporar links.
2. Dê ao bot acesso à categoria configurada.
3. Configure as variáveis opcionais na Fadehost.
4. No Discord, um administrador com **Gerenciar servidor** executa `/painel-tickets` para publicar o painel geral (Suporte geral, Denúncia e Assuntos da equipe).
5. Para atendimento de compras, o membro usa o comando separado `/compras`, que abre diretamente um ticket privado.
6. Cada pessoa pode manter apenas um ticket aberto por vez; ao fechar, poderá abrir outro.

O bot verifica canais existentes pelo tópico, então a trava de ticket continua funcionando após reinicializações.

## Segurança

Nunca coloque o token no GitHub, neste arquivo ou em mensagens. Mantenha-o apenas como variável privada na Fadehost.
