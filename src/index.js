require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const {
  Client, GatewayIntentBits, Partials, Events, EmbedBuilder, ActionRowBuilder,
  ButtonBuilder, ButtonStyle, ChannelType, PermissionFlagsBits, ModalBuilder,
  TextInputBuilder, TextInputStyle, REST, Routes
} = require('discord.js');
const { commands } = require('./commands');
const { handlePrefixCommand } = require('./community-commands');

const required = ['DISCORD_TOKEN', 'CLIENT_ID'];
for (const key of required) {
  if (!process.env[key]) {
    console.error(`Falta la variable obligatoria ${key}`);
    process.exit(1);
  }
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Channel, Partials.Message]
});

const cooldowns = new Map();
const recentMessages = new Map();
const giveawayFile = path.join(__dirname, '..', 'data', 'giveaways.json');
const activeGiveaways = new Map();
const giveawayTimers = new Map();

const economyFile = path.join(__dirname, '..', 'data', 'economy.json');

function loadEconomy() {
  try {
    if (!fs.existsSync(economyFile)) return {};
    const parsed = JSON.parse(fs.readFileSync(economyFile, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (error) {
    console.error('No se pudo cargar la economía virtual:', error);
    return {};
  }
}

const economy = loadEconomy();

function saveEconomy() {
  fs.mkdirSync(path.dirname(economyFile), { recursive: true });
  const temporaryFile = economyFile + '.tmp';
  fs.writeFileSync(temporaryFile, JSON.stringify(economy, null, 2));
  fs.renameSync(temporaryFile, economyFile);
}

function getWallet(guildId, userId) {
  const key = guildId + ':' + userId;
  if (!economy[key]) economy[key] = { balance: 0, lastWorkAt: 0, lastDailyAt: 0 };
  return economy[key];
}


function loadGiveaways() {
  try {
    if (!fs.existsSync(giveawayFile)) return [];
    const parsed = JSON.parse(fs.readFileSync(giveawayFile, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error('No se pudieron cargar los sorteos guardados:', error);
    return [];
  }
}

function saveGiveaways() {
  fs.mkdirSync(path.dirname(giveawayFile), { recursive: true });
  fs.writeFileSync(giveawayFile, JSON.stringify([...activeGiveaways.values()], null, 2));
}

function scheduleGiveaway(giveaway) {
  const previousTimer = giveawayTimers.get(giveaway.messageId);
  if (previousTimer) clearTimeout(previousTimer);
  const remaining = giveaway.endsAt - Date.now();
  if (remaining <= 0) {
    finishGiveaway(giveaway).catch(error => console.error('Error finalizando sorteo:', error));
    return;
  }
  const timer = setTimeout(() => scheduleGiveaway(giveaway), Math.min(remaining, 2147480000));
  giveawayTimers.set(giveaway.messageId, timer);
}

async function finishGiveaway(giveaway) {
  if (!activeGiveaways.has(giveaway.messageId)) return;
  const timer = giveawayTimers.get(giveaway.messageId);
  if (timer) clearTimeout(timer);
  giveawayTimers.delete(giveaway.messageId);
  activeGiveaways.delete(giveaway.messageId);
  saveGiveaways();
  const channel = await client.channels.fetch(giveaway.channelId).catch(() => null);
  if (!channel || !channel.isTextBased()) return;
  const entries = [...new Set(giveaway.entries || [])];
  for (let i = entries.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [entries[i], entries[j]] = [entries[j], entries[i]];
  }
  const winners = entries.slice(0, giveaway.winnerCount);
  const winnerMentions = winners.map(id => `<@${id}>`).join(', ');
  const result = winners.length
    ? `🎉 ¡Felicidades ${winnerMentions}!\n\n🎫 Para reclamar el premio, abre un ticket con el equipo de BDX Studio.`
    : 'No hubo participantes, por lo que no se pudo elegir un ganador.';
  const embed = new EmbedBuilder()
    .setColor(0x2ECC71)
    .setTitle('🏆 Sorteo finalizado')
    .setDescription(`**Premio:** ${giveaway.prize}\n**Participantes:** ${entries.length}\n\n${result}`)
    .setTimestamp();
  await channel.send({ embeds: [embed], allowedMentions: { users: winners } }).catch(console.error);
}
const truthy = value => String(value).toLowerCase() === 'true';

async function sendLog(guild, description, color = 0x5865F2) {
  const id = process.env.LOG_CHANNEL_ID;
  if (!id) return;
  const channel = await guild.channels.fetch(id).catch(() => null);
  if (!channel?.isTextBased()) return;
  const embed = new EmbedBuilder().setColor(color).setDescription(description).setTimestamp();
  channel.send({ embeds: [embed] }).catch(() => {});
}

client.once(Events.ClientReady, readyClient => {
  console.log(`BDX Studio conectado como ${readyClient.user.tag}`);
  readyClient.user.setActivity('BDX Studio', { type: 3 });
  for (const giveaway of loadGiveaways()) {
    activeGiveaways.set(giveaway.messageId, giveaway);
    scheduleGiveaway(giveaway);
  }
});

client.on(Events.GuildMemberAdd, async member => {
  const id = process.env.WELCOME_CHANNEL_ID;
  if (!id) return;
  const channel = await member.guild.channels.fetch(id).catch(() => null);
  if (!channel?.isTextBased()) return;
  const embed = new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle('¡Nuevo miembro en BDX Studio!')
    .setDescription(`¡Bienvenido/a ${member}!
Ahora somos **${member.guild.memberCount}** miembros.`)
    .setThumbnail(member.user.displayAvatarURL())
    .setTimestamp();
  channel.send({ embeds: [embed] }).catch(() => {});
});

client.on(Events.GuildMemberRemove, async member => {
  const id = process.env.GOODBYE_CHANNEL_ID;
  if (!id) return;
  const channel = await member.guild.channels.fetch(id).catch(() => null);
  if (channel?.isTextBased()) channel.send(`👋 **${member.user.tag}** salió de BDX Studio.`).catch(() => {});
});

client.on(Events.MessageCreate, async message => {
  if (!message.guild || message.author.bot) return;
  const now = Date.now();
  const key = `${message.guild.id}:${message.author.id}`;
  const times = (recentMessages.get(key) || []).filter(t => now - t < 7000);
  times.push(now);
  recentMessages.set(key, times);

  if (truthy(process.env.ANTI_SPAM) && times.length >= 6 &&
      !message.member.permissions.has(PermissionFlagsBits.ManageMessages)) {
    await message.delete().catch(() => {});
    await message.channel.send({ content: `⚠️ ${message.author}, evita enviar mensajes repetidos o demasiado rápido.` })
      .then(m => setTimeout(() => m.delete().catch(() => {}), 5000)).catch(() => {});
    await sendLog(message.guild, `⚠️ Posible spam de ${message.author.tag} en ${message.channel}.`, 0xF1C40F);
    recentMessages.set(key, []);
    return;
  }

  if (truthy(process.env.ANTI_LINK) &&
      /(https?:\/\/|discord\.gg\/|www\.)/i.test(message.content) &&
      !message.member.permissions.has(PermissionFlagsBits.ManageMessages)) {
    await message.delete().catch(() => {});
    await message.author.send('Tu mensaje fue eliminado porque los enlaces no están permitidos en este servidor.').catch(() => {});
    await sendLog(message.guild, `🔗 Enlace bloqueado de ${message.author.tag} en ${message.channel}.`, 0xE67E22);
    return;
  }

  await handlePrefixCommand(message, client);
});

client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      const { commandName } = interaction;

      if (commandName === 'sorteo') {
        if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
          return interaction.reply({ content: 'No tienes permiso para crear sorteos.', ephemeral: true });
        }
        const channel = interaction.options.getChannel('canal');
        const prize = interaction.options.getString('premio');
        const duration = interaction.options.getInteger('duracion');
        const winnerCount = interaction.options.getInteger('ganadores') || 1;
        if (!channel?.isTextBased() || typeof channel.send !== 'function') {
          return interaction.reply({ content: 'Selecciona un canal de texto válido.', ephemeral: true });
        }
        const endsAt = Date.now() + duration * 60 * 1000;
        const embed = new EmbedBuilder()
          .setColor(0xF1C40F)
          .setTitle('🎉 ¡SORTEO BDX STUDIO!')
          .setDescription(`🎁 **Premio:** ${prize}\n👥 **Ganadores:** ${winnerCount}\n⏰ **Finaliza:** <t:${Math.floor(endsAt / 1000)}:R>\n\nPulsa el botón **Participar** para entrar. ¡Mucha suerte!`)
          .setFooter({ text: `Organizado por ${interaction.user.tag}` })
          .setTimestamp();
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('giveaway_join').setLabel('Participar').setEmoji('🎉').setStyle(ButtonStyle.Success)
        );
        const sent = await channel.send({ embeds: [embed], components: [row] });
        const giveaway = { messageId: sent.id, channelId: channel.id, prize, winnerCount, endsAt, entries: [] };
        activeGiveaways.set(sent.id, giveaway);
        saveGiveaways();
        scheduleGiveaway(giveaway);
        return interaction.reply({ content: `✅ Sorteo publicado en ${channel}. Termina <t:${Math.floor(endsAt / 1000)}:R>.`, ephemeral: true });
      }
      if (commandName === '8ball') {
        const answers = [
          '🎱 Sí, definitivamente.', '✨ Todo apunta a que sí.', '😎 ¡Claro que sí!',
          '🤔 Puede ser...', '⏳ Mejor pregunta más tarde.', '🙃 No cuentes con ello.',
          '❌ Todo apunta a que no.', '🌟 Las posibilidades son buenas.'
        ];
        const answer = answers[Math.floor(Math.random() * answers.length)];
        return interaction.reply({ content: `🎱 **Pregunta:** ${interaction.options.getString('pregunta')}\n**Respuesta:** ${answer}` });
      }

      if (commandName === 'coinflip') {
        const result = Math.random() < 0.5 ? ' cara' : ' cruz';
        return interaction.reply({ content: `🪙 La moneda cayó en **${result.trim()}**.` });
      }

      if (commandName === 'dados') {
        const sides = interaction.options.getInteger('caras') || 6;
        const result = Math.floor(Math.random() * sides) + 1;
        return interaction.reply({ content: `🎲 Dado de **${sides}** caras: **${result}**.` });
      }

      if (commandName === 'chiste') {
        const jokes = [
          '¿Qué hace una abeja en el gimnasio? ¡Zum-ba!',
          '¿Por qué el libro de matemáticas estaba triste? Porque tenía muchos problemas.',
          '¿Qué le dice un bit al otro? Nos vemos en el bus.',
          '¿Cuál es el colmo de un programador? Que su hijo le salga con un carácter raro.',
          '¿Qué hace una computadora cuando tiene frío? Cierra Windows.'
        ];
        return interaction.reply({ content: `😂 ${jokes[Math.floor(Math.random() * jokes.length)]}` });
      }

      if (commandName === 'rps') {
        const choices = ['piedra', 'papel', 'tijera'];
        const player = interaction.options.getString('eleccion');
        const bot = choices[Math.floor(Math.random() * choices.length)];
        const icons = { piedra: '🪨', papel: '📄', tijera: '✂️' };
        const outcome = player === bot ? '🤝 ¡Empate!' :
          ((player === 'piedra' && bot === 'tijera') ||
           (player === 'papel' && bot === 'piedra') ||
           (player === 'tijera' && bot === 'papel')) ? '🎉 ¡Ganaste!' : '🤖 ¡Gané yo!';
        return interaction.reply({ content: `Tú: ${icons[player]} **${player}**\nYo: ${icons[bot]} **${bot}**\n\n${outcome}` });
      }

      if (commandName === 'saldo') {
        const target = interaction.options.getUser('usuario') || interaction.user;
        const wallet = getWallet(interaction.guildId, target.id);
        saveEconomy();
        return interaction.reply({
          content: `💰 **Saldo de ${target.username}:** ${wallet.balance.toLocaleString('es-ES')} monedas virtuales.`,
          allowedMentions: { users: [] }
        });
      }

      if (commandName === 'trabajar') {
        const wallet = getWallet(interaction.guildId, interaction.user.id);
        const cooldown = 4 * 60 * 60 * 1000;
        const remaining = cooldown - (Date.now() - wallet.lastWorkAt);
        if (remaining > 0) {
          const hours = Math.floor(remaining / 3600000);
          const minutes = Math.ceil((remaining % 3600000) / 60000);
          return interaction.reply({ content: `⏳ Ya trabajaste recientemente. Vuelve en **${hours} h ${minutes} min**.`, ephemeral: true });
        }
        const earned = Math.floor(Math.random() * 41) + 20;
        wallet.balance += earned;
        wallet.lastWorkAt = Date.now();
        saveEconomy();
        return interaction.reply({ content: `🛠️ ¡Trabajo completado! Ganaste **${earned} monedas virtuales**.\n💰 Nuevo saldo: **${wallet.balance.toLocaleString('es-ES')}** monedas.` });
      }

      if (commandName === 'diario') {
        const wallet = getWallet(interaction.guildId, interaction.user.id);
        const cooldown = 24 * 60 * 60 * 1000;
        const remaining = cooldown - (Date.now() - wallet.lastDailyAt);
        if (remaining > 0) {
          const hours = Math.floor(remaining / 3600000);
          const minutes = Math.ceil((remaining % 3600000) / 60000);
          return interaction.reply({ content: `🎁 Ya reclamaste tu recompensa diaria. Vuelve en **${hours} h ${minutes} min**.`, ephemeral: true });
        }
        const reward = 100;
        wallet.balance += reward;
        wallet.lastDailyAt = Date.now();
        saveEconomy();
        return interaction.reply({ content: `🎁 ¡Recompensa diaria reclamada! Recibiste **${reward} monedas virtuales**.\n💰 Nuevo saldo: **${wallet.balance.toLocaleString('es-ES')}** monedas.` });
      }

      if (commandName === 'top') {
        const prefix = interaction.guildId + ':';
        const ranking = Object.entries(economy)
          .filter(([key, wallet]) => key.startsWith(prefix) && wallet && Number.isFinite(wallet.balance))
          .sort((a, b) => b[1].balance - a[1].balance)
          .slice(0, 10);
        if (!ranking.length) {
          return interaction.reply({ content: '🏆 Todavía no hay monedas registradas. Usa **/trabajar** o **/diario** para empezar.' });
        }
        const lines = ranking.map(([key, wallet], position) =>
          `**${position + 1}.** <@${key.slice(prefix.length)}> — **${wallet.balance.toLocaleString('es-ES')}** monedas`
        );
        return interaction.reply({ content: `🏆 **TOP 10 | BDX STUDIO**\n\n${lines.join('\n')}`, allowedMentions: { parse: [] } });
      }

      if (commandName === 'ping') {
        return interaction.reply({ content: `🏓 Pong: ${client.ws.ping} ms`, ephemeral: true });
      }

      if (commandName === 'anuncio') {
        const channel = interaction.options.getChannel('canal');
        const message = interaction.options.getString('mensaje');
        if (!channel.isTextBased() || !channel.send) {
          return interaction.reply({ content: 'Selecciona un canal de texto válido.', ephemeral: true });
        }
        const embed = new EmbedBuilder().setColor(0x5865F2).setTitle('📢 Anuncio | BDX Studio')
          .setDescription(message).setFooter({ text: `Publicado por ${interaction.user.tag}` }).setTimestamp();
        await channel.send({ embeds: [embed] });
        return interaction.reply({ content: '✅ Anuncio publicado.', ephemeral: true });
      }

      if (commandName === 'ticket-panel') {
        const embed = new EmbedBuilder().setColor(0x5865F2).setTitle('🎫 Centro de soporte | BDX Studio')
          .setDescription('¿Necesitas ayuda? Pulsa el botón para abrir un ticket privado con el equipo.');
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('ticket_open').setLabel('Abrir ticket').setEmoji('🎫').setStyle(ButtonStyle.Primary)
        );
        await interaction.channel.send({ embeds: [embed], components: [row] });
        return interaction.reply({ content: '✅ Panel de tickets publicado.', ephemeral: true });
      }

      if (commandName === 'sugerencia') {
        const text = interaction.options.getString('texto');
        const id = process.env.SUGGESTIONS_CHANNEL_ID;
        const channel = id ? await interaction.guild.channels.fetch(id).catch(() => null) : interaction.channel;
        if (!channel?.isTextBased()) return interaction.reply({ content: 'Configura SUGGESTIONS_CHANNEL_ID o usa un canal de texto.', ephemeral: true });
        const embed = new EmbedBuilder().setColor(0x2ECC71).setTitle('💡 Nueva sugerencia')
          .setDescription(text).addFields({ name: 'Autor', value: interaction.user.tag }).setTimestamp();
        const sent = await channel.send({ embeds: [embed] });
        await sent.react('👍').catch(() => {});
        await sent.react('👎').catch(() => {});
        return interaction.reply({ content: '✅ Tu sugerencia fue enviada.', ephemeral: true });
      }

      if (commandName === 'postulacion') {
        const modal = new ModalBuilder().setCustomId('application_modal').setTitle('Postulación | BDX Studio');
        const age = new TextInputBuilder().setCustomId('age').setLabel('¿Qué edad tienes?').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(3);
        const role = new TextInputBuilder().setCustomId('role').setLabel('¿A qué puesto te postulas?').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80);
        const experience = new TextInputBuilder().setCustomId('experience').setLabel('Cuéntanos tu experiencia y disponibilidad').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1000);
        modal.addComponents(
          new ActionRowBuilder().addComponents(age),
          new ActionRowBuilder().addComponents(role),
          new ActionRowBuilder().addComponents(experience)
        );
        return interaction.showModal(modal);
      }

      if (commandName === 'limpiar') {
        const amount = interaction.options.getInteger('cantidad');
        const deleted = await interaction.channel.bulkDelete(amount, true);
        return interaction.reply({ content: `🧹 Se eliminaron ${deleted.size} mensajes (Discord no permite borrar mensajes de más de 14 días).`, ephemeral: true });
      }

      if (commandName === 'expulsar' || commandName === 'banear') {
        const user = interaction.options.getUser('usuario');
        const reason = interaction.options.getString('motivo') || 'Sin motivo especificado';
        const member = await interaction.guild.members.fetch(user.id).catch(() => null);
        if (!member) return interaction.reply({ content: 'No se encontró a ese miembro en el servidor.', ephemeral: true });
        if (!member.moderatable) return interaction.reply({ content: 'No puedo moderar a ese miembro. Revisa la jerarquía de roles y mis permisos.', ephemeral: true });
        if (commandName === 'expulsar') await member.kick(reason);
        else {
          if (!member.bannable) return interaction.reply({ content: 'No puedo banear a ese miembro. Revisa la jerarquía de roles y mis permisos.', ephemeral: true });
          await member.ban({ reason });
        }
        await sendLog(interaction.guild, `🛡️ ${user.tag} fue ${commandName === 'expulsar' ? 'expulsado' : 'baneado'} por ${interaction.user.tag}. Motivo: ${reason}`, 0xE74C3C);
        return interaction.reply({ content: `✅ ${user.tag} fue ${commandName === 'expulsar' ? 'expulsado' : 'baneado'}.`, ephemeral: true });
      }
    }

    if (interaction.isButton()) {
      if (interaction.customId === 'giveaway_join') {
        const giveaway = activeGiveaways.get(interaction.message.id);
        if (!giveaway || giveaway.endsAt <= Date.now()) {
          return interaction.reply({ content: 'Este sorteo ya terminó.', ephemeral: true });
        }
        if (giveaway.entries.includes(interaction.user.id)) {
          return interaction.reply({ content: 'Ya estás participando en este sorteo. ¡Mucha suerte!', ephemeral: true });
        }
        giveaway.entries.push(interaction.user.id);
        saveGiveaways();
        return interaction.reply({ content: '🎉 ¡Ya estás participando en el sorteo!', ephemeral: true });
      }
      if (interaction.customId === 'ticket_open') {
        const existing = interaction.guild.channels.cache.find(c => c.name === `ticket-${interaction.user.id}`);
        if (existing) return interaction.reply({ content: `Ya tienes un ticket abierto: ${existing}`, ephemeral: true });

        const permissionOverwrites = [
          { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
          { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
          { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels] }
        ];
        if (process.env.TICKET_SUPPORT_ROLE_ID) permissionOverwrites.push({
          id: process.env.TICKET_SUPPORT_ROLE_ID,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory]
        });

        const options = { name: `ticket-${interaction.user.id}`, type: ChannelType.GuildText, permissionOverwrites };
        if (process.env.TICKET_CATEGORY_ID) options.parent = process.env.TICKET_CATEGORY_ID;
        const channel = await interaction.guild.channels.create(options);
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('ticket_close').setLabel('Cerrar ticket').setStyle(ButtonStyle.Danger).setEmoji('🔒')
        );
        await channel.send({ content: `${interaction.user} gracias por contactar con el soporte de BDX Studio. Explica aquí tu consulta.`, components: [row] });
        return interaction.reply({ content: `✅ Ticket creado: ${channel}`, ephemeral: true });
      }

      if (interaction.customId === 'ticket_close') {
        if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels) &&
            !interaction.channel.name.startsWith('ticket-')) {
          return interaction.reply({ content: 'No tienes permiso para cerrar este ticket.', ephemeral: true });
        }
        await interaction.reply({ content: '🔒 Este ticket se cerrará en unos segundos.' });
        setTimeout(() => interaction.channel.delete('Ticket cerrado').catch(() => {}), 4000);
      }
    }

    if (interaction.isModalSubmit() && interaction.customId === 'application_modal') {
      const channelId = process.env.APPLICATIONS_CHANNEL_ID;
      const channel = channelId ? await interaction.guild.channels.fetch(channelId).catch(() => null) : null;
      if (!channel?.isTextBased()) return interaction.reply({ content: 'El canal de postulaciones no está configurado. Contacta con el equipo.', ephemeral: true });
      const embed = new EmbedBuilder().setColor(0x5865F2).setTitle('📋 Nueva postulación')
        .addFields(
          { name: 'Usuario', value: `${interaction.user.tag} (${interaction.user.id})` },
          { name: 'Edad', value: interaction.fields.getTextInputValue('age') },
          { name: 'Puesto', value: interaction.fields.getTextInputValue('role') },
          { name: 'Experiencia y disponibilidad', value: interaction.fields.getTextInputValue('experience') }
        ).setTimestamp();
      await channel.send({ embeds: [embed] });
      return interaction.reply({ content: '✅ Tu postulación fue enviada al equipo.', ephemeral: true });
    }
  } catch (error) {
    console.error('Error procesando interacción:', error);
    const payload = { content: 'Ocurrió un error al ejecutar esta acción. Revisa los permisos y la configuración.', ephemeral: true };
    if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
    else await interaction.reply(payload).catch(() => {});
  }
});

client.on(Events.Error, error => console.error('Error del cliente Discord:', error));
process.on('unhandledRejection', error => console.error('Promesa rechazada:', error));

async function startBot() {
  try {
    const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
    const commandRoute = process.env.GUILD_ID
      ? Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID)
      : Routes.applicationCommands(process.env.CLIENT_ID);
    console.log(process.env.GUILD_ID
      ? 'Registrando comandos slash en el servidor indicado por GUILD_ID...'
      : 'Registrando comandos slash globales...');
    await rest.put(commandRoute, { body: commands });
    console.log(`✅ ${commands.length} comandos slash registrados/actualizados (${process.env.GUILD_ID ? 'servidor' : 'globales'}).`);

    await client.login(process.env.DISCORD_TOKEN);
  } catch (error) {
    console.error('No se pudo iniciar el bot o registrar los comandos:', error);
    process.exit(1);
  }
}

startBot();
