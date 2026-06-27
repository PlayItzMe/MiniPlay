'use strict';

require('dotenv').config();
const { Client, GatewayIntentBits, EmbedBuilder } = require('discord.js');
const { createUser, getUser, updateUser, getLeaderboard, getUserWithRank } = require('./database');
const {
  RANKS, XP_MIN, XP_MAX, XP_COOLDOWN_MS, LEVEL_MAX,
  XP_BOOST_CHANNEL_ID, XP_LOCKED_CHANNEL_ID,
} = require('./config');

// ── Guard ─────────────────────────────────────────────────────────────────────
if (!process.env.DISCORD_TOKEN) {
  console.error('❌  DISCORD_TOKEN manquant dans le fichier .env');
  process.exit(1);
}

// ══════════════════════════════════════════════════════════════════════════════
//  Formule XP
//  xpToNextLevel(n) = floor(30 × 1.0239^(n-1))   (exponentielle douce)
//
//  Croissance d'environ +2.4 % par niveau, soit ~10× plus cher
//  entre le niveau 1 et le niveau 100.
//
//  Quelques repères :
//    Nv.  1 →   2 :      30 XP
//    Nv. 10 →  11 :      37 XP
//    Nv. 25 →  26 :      52 XP
//    Nv. 50 →  51 :      95 XP
//    Nv. 75 →  76 :     172 XP
//    Nv. 99 → 100 :     303 XP
//    Total pour atteindre nv. 100 : ≈ 12 011 XP  (~60 j à 200 XP/j)
// ══════════════════════════════════════════════════════════════════════════════

const XP_BASE  = 30;
const XP_RATE  = 1.0239;

const xpToNextLevel = (level) => Math.floor(XP_BASE * Math.pow(XP_RATE, level - 1));

/** Calcule le niveau atteint pour un total d'XP donné (plafonné à LEVEL_MAX) */
function getLevelFromXp(totalXp) {
  let level = 1;
  let remaining = totalXp;
  while (level < LEVEL_MAX && remaining >= xpToNextLevel(level)) {
    remaining -= xpToNextLevel(level);
    level++;
  }
  return level;
}

/** XP courant dans le niveau + seuil pour passer au suivant */
function getXpProgress(totalXp, level) {
  let consumed = 0;
  for (let i = 1; i < level; i++) consumed += xpToNextLevel(i);
  return {
    current: totalXp - consumed,
    needed:  level < LEVEL_MAX ? xpToNextLevel(level) : 0,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
//  Rangs — lookup basé sur minLevel (RANKS trié croissant)
// ══════════════════════════════════════════════════════════════════════════════

/** Renvoie le palier actuel pour un niveau donné */
function getRankInfo(level) {
  let current = RANKS[0];
  for (const rank of RANKS) {
    if (level >= rank.minLevel) current = rank;
    else break; // triés → on peut arrêter dès qu'on dépasse
  }
  return current;
}

/** Renvoie le prochain palier (null si MAX PLAYER) */
function getNextRankInfo(level) {
  return RANKS.find((r) => r.minLevel > level) ?? null;
}

/**
 * 🔒 SÉCURITÉ — Assigne le rôle du rang courant, retire les anciens.
 *
 * Whitelist stricte : le bot ne touche QUE les roleId déclarés dans config.js.
 * Le rôle Admin du bot ne peut jamais être transmis à un membre.
 * Idempotent : ne re-ping pas l'API si le bon rôle est déjà en place.
 */
async function applyRankRole(member, newLevel) {
  const allowedIds = new Set(RANKS.map((r) => r.roleId).filter(Boolean));
  if (allowedIds.size === 0) return;

  const newRoleId = getRankInfo(newLevel)?.roleId;

  // Supprimer les rôles de rang incorrects
  const toRemove = member.roles.cache.filter((r) => allowedIds.has(r.id) && r.id !== newRoleId);
  if (toRemove.size > 0) await member.roles.remove([...toRemove.keys()]);

  // Ajouter le bon rôle seulement s'il n'est pas déjà là
  if (newRoleId && !member.roles.cache.has(newRoleId)) {
    await member.roles.add(newRoleId);
  }
}

// ══════════════════════════════════════════════════════════════════════════════
//  Utilitaires UI
// ══════════════════════════════════════════════════════════════════════════════

function progressBar(current, needed, size = 20) {
  if (needed === 0) return '█'.repeat(size);
  const filled = Math.min(Math.round((current / needed) * size), size);
  return `${'█'.repeat(filled)}${'░'.repeat(size - filled)}`;
}

// ══════════════════════════════════════════════════════════════════════════════
//  Client Discord
// ══════════════════════════════════════════════════════════════════════════════
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent, // ⚠️ Privileged Intent — activer dans le portail Discord
    GatewayIntentBits.GuildMembers,   // ⚠️ Privileged Intent — activer dans le portail Discord
  ],
});

