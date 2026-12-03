require('dotenv').config();
const { REST, Routes } = require('discord.js');
const { commands } = require('./commands');

if (!process.env.DISCORD_TOKEN || !process.env.CLIENT_ID) {
  console.error('Faltan DISCORD_TOKEN o CLIENT_ID en las variables de entorno.');
  process.exit(1);
}

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);

(async () => {
  try {
    const route = process.env.GUILD_ID
      ? Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID)
      : Routes.applicationCommands(process.env.CLIENT_ID);
    console.log(process.env.GUILD_ID
      ? 'Registrando comandos slash en el servidor indicado por GUILD_ID...'
      : 'Registrando comandos slash globales...');
    await rest.put(route, { body: commands });
    console.log(process.env.GUILD_ID
      ? 'Comandos del servidor registrados. Reinicia Discord o vuelve a abrir el menú de comandos.'
      : 'Comandos globales registrados. Puede tardar un poco en aparecer en Discord.');
  } catch (error) {
    console.error('No se pudieron registrar los comandos:', error);
    process.exitCode = 1;
  }
})();
