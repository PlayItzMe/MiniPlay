'use strict';

/**
 * deploy-commands.js
 * Lance ce script UNE SEULE FOIS (ou après modification des commandes) :
 *   node deploy-commands.js   ou   npm run deploy
 */

require('dotenv').config();
const { REST, Routes, SlashCommandBuilder } = require('discord.js');

const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;

if (!DISCORD_TOKEN || !CLIENT_ID || !GUILD_ID) {
  console.error(
    '❌  Variables manquantes dans .env\n' +
    '    Requis : DISCORD_TOKEN, CLIENT_ID, GUILD_ID'
  );
  process.exit(1);
}

const commands = [
  new SlashCommandBuilder()
    .setName('rank')
    .setDescription('Affiche ton niveau et ta progression XP')
    .addUserOption((opt) =>
      opt
        .setName('membre')
        .setDescription("Voir le rang d'un autre membre (optionnel)")
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('Affiche le top 10 XP du serveur'),

].map((cmd) => cmd.toJSON());

const rest = new REST({ version: '10' }).setToken(DISCORD_TOKEN);

(async () => {
  try {
    console.log('🔄  Enregistrement des commandes slash sur le serveur...');
    await rest.put(
      Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID),
      { body: commands }
    );
    console.log('✅  Commandes enregistrées avec succès !');
    console.log('    /rank et /leaderboard sont maintenant disponibles.');
  } catch (err) {
    console.error("❌  Erreur lors de l'enregistrement :", err);
    process.exit(1);
  }
})();