// Cooldowns en mémoire → userId → timestamp dernier gain
const xpCooldowns = new Map();

// ══════════════════════════════════════════════════════════════════════════════
//  Système XP
// ══════════════════════════════════════════════════════════════════════════════
client.on('messageCreate', async (message) => {
  if (message.author.bot || !message.guild || !message.member) return;

  // ── Salon bloqué → 0 XP ──────────────────────────────────────────────────
  if (message.channel.id === XP_LOCKED_CHANNEL_ID) return;

  // ── Multiplicateur (×2 en salon boost) ───────────────────────────────────
  const xpMultiplier = message.channel.id === XP_BOOST_CHANNEL_ID ? 2 : 1;

  // ── Cooldown anti-farm ────────────────────────────────────────────────────
  const userId = message.author.id;
  const now    = Date.now();
  if (now - (xpCooldowns.get(userId) ?? 0) < XP_COOLDOWN_MS) return;
  xpCooldowns.set(userId, now);

  try {
    await createUser(userId, message.author.username);
    const user = await getUser(userId);
    if (!user) return;

    // ── Calcul XP ─────────────────────────────────────────────────────────
    const xpBase   = Math.floor(Math.random() * (XP_MAX - XP_MIN + 1)) + XP_MIN;
    const xpGain   = xpBase * xpMultiplier;
    const newXp    = user.xp + xpGain;
    const oldLevel = user.level;
    const newLevel = getLevelFromXp(newXp);

    await updateUser(userId, newXp, newLevel, message.author.username);

    // ── Pas de level-up → fin ─────────────────────────────────────────────
    if (newLevel <= oldLevel) return;

    // ── Mise à jour des rôles (erreur non bloquante) ──────────────────────
    try { await applyRankRole(message.member, newLevel); }
    catch (err) { console.warn('[Rôles] Erreur :', err.message); }

    const oldRankInfo = getRankInfo(oldLevel);
    const newRankInfo = getRankInfo(newLevel);
    const nextRank    = getNextRankInfo(newLevel);
    const isRankUp    = oldRankInfo.roleId !== newRankInfo.roleId;

    const nextRankLine = nextRank
      ? `${nextRank.emoji} **${nextRank.num} — ${nextRank.name}** au niveau **${nextRank.minLevel}**`
      : '👑 Rang maximum déjà atteint !';

    // ── 🏆 RANK UP (nouveau palier) → embed spectaculaire ─────────────────
    if (isRankUp) {
      const embed = new EmbedBuilder()
        .setColor(0xFF4500)
        .setTitle('🏆  NOUVEAU PALIER !')
        .setDescription(
          `${message.author} passe au rang **${newRankInfo.num} — ${newRankInfo.name}** ${newRankInfo.emoji} !`
        )
        .addFields(
          { name: '📊 Niveau atteint',  value: `**${newLevel}** / ${LEVEL_MAX}`,        inline: true },
          { name: '⭐ XP total',        value: `${newXp.toLocaleString()} XP`,           inline: true },
          { name: '🎯 Prochain palier', value: nextRankLine,                             inline: false },
        )
        .setThumbnail(message.author.displayAvatarURL())
        .setTimestamp()
        .setFooter({ text: xpMultiplier > 1 ? '⚡ Message envoyé dans le salon XP ×2' : '\u200b' });

      return message.channel.send({ embeds: [embed] });
    }

    // ── ⬆️ LEVEL UP (même palier) → embed sobre ───────────────────────────
    const embed = new EmbedBuilder()
      .setColor(0xFFD700)
      .setTitle('⬆️  Level Up !')
      .setDescription(`GG ${message.author} ! Tu atteins le **niveau ${newLevel}** !`)
      .addFields(
        { name: '🏅 Rang',             value: `${newRankInfo.emoji} **${newRankInfo.name}**`, inline: true  },
        { name: '⭐ XP total',         value: `${newXp.toLocaleString()} XP`,                 inline: true  },
        { name: '🎯 Prochain palier',  value: nextRankLine,                                   inline: false },
      )
      .setThumbnail(message.author.displayAvatarURL())
      .setTimestamp()
      .setFooter({ text: xpMultiplier > 1 ? '⚡ Message envoyé dans le salon XP ×2' : '\u200b' });

    await message.channel.send({ embeds: [embed] });

  } catch (err) {
    console.error('[XP] Erreur :', err);
  }
});

// ══════════════════════════════════════════════════════════════════════════════
//  Interactions — routeur
// ══════════════════════════════════════════════════════════════════════════════
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (!interaction.guild) {
    return interaction.reply({
      content: '❌ Cette commande est disponible uniquement sur un serveur.',
      ephemeral: true,
    });
  }

  try {
    if      (interaction.commandName === 'rank')        await handleRank(interaction);
    else if (interaction.commandName === 'leaderboard') await handleLeaderboard(interaction);
  } catch (err) {
    console.error(`[CMD/${interaction.commandName}]`, err);
    const msg = { content: '❌ Une erreur interne est survenue.', ephemeral: true };
    if (interaction.deferred || interaction.replied) await interaction.editReply(msg);
    else await interaction.reply(msg);
  }
});

