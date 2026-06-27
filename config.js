'use strict';

/**
 * ⚙️  config.js — Configuration RPG
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │  16 paliers répartis sur 100 niveaux.                                   │
 * │  Formule XP : Math.floor(30 × 1.0239^(n-1))  (exponentielle douce)    │
 * │  Total pour atteindre le niveau 100 : ≈ 12 011 XP                     │
 * │                                                                          │
 * │  Repères de progression :                                               │
 * │    Nv.  1 →   2 :      30 XP                                           │
 * │    Nv. 10 →  11 :      37 XP                                           │
 * │    Nv. 25 →  26 :      52 XP                                           │
 * │    Nv. 50 →  51 :      95 XP                                           │
 * │    Nv. 75 →  76 :     172 XP                                           │
 * │    Nv. 99 → 100 :     303 XP                                           │
 * │                                                                          │
 * │  Temps estimé (200 XP/jour) : ≈ 60 jours (2 mois) pour le nv. 100    │
 * └──────────────────────────────────────────────────────────────────────────┘
 */
module.exports = {

  /** XP attribué aléatoirement par message */
  XP_MIN: 15,
  XP_MAX: 25,

  /** Délai entre deux gains d'XP pour le même membre (anti-spam) */
  XP_COOLDOWN_MS: 60_000, // 60 secondes

  /** Niveau maximum atteignable */
  LEVEL_MAX: 100,

  /**
   * Salons spéciaux
   *
   * XP_BOOST  → XP × 2 dans ce salon
   * XP_LOCKED → 0 XP dans ce salon
   *
   * ⚠️  Ne mettez JAMAIS l'ID d'un salon admin ou de commandes sensibles
   *     dans XP_BOOST (cela pourrait inciter les membres à s'y concentrer).
   */
  XP_BOOST_CHANNEL_ID:  '1464643296633552927',
  XP_LOCKED_CHANNEL_ID: '1464553605137957000',

  /**
   * Les 16 paliers de rang.
   * minLevel : niveau à partir duquel ce rang est attribué.
   *
   * ⚠️  ORDRE OBLIGATOIRE : minLevel croissant.
   * ⚠️  Ne remplacez JAMAIS un roleId par l'ID d'un rôle Admin
   *     ou à permissions élevées.
   *
   * Timing estimé (200 XP/j = membre actif, 1 000 XP/j = boost ×5) :
   *   INIT        nv.  1  | dès le départ
   *   INIT+       nv. 10  |  ~1 j  / boost:  <1 j
   *   NOVICE      nv. 15  |  ~2 j  / boost:  <1 j
   *   NOVICE+     nv. 22  |  ~4 j  / boost:  ~1 j
   *   GUEST       nv. 28  |  ~6 j  / boost:  ~1 j
   *   GUEST+      nv. 35  |  ~8 j  / boost:  ~2 j
   *   GUEST++     nv. 42  | ~10 j  / boost:  ~2 j
   *   ELITE       nv. 48  | ~13 j  / boost:  ~3 j
   *   ELITE+      nv. 55  | ~16 j  / boost:  ~3 j
   *   CHAMPION    nv. 60  | ~19 j  / boost:  ~4 j
   *   CHAMPION+   nv. 65  | ~22 j  / boost:  ~4 j
   *   MASTER      nv. 70  | ~26 j  / boost:  ~5 j
   *   MASTER+     nv. 75  | ~30 j  / boost:  ~6 j
   *   LEGEND      nv. 80  | ~34 j  / boost:  ~7 j
   *   LEGEND+     nv. 90  | ~45 j  / boost:  ~9 j
   *   MAX PLAYER  nv. 100 | ~60 j  / boost: ~12 j
   */
  RANKS: [
    { minLevel: 1,   num: 'I',    name: 'INIT',       emoji: '🟢', roleId: '1518658335367233667' },
    { minLevel: 10,  num: 'II',   name: 'INIT+',      emoji: '🟢', roleId: '1519409806790758430' },
    { minLevel: 15,  num: 'III',  name: 'NOVICE',     emoji: '🟡', roleId: '1519408089499963573' },
    { minLevel: 22,  num: 'IV',   name: 'NOVICE+',    emoji: '🟡', roleId: '1519410306928082966' },
    { minLevel: 28,  num: 'V',    name: 'GUEST',      emoji: '🟠', roleId: '1519410303333568632' },
    { minLevel: 35,  num: 'VI',   name: 'GUEST+',     emoji: '🟠', roleId: '1519410305367675102' },
    { minLevel: 42,  num: 'VII',  name: 'GUEST++',    emoji: '🔴', roleId: '1519410300590493768' },
    { minLevel: 48,  num: 'VIII', name: 'ELITE',      emoji: '🔴', roleId: '1519410877290385458' },
    { minLevel: 55,  num: 'IX',   name: 'ELITE+',     emoji: '🔴', roleId: '1519410877915205634' },
    { minLevel: 60,  num: 'X',    name: 'CHAMPION',   emoji: '🟣', roleId: '1519410879693590642' },
    { minLevel: 65,  num: 'XI',   name: 'CHAMPION+',  emoji: '🟣', roleId: '1519410878632693820' },
    { minLevel: 70,  num: 'XII',  name: 'MASTER',     emoji: '🔵', roleId: '1519410881283362968' },
    { minLevel: 75,  num: 'XIII', name: 'MASTER+',    emoji: '🔵', roleId: '1519410880482250894' },
    { minLevel: 80,  num: 'XIV',  name: 'LEGEND',     emoji: '⚫', roleId: '1519410272971001926' },
    { minLevel: 90,  num: 'XV',   name: 'LEGEND+',    emoji: '⚫', roleId: '1519411749902876753' },
    { minLevel: 100, num: 'MAX',  name: 'MAX PLAYER', emoji: '👑', roleId: '1519411887127662694' },
  ],
};
