const { EmbedBuilder } = require('discord.js');

const PREFIX = '.';
const numberEmojis = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣'];

function formatDuration(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [days ? `${days}d` : null, hours ? `${hours}h` : null,
    minutes ? `${minutes}m` : null, `${seconds}s`].filter(Boolean).join(' ');
}

async function handlePrefixCommand(message, client) {
  const content = message.content.trim();
  if (!content.startsWith(PREFIX)) return false;

  const [rawCommand, ...args] = content.slice(PREFIX.length).split(/\s+/);
  const command = (rawCommand || '').toLowerCase();
  const target = message.mentions.users.first();

  const commands = {
    help: async () => {
      const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle('📚 Ayuda | BDX Studio')
        .setDescription('Comandos disponibles para toda la comunidad. Los comandos de administración existentes siguen usando **/**.')
        .addFields(
          { name: '🌐 Información', value: '`.server` · `.serverinfo` · `.membercount` · `.rules` · `.invite`' },
          { name: '👤 Usuarios', value: '`.userinfo [@usuario]` · `.avatar [@usuario]`' },
          { name: '🤖 Bot', value: '`.ping` · `.botinfo` · `.uptime`' },
          { name: '💬 Comunidad', value: '`.suggest <texto>` · `.poll <pregunta> | <opción 1> | <opción 2>`' }
        )
        .setFooter({ text: 'BDX Studio • Comandos públicos' });
      await message.reply({ embeds: [embed], allowedMentions: { repliedUser: false } });
    },

    ping: async () => {
      await message.reply({ content: `🏓 Pong: **${client.ws.ping} ms**`, allowedMentions: { repliedUser: false } });
    },

    server: async () => {
      const guild = message.guild;
      const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle(`🌐 ${guild.name}`)
        .setThumbnail(guild.iconURL({ size: 256 }) || client.user.displayAvatarURL())
        .addFields(
          { name: '👥 Miembros', value: ` ${guild.memberCount}`, inline: true },
          { name: '📅 Creado', value: ` <t:${Math.floor(guild.createdTimestamp / 1000)}:D>`, inline: true }
        );
      await message.reply({ embeds: [embed], allowedMentions: { repliedUser: false } });
    },

    serverinfo: async () => {
      const guild = message.guild;
      const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle('📊 Información del servidor')
        .setThumbnail(guild.iconURL({ size: 256 }) || client.user.displayAvatarURL())
        .addFields(
          { name: 'Nombre', value: guild.name, inline: true },
          { name: 'ID', value: guild.id, inline: true },
          { name: 'Miembros', value: String(guild.memberCount), inline: true },
          { name: 'Canales', value: String(guild.channels.cache.size), inline: true },
          { name: 'Roles', value: String(guild.roles.cache.size), inline: true },
          { name: 'Creación', value: `<t:${Math.floor(guild.createdTimestamp / 1000)}:D>`, inline: true }
        );
      await message.reply({ embeds: [embed], allowedMentions: { repliedUser: false } });
    },

    membercount: async () => {
      await message.reply({ content: `👥 **${message.guild.name}** tiene **${message.guild.memberCount}** miembros.`, allowedMentions: { repliedUser: false } });
    },

    userinfo: async () => {
      const user = target || message.author;
      const member = await message.guild.members.fetch(user.id).catch(() => null);
      const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle('👤 Información del usuario')
        .setThumbnail(user.displayAvatarURL({ size: 256 }))
        .addFields(
          { name: 'Usuario', value: user.tag, inline: true },
          { name: 'ID', value: user.id, inline: true },
          { name: 'Cuenta creada', value: `<t:${Math.floor(user.createdTimestamp / 1000)}:D>`, inline: true }
        );
      if (member?.joinedTimestamp) {
        embed.addFields({ name: 'Se unió al servidor', value: `<t:${Math.floor(member.joinedTimestamp / 1000)}:D>`, inline: true });
      }
      await message.reply({ embeds: [embed], allowedMentions: { repliedUser: false } });
    },

    avatar: async () => {
      const user = target || message.author;
      const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle(`🖼️ Avatar de ${user.username}`)
        .setImage(user.displayAvatarURL({ size: 1024 }));
      await message.reply({ embeds: [embed], allowedMentions: { repliedUser: false } });
    },

    botinfo: async () => {
      const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle('🤖 BDX Studio Bot')
        .setThumbnail(client.user.displayAvatarURL())
        .setDescription('Bot oficial de comunidad de BDX Studio.')
        .addFields(
          { name: 'Versión', value: 'Discord.js v14', inline: true },
          { name: 'Servidores', value: String(client.guilds.cache.size), inline: true },
          { name: 'Usuarios', value: String(client.guilds.cache.reduce((sum, guild) => sum + (guild.memberCount || 0), 0)), inline: true }
        );
      await message.reply({ embeds: [embed], allowedMentions: { repliedUser: false } });
    },

    uptime: async () => {
      await message.reply({ content: `⏱️ Llevo activo **${formatDuration(client.uptime || 0)}**.`, allowedMentions: { repliedUser: false } });
    },

    rules: async () => {
      const channel = message.guild.channels.cache.find(ch =>
        ch.isTextBased() && ['reglas', 'rules', 'normas'].includes(ch.name.toLowerCase())
      );
      const response = channel
        ? `📜 Puedes consultar las reglas de la comunidad aquí: ${channel}`
        : '📜 No encontré un canal llamado #reglas, #rules o #normas. Consulta las reglas fijadas en el servidor.';
      await message.reply({ content: response, allowedMentions: { repliedUser: false } });
    },

    invite: async () => {
      const invite = process.env.SERVER_INVITE_URL || (message.guild.vanityURLCode ? `https://discord.gg/${message.guild.vanityURLCode}` : null);
      await message.reply({
        content: invite ? `🔗 Invitación de BDX Studio: ${invite}` : '🔗 Pide al equipo el enlace de invitación de BDX Studio.',
        allowedMentions: { repliedUser: false }
      });
    },

    suggest: async () => {
      const suggestion = args.join(' ').trim();
      if (!suggestion) {
        return message.reply({ content: 'Uso: `.suggest <tu sugerencia>`', allowedMentions: { repliedUser: false } });
      }
      const configuredChannel = process.env.SUGGESTIONS_CHANNEL_ID;
      const channel = configuredChannel
        ? await message.guild.channels.fetch(configuredChannel).catch(() => null)
        : message.channel;
      if (!channel?.isTextBased()) {
        return message.reply({ content: 'No se encontró el canal de sugerencias. Contacta con el equipo.', allowedMentions: { repliedUser: false } });
      }
      const embed = new EmbedBuilder()
        .setColor(0x2ECC71)
        .setTitle('💡 Nueva sugerencia')
        .setDescription(suggestion)
        .addFields({ name: 'Autor', value: message.author.tag })
        .setTimestamp();
      const sent = await channel.send({ embeds: [embed] });
      await sent.react('👍').catch(() => {});
      await sent.react('👎').catch(() => {});
      await message.reply({ content: '✅ Tu sugerencia fue enviada. ¡Gracias por ayudar a mejorar la comunidad!', allowedMentions: { repliedUser: false } });
    },

    poll: async () => {
      const parts = args.join(' ').split('|').map(part => part.trim()).filter(Boolean);
      if (parts.length < 3 || parts.length > 6) {
        return message.reply({
          content: 'Uso: `.poll <pregunta> | <opción 1> | <opción 2>` (hasta 5 opciones).',
          allowedMentions: { repliedUser: false }
        });
      }
      const [question, ...options] = parts;
      const description = options.map((option, index) => `${numberEmojis[index]} ${option}`).join('\n');
      const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle(`📊 ${question}`)
        .setDescription(description)
        .setFooter({ text: `Encuesta creada por ${message.author.tag}` })
        .setTimestamp();
      const sent = await message.channel.send({ embeds: [embed] });
      for (let i = 0; i < options.length; i++) await sent.react(numberEmojis[i]).catch(() => {});
      await message.reply({ content: '✅ Encuesta publicada.', allowedMentions: { repliedUser: false } });
    }
  };

  if (!Object.hasOwn(commands, command)) return false;
  try {
    await commands[command]();
  } catch (error) {
    console.error(`Error en comando .${command}:`, error);
    await message.reply({ content: 'No pude ejecutar ese comando. Comprueba los permisos del bot y vuelve a intentarlo.', allowedMentions: { repliedUser: false } }).catch(() => {});
  }
  return true;
}

module.exports = { handlePrefixCommand };
