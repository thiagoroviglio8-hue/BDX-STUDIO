const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

const commands = [
  new SlashCommandBuilder().setName('8ball').setDescription('Consulta la bola mágica y recibe una respuesta aleatoria.')
    .addStringOption(o => o.setName('pregunta').setDescription('Tu pregunta').setRequired(true).setMaxLength(200)),
  new SlashCommandBuilder().setName('coinflip').setDescription('Lanza una moneda al aire.'),
  new SlashCommandBuilder().setName('dados').setDescription('Lanza un dado de 2 a 100 caras.')
    .addIntegerOption(o => o.setName('caras').setDescription('Cantidad de caras (por defecto 6)').setMinValue(2).setMaxValue(100).setRequired(false)),
  new SlashCommandBuilder().setName('chiste').setDescription('Cuenta un chiste aleatorio.'),
  new SlashCommandBuilder().setName('rps').setDescription('Juega piedra, papel o tijera contra el bot.')
    .addStringOption(o => o.setName('eleccion').setDescription('Elige tu jugada').setRequired(true)
      .addChoices({ name: 'Piedra', value: 'piedra' }, { name: 'Papel', value: 'papel' }, { name: 'Tijera', value: 'tijera' })),
  new SlashCommandBuilder().setName('saldo').setDescription('Consulta tus monedas virtuales o las de otro miembro.')
    .addUserOption(o => o.setName('usuario').setDescription('Miembro que quieres consultar').setRequired(false)),
  new SlashCommandBuilder().setName('trabajar').setDescription('Completa un trabajo y gana monedas virtuales.'),
  new SlashCommandBuilder().setName('diario').setDescription('Reclama tus monedas virtuales diarias.'),
  new SlashCommandBuilder().setName('top').setDescription('Muestra el ranking de monedas virtuales del servidor.'),
  new SlashCommandBuilder().setName('ping').setDescription('Comprueba si el bot está funcionando.'),
  new SlashCommandBuilder().setName('anuncio').setDescription('Publica un anuncio en un canal.')
    .addChannelOption(o => o.setName('canal').setDescription('Canal donde publicar').setRequired(true))
    .addStringOption(o => o.setName('mensaje').setDescription('Contenido del anuncio').setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder().setName('ticket-panel').setDescription('Publica el panel para abrir tickets.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
  new SlashCommandBuilder().setName('sorteo').setDescription('Crea un sorteo con finalización automática.')
    .addChannelOption(o => o.setName('canal').setDescription('Canal donde publicar el sorteo').setRequired(true))
    .addStringOption(o => o.setName('premio').setDescription('Premio del sorteo').setRequired(true).setMaxLength(150))
    .addIntegerOption(o => o.setName('duracion').setDescription('Duración en minutos (1 a 43200)').setMinValue(1).setMaxValue(43200).setRequired(true))
    .addIntegerOption(o => o.setName('ganadores').setDescription('Cantidad de ganadores (1 a 10)').setMinValue(1).setMaxValue(10).setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName('sugerencia').setDescription('Envía una sugerencia para BDX Studio.')
    .addStringOption(o => o.setName('texto').setDescription('Tu sugerencia').setRequired(true)),
  new SlashCommandBuilder().setName('postulacion').setDescription('Abre el formulario de postulaciones.'),
  new SlashCommandBuilder().setName('limpiar').setDescription('Elimina mensajes recientes de un canal.')
    .addIntegerOption(o => o.setName('cantidad').setDescription('Cantidad (1 a 100)').setMinValue(1).setMaxValue(100).setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder().setName('expulsar').setDescription('Expulsa a un miembro.')
    .addUserOption(o => o.setName('usuario').setDescription('Miembro').setRequired(true))
    .addStringOption(o => o.setName('motivo').setDescription('Motivo').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers),
  new SlashCommandBuilder().setName('banear').setDescription('Banea a un miembro.')
    .addUserOption(o => o.setName('usuario').setDescription('Miembro').setRequired(true))
    .addStringOption(o => o.setName('motivo').setDescription('Motivo').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
].map(c => c.toJSON());

module.exports = { commands };
