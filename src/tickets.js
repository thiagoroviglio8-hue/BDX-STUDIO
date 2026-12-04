const fs = require('node:fs');
const path = require('node:path');
const {
  SlashCommandBuilder, PermissionFlagsBits, ChannelType, EmbedBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, AttachmentBuilder
} = require('discord.js');

const configPath = path.join(__dirname, '..', 'data', 'tickets.json');
let configs = {};
try { configs = JSON.parse(fs.readFileSync(configPath, 'utf8')) || {}; } catch {}
const CATEGORIES = [
  { key: 'soporte', label: 'Soporte', emoji: '🛠️' },
  { key: 'errores', label: 'Reportar errores', emoji: '🐛' },
  { key: 'eventos', label: 'Eventos', emoji: '🎉' },
  { key: 'tienda', label: 'Tienda', emoji: '🛒' },
  { key: 'alianzas', label: 'Alianzas', emoji: '🤝' },
  { key: 'promocion', label: 'Promoción', emoji: '📣' }
];
const DEFAULTS = {
  title: '🌑 Centro de atención | BLACK MOON',
  description: 'Selecciona una categoría en el menú para contactar con nuestro equipo. Tu ticket será privado.',
  welcome: '¡Hola! Gracias por contactar con **BLACK MOON**. Cuéntanos cómo podemos ayudarte.',
  footer: 'BLACK MOON • Sistema de soporte',
  openLabel: 'Crear ticket',
  categoryLabels: {}
};
function saveConfigs() {
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  const temp = configPath + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(configs, null, 2));
  fs.renameSync(temp, configPath);
}
function getConfig(guildId) {
  if (!configs[guildId]) configs[guildId] = { ...DEFAULTS, categoryLabels: {} };
  return { ...DEFAULTS, ...configs[guildId], categoryLabels: configs[guildId].categoryLabels || {} };
}
function isStaff(i) {
  const roleId = process.env.TICKET_SUPPORT_ROLE_ID;
  const roles = i.member?.roles;
  const hasSupportRole = roleId && (Array.isArray(roles) ? roles.includes(roleId) : roles?.cache?.has(roleId));
  return Boolean(i.memberPermissions?.has(PermissionFlagsBits.ManageChannels) || hasSupportRole);
}
function ticketInfo(channel) {
  const topic = channel.topic || '';
  if (!topic.startsWith('blackmoon-ticket;')) return null;
  const result = {};
  for (const part of topic.split(';').slice(1)) {
    const at = part.indexOf('=');
    if (at >= 0) result[part.slice(0, at)] = part.slice(at + 1);
  }
  return result;
}
function panelPayload(config) {
  const embed = new EmbedBuilder().setColor(0x28233D).setTitle(config.title)
    .setDescription(config.description).setFooter({ text: config.footer });
  const menu = new StringSelectMenuBuilder().setCustomId('bm_ticket_category')
    .setPlaceholder(config.openLabel)
    .addOptions(CATEGORIES.map(c => ({
      label: config.categoryLabels[c.key] || c.label,
      value: c.key,
      emoji: c.emoji,
      description: ('Abrir un ticket de ' + (config.categoryLabels[c.key] || c.label)).slice(0, 100)
    })));
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)] };
}
function ticketButtons(closed) {
  if (closed) return [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('bm_ticket_delete').setLabel('Eliminar ticket').setEmoji('🗑️').setStyle(ButtonStyle.Danger)
  )];
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('bm_ticket_claim').setLabel('Reclamar').setEmoji('🙋').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('bm_ticket_close').setLabel('Cerrar').setEmoji('🔒').setStyle(ButtonStyle.Danger)
  )];
}
async function cleanOldPanels(guild) {
  let removed = 0;
  for (const channel of guild.channels.cache.filter(c => c.type === ChannelType.GuildText).values()) {
    const messages = await channel.messages.fetch({ limit: 100 }).catch(() => null);
    if (!messages) continue;
    for (const message of messages.values()) {
      const legacy = message.components?.some(row => row.components?.some(c => c.customId === 'ticket_open'));
      const oldBrand = message.embeds?.some(e => (e.title || '').includes('Centro de soporte | BDX Studio'));
      if (legacy || oldBrand) {
        await message.delete().then(() => removed++).catch(() => {});
      }
    }
  }
  return removed;
}
async function sendLog(guild, description, file) {
  const id = process.env.TICKET_LOG_CHANNEL_ID || process.env.LOG_CHANNEL_ID;
  if (!id) return;
  const channel = await guild.channels.fetch(id).catch(() => null);
  if (!channel?.isTextBased()) return;
  const embed = new EmbedBuilder().setColor(0x28233D).setDescription(description).setTimestamp();
  await channel.send({ embeds: [embed], files: file ? [file] : [] }).catch(console.error);
}
async function transcript(channel) {
  const messages = [];
  let before;
  for (let page = 0; page < 50; page++) {
    const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) }).catch(() => null);
    if (!batch?.size) break;
    messages.push(...batch.values());
    before = batch.last().id;
    if (batch.size < 100) break;
  }
  messages.sort((a, b) => a.createdTimestamp - b.createdTimestamp);
  const lines = messages.map(m => {
    const files = [...m.attachments.values()].map(a => a.url).join(' ');
    return '[' + new Date(m.createdTimestamp).toISOString() + '] ' + (m.author?.tag || 'Usuario') +
      ': ' + (m.content || '').replace(/\r/g, '') + (files ? ' [Archivos: ' + files + ']' : '');
  });
  return new AttachmentBuilder(Buffer.from(lines.join('\n') || 'Sin mensajes.', 'utf8'), { name: 'transcripcion-' + channel.id + '.txt' });
}
async function publishPanel(i) {
  const channel = i.channel;
  if (!channel?.isTextBased() || typeof channel.send !== 'function') {
    await i.reply({ content: 'Publica el panel desde un canal de texto.', ephemeral: true }); return;
  }
  await i.deferReply({ ephemeral: true });
  const removed = await cleanOldPanels(i.guild);
  const previous = configs[i.guildId]?.panel;
  if (previous?.channelId && previous?.messageId) {
    const oldChannel = await i.guild.channels.fetch(previous.channelId).catch(() => null);
    if (oldChannel?.isTextBased()) {
      const oldMessage = await oldChannel.messages.fetch(previous.messageId).catch(() => null);
      if (oldMessage) await oldMessage.delete().catch(() => {});
    }
  }
  const sent = await channel.send(panelPayload(getConfig(i.guildId)));
  configs[i.guildId] = { ...getConfig(i.guildId), panel: { channelId: channel.id, messageId: sent.id } };
  saveConfigs();
  await i.editReply('✅ Panel nuevo publicado en ' + channel + '. Se retiraron ' + removed + ' paneles antiguos de BDX STUDIO localizados.');
}
async function dashboard(i) {
  const c = getConfig(i.guildId);
  const embed = new EmbedBuilder().setColor(0x28233D).setTitle('🌑 Configuración de tickets | BLACK MOON')
    .setDescription('Administra el panel desde Discord. Los cambios se guardan automáticamente.')
    .addFields(
      { name: 'Título', value: c.title.slice(0, 1024) },
      { name: 'Descripción', value: c.description.slice(0, 1024) },
      { name: 'Texto del selector', value: c.openLabel },
      { name: 'Categorías', value: CATEGORIES.map(x => '• ' + (c.categoryLabels[x.key] || x.label)).join('\n') }
    );
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('bm_ticket_edit_text').setLabel('Editar textos').setEmoji('✏️').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('bm_ticket_edit_categories').setLabel('Editar categorías').setEmoji('🧩').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('bm_ticket_publish').setLabel('Publicar / actualizar panel').setEmoji('📨').setStyle(ButtonStyle.Success)
  );
  await i.reply({ embeds: [embed], components: [row], ephemeral: true });
}
async function createTicket(i, key) {
  const category = CATEGORIES.find(c => c.key === key);
  if (!category) { await i.reply({ content: 'Categoría no válida.', ephemeral: true }); return; }
  const existing = i.guild.channels.cache.find(ch => {
    const info = ticketInfo(ch); return info?.owner === i.user.id && info?.status === 'open';
  });
  if (existing) { await i.reply({ content: 'Ya tienes un ticket abierto: ' + existing, ephemeral: true }); return; }
  await i.deferReply({ ephemeral: true });
  const details = i.fields.getTextInputValue('bm_ticket_details');
  const overwrites = [
    { id: i.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: i.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] },
    { id: i.client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.AttachFiles] }
  ];
  if (process.env.TICKET_SUPPORT_ROLE_ID) overwrites.push({
    id: process.env.TICKET_SUPPORT_ROLE_ID,
    allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles]
  });
  const safe = i.user.username.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 12) || 'usuario';
  const opts = {
    name: ('ticket-' + safe).slice(0, 90), type: ChannelType.GuildText,
    topic: 'blackmoon-ticket;owner=' + i.user.id + ';category=' + key + ';claimed=;status=open',
    permissionOverwrites: overwrites
  };
  if (process.env.TICKET_CATEGORY_ID) opts.parent = process.env.TICKET_CATEGORY_ID;
  const channel = await i.guild.channels.create(opts);
  const config = getConfig(i.guildId);
  const embed = new EmbedBuilder().setColor(0x28233D)
    .setTitle(category.emoji + ' ' + (config.categoryLabels[key] || category.label))
    .setDescription(config.welcome + '\n\n**Usuario:** ' + i.user + '\n**Motivo:** ' + details)
    .setFooter({ text: 'BLACK MOON • Nuestro equipo te atenderá pronto.' }).setTimestamp();
  await channel.send({
    content: i.user + (process.env.TICKET_SUPPORT_ROLE_ID ? ' <@&' + process.env.TICKET_SUPPORT_ROLE_ID + '>' : ''),
    embeds: [embed], components: ticketButtons(false),
    allowedMentions: { users: [i.user.id], roles: process.env.TICKET_SUPPORT_ROLE_ID ? [process.env.TICKET_SUPPORT_ROLE_ID] : [] }
  });
  await sendLog(i.guild, '🎫 Ticket creado: ' + channel + ' • Usuario: ' + i.user.tag + ' • Categoría: ' + category.label);
  await i.editReply('✅ Tu ticket fue creado: ' + channel);
}
async function handleTicketInteraction(i) {
  if (i.isChatInputCommand()) {
    if (i.commandName === 'ticket-config') {
      if (!isStaff(i)) { await i.reply({ content: 'Necesitas Gestionar canales o el rol de soporte.', ephemeral: true }); return true; }
      await dashboard(i); return true;
    }
    if (i.commandName === 'ticket-list') {
      if (!isStaff(i)) { await i.reply({ content: 'Solo soporte puede consultar los tickets.', ephemeral: true }); return true; }
      const list = i.guild.channels.cache.filter(ch => ch.type === ChannelType.GuildText && ticketInfo(ch));
      const open = [...list.values()].filter(ch => ticketInfo(ch).status === 'open');
      const lines = open.slice(0, 25).map(ch => {
        const info = ticketInfo(ch);
        return '• ' + ch + ' — <@' + info.owner + '>' + (info.claimed ? ' • Asignado a <@' + info.claimed + '>' : ' • Sin asignar');
      });
      const embed = new EmbedBuilder().setColor(0x28233D).setTitle('🌑 Lista de tickets')
        .setDescription(lines.length ? lines.join('\n') : 'No hay tickets abiertos.')
        .setFooter({ text: 'Abiertos: ' + open.length + ' • Cerrados: ' + (list.size - open.length) });
      await i.reply({ embeds: [embed], ephemeral: true }); return true;
    }
  }
  if (i.isButton()) {
    if (i.customId === 'bm_ticket_edit_text') {
      const c = getConfig(i.guildId);
      const modal = new ModalBuilder().setCustomId('bm_ticket_text_modal').setTitle('Editar textos del panel');
      modal.addComponents(
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('title').setLabel('Título del panel').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100).setValue(c.title)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('description').setLabel('Descripción del panel').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1000).setValue(c.description)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('welcome').setLabel('Mensaje al abrir ticket').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1000).setValue(c.welcome)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('footer').setLabel('Pie del panel').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100).setValue(c.footer)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('openLabel').setLabel('Texto del selector').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80).setValue(c.openLabel))
      );
      await i.showModal(modal); return true;
    }
    if (i.customId === 'bm_ticket_edit_categories') {
      const c = getConfig(i.guildId);
      const value = CATEGORIES.map(x => x.key + '=' + (c.categoryLabels[x.key] || x.label)).join('\n');
      const modal = new ModalBuilder().setCustomId('bm_ticket_categories_modal').setTitle('Editar categorías');
      modal.addComponents(new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('categories').setLabel('Una por línea: clave=nombre').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(500).setValue(value)
      ));
      await i.showModal(modal); return true;
    }
    if (i.customId === 'bm_ticket_publish') {
      if (!isStaff(i)) { await i.reply({ content: 'No tienes permiso para publicar.', ephemeral: true }); return true; }
      await publishPanel(i); return true;
    }
    const info = ticketInfo(i.channel);
    if (i.customId === 'bm_ticket_claim' && info) {
      if (!isStaff(i)) { await i.reply({ content: 'Solo soporte puede reclamar tickets.', ephemeral: true }); return true; }
      if (info.claimed) { await i.reply({ content: 'Este ticket ya fue reclamado por <@' + info.claimed + '>.', ephemeral: true }); return true; }
      await i.channel.setTopic('blackmoon-ticket;owner=' + info.owner + ';category=' + info.category + ';claimed=' + i.user.id + ';status=' + info.status);
      await i.reply({ content: '🙋 ' + i.user + ' se ha hecho cargo de este ticket.' });
      await sendLog(i.guild, '🙋 Ticket ' + i.channel + ' reclamado por ' + i.user.tag + '.'); return true;
    }
    if (i.customId === 'bm_ticket_close' && info) {
      if (i.user.id !== info.owner && !isStaff(i)) { await i.reply({ content: 'Solo el autor o soporte puede cerrar este ticket.', ephemeral: true }); return true; }
      await i.deferReply();
      const file = await transcript(i.channel);
      await sendLog(i.guild, '🔒 Ticket cerrado: #' + i.channel.name + ' • Autor <@' + info.owner + '> • Cerrado por ' + i.user.tag + '.', file);
      await i.channel.permissionOverwrites.edit(info.owner, { SendMessages: false }).catch(() => {});
      await i.channel.setTopic('blackmoon-ticket;owner=' + info.owner + ';category=' + info.category + ';claimed=' + (info.claimed || '') + ';status=closed');
      await i.channel.setName(('cerrado-' + i.channel.name).slice(0, 100)).catch(() => {});
      await i.editReply({ content: '🔒 Ticket cerrado. La transcripción se envió al canal de registros si está configurado.', components: ticketButtons(true) });
      return true;
    }
    if (i.customId === 'bm_ticket_delete' && info) {
      if (!isStaff(i)) { await i.reply({ content: 'Solo soporte puede eliminar tickets cerrados.', ephemeral: true }); return true; }
      await i.reply({ content: '🗑️ El ticket se eliminará en unos segundos.' });
      await sendLog(i.guild, '🗑️ Ticket #' + i.channel.name + ' eliminado por ' + i.user.tag + '.');
      setTimeout(() => i.channel.delete('Ticket eliminado por BLACK MOON').catch(() => {}), 3000);
      return true;
    }
  }
  if (i.isStringSelectMenu() && i.customId === 'bm_ticket_category') {
    const key = i.values[0];
    const category = CATEGORIES.find(c => c.key === key);
    if (!category) { await i.reply({ content: 'Categoría no válida.', ephemeral: true }); return true; }
    const modal = new ModalBuilder().setCustomId('bm_ticket_create:' + key).setTitle('Ticket: ' + category.label);
    modal.addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('bm_ticket_details').setLabel('Describe cómo podemos ayudarte').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1000)
    ));
    await i.showModal(modal); return true;
  }
  if (i.isModalSubmit()) {
    if (i.customId === 'bm_ticket_text_modal') {
      if (!isStaff(i)) { await i.reply({ content: 'No tienes permiso para editar.', ephemeral: true }); return true; }
      configs[i.guildId] = {
        ...getConfig(i.guildId),
        title: i.fields.getTextInputValue('title'),
        description: i.fields.getTextInputValue('description'),
        welcome: i.fields.getTextInputValue('welcome'),
        footer: i.fields.getTextInputValue('footer'),
        openLabel: i.fields.getTextInputValue('openLabel')
      };
      saveConfigs();
      await i.reply({ content: '✅ Textos guardados. Pulsa Publicar / actualizar panel para aplicar los cambios.', ephemeral: true }); return true;
    }
    if (i.customId === 'bm_ticket_categories_modal') {
      if (!isStaff(i)) { await i.reply({ content: 'No tienes permiso para editar.', ephemeral: true }); return true; }
      const labels = {};
      for (const line of i.fields.getTextInputValue('categories').split('\n')) {
        const at = line.indexOf('=');
        if (at < 1) continue;
        const key = line.slice(0, at).trim();
        const label = line.slice(at + 1).trim();
        if (CATEGORIES.some(c => c.key === key) && label) labels[key] = label.slice(0, 100);
      }
      configs[i.guildId] = { ...getConfig(i.guildId), categoryLabels: { ...getConfig(i.guildId).categoryLabels, ...labels } };
      saveConfigs();
      await i.reply({ content: '✅ Categorías guardadas. Publica de nuevo el panel para aplicar los cambios.', ephemeral: true }); return true;
    }
    if (i.customId.startsWith('bm_ticket_create:')) {
      await createTicket(i, i.customId.split(':')[1]); return true;
    }
  }
  return false;
}
const ticketCommands = [
  new SlashCommandBuilder().setName('ticket-config').setDescription('Configura y publica el sistema de tickets BLACK MOON.')
    .setDefaultMemberPermissions(null).toJSON(),
  new SlashCommandBuilder().setName('ticket-list').setDescription('Muestra los tickets abiertos y su asignación.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels).toJSON()
];
module.exports = { ticketCommands, handleTicketInteraction };