// ══════════════════════════════════════════════════════════════════════════════
//  /rank — Profil XP complet d'un membre
// ══════════════════════════════════════════════════════════════════════════════
async function handleRank(interaction) {
  await interaction.deferReply();

  const targetUser = interaction.options.getUser('membre') ?? interaction.user;
  if (targetUser.bot) {
    return interaction.editReply('❌ Les bots ne participent pas au système de niveaux.');
  }

  await createUser(targetUser.id, targetUser.username);
  const data = await getUserWithRank(targetUser.id);
  if (!data) return interaction.editReply('❌ Aucune donnée trouvée.');

  const rankInfo            = getRankInfo(data.level);
  const nextRank            = getNextRankInfo(data.level);
  const { current, needed } = getXpProgress(data.xp, data.level);
  const bar                 = progressBar(current, needed);
  const isMaxLevel          = data.level >= LEVEL_MAX;

  // Barre de progression vers le prochain NIVEAU
  const progressText = isMaxLevel
    ? `${'█'.repeat(20)}\n👑 Niveau maximum atteint !`
    : `${bar}\n${current.toLocaleString()} / ${needed.toLocaleString()} XP`;

  // Info sur le prochain PALIER
  const nextRankText = nextRank
    ? `${nextRank.num} — ${nextRank.name} ${nextRank.emoji}  ·  niveau **${nextRank.minLevel}**  ·  encore **${nextRank.minLevel - data.level}** niveaux`
    : `${rankInfo.num} — ${rankInfo.name} ${rankInfo.emoji}  ·  Rang ultime, félicitations ! 👑`;

  const embed = new EmbedBuilder()
    .setColor(0x5865F2)
    .setAuthor({ name: `Profil de ${targetUser.username}`, iconURL: targetUser.displayAvatarURL() })
    .setThumbnail(targetUser.displayAvatarURL())
    .addFields(
      { name: '🏅 Rang',
        value: `${rankInfo.emoji} **${rankInfo.num} — ${rankInfo.name}**`,           inline: true  },
      { name: '📊 Niveau',
        value: `**${data.level}** / ${LEVEL_MAX}`,                                    inline: true  },
      { name: '🏆 Classement',
        value: `**#${data.rank}**`,                                                   inline: true  },
      { name: '⭐ XP total',
        value: `**${data.xp.toLocaleString()}** XP`,                                 inline: true  },
      { name: `📈 Progression → niveau ${Math.min(data.level + 1, LEVEL_MAX)}`,
        value: progressText                                                                          },
      { name: '🎯 Prochain palier',
        value: nextRankText                                                                          },
    )
    .setTimestamp();

  await interaction.editReply({ embeds: [embed] });
}

// ══════════════════════════════════════════════════════════════════════════════
//  /leaderboard — Top 10 XP du serveur
// ══════════════════════════════════════════════════════════════════════════════
async function handleLeaderboard(interaction) {
  await interaction.deferReply();

  const rows = await getLeaderboard(10);
  if (!rows?.length) {
    return interaction.editReply('❌ Aucun joueur dans le classement pour le moment.');
  }

  const medals = ['🥇', '🥈', '🥉'];
  const lines  = rows.map((row, i) => {
    const medal    = medals[i] ?? `\`${i + 1}.\``;
    const rankInfo = getRankInfo(row.level);
    return (
      `${medal} <@${row.userId}> — ` +
      `${rankInfo.emoji} **${rankInfo.num} ${rankInfo.name}** · ` +
      `Nv. **${row.level}** · ` +
      `${row.xp.toLocaleString()} XP`
    );
  });

  const embed = new EmbedBuilder()
    .setColor(0xFFD700)
    .setTitle('🏆  Classement du serveur')
    .setDescription(lines.join('\n'))
    .setFooter({ text: `Top ${rows.length} membres · ${LEVEL_MAX} niveaux · 16 paliers` })
    .setTimestamp();

  await interaction.editReply({ embeds: [embed] });
}

// ══════════════════════════════════════════════════════════════════════════════
//  Démarrage
// ══════════════════════════════════════════════════════════════════════════════
client.once('ready', () => {
  console.log(`✅  Bot en ligne : ${client.user.tag}`);
  console.log(`🎮  Système RPG · ${LEVEL_MAX} niveaux · ${RANKS.length} paliers`);
  console.log(`⚡  XP ×2   : salon ${XP_BOOST_CHANNEL_ID}`);
  console.log(`🚫  XP ×0   : salon ${XP_LOCKED_CHANNEL_ID}`);
  console.log(`🔒  Rôles   : ${RANKS.filter((r) => r.roleId).length} / ${RANKS.length} configurés`);
});

client.login(process.env.DISCORD_TOKEN);
