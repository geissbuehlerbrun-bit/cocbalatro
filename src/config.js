/**
 * Alle Spielzahlen von Kobold-Raid. Quelle: docs/SPEC.md (einzige Wahrheit).
 * Kein anderer Code darf Spielzahlen fest einbauen.
 *
 * Hinweis Determinismus: Reichweiten, Tempi und Radien stehen hier in Feldern
 * bzw. Feldern/s wie in der SPEC (teils mit Komma). src/core rechnet sie beim
 * Laden in Ganzzahlen um (Tausendstel-Felder, HP/Schaden ×100, siehe
 * CONFIG.battle). Prozent-Faktoren stehen schon als ganze Prozent hier.
 * Zeitintervalle im Kampf stehen in Ticks (10 Ticks = 1 s).
 */

/**
 * Friert ein Objekt rekursiv ein.
 * @template T
 * @param {T} obj
 * @returns {Readonly<T>}
 */
function deepFreeze(obj) {
  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object') deepFreeze(value);
  }
  return Object.freeze(obj);
}

/**
 * Gebäude mit allen Pflichtfeldern; nicht angegebene Felder bekommen
 * neutrale Standardwerte.
 * @param {object} fields
 * @returns {object}
 */
function building(fields) {
  return {
    dps: 0,
    attackInterval: 0,
    range: 0,
    minRange: 0,
    hitsGround: false,
    hitsAir: false,
    splashRadius: 0,
    coneDeg: 0,
    hidden: false,
    revealRange: 0,
    projectileTicks: 0,
    countsForPercent: true,
    ...fields,
  };
}

/**
 * Truppe mit allen Pflichtfeldern; Standardwerte für Selteneres.
 * @param {object} fields
 * @returns {object}
 */
function troop(fields) {
  return { air: false, splashRadius: 0, trainable: true, ...fields };
}

/** SPEC 7: Kobold-Gebäude +20 % pro Stufe (auch in CONFIG.kobold). */
const KOBOLD_LEVEL_BONUS_PCT = 20;

export const CONFIG = deepFreeze({
  // Darstellung (keine SPEC-Zahlen, technische Werte)
  view: {
    designHeight: 360, // logische Höhe in Spielkoordinaten
    maxPixelRatio: 2,
    maxFrameMs: 250, // längere Pausen werden gekappt (keine Tick-Lawine)
    hiddenMaxStepMs: 5000, // versteckter Tab: Browser wecken Timer selten, so viel wird nachgeholt
    // Isometrische Ansicht (Prompt 12): Kachel 2:1 in Spieleinheiten bei Zoom 1
    iso: { tileWidth: 32, tileHeight: 16 },
    camera: {
      zoomMin: 0.6,
      zoomMax: 2.5,
      frictionPerFrame: 0.9, // Trägheit: Geschwindigkeit × Faktor pro 16 ms
      wheelZoomStep: 0.0015, // Mausrad: Zoom × e^(−deltaY × Schritt)
      centerMs: 300, // Doppeltipp: Fahrt zur Dorfmitte
    },
    spriteZoomStages: [1, 1.5, 2], // Sprite-Cache: feste Auflösungsstufen
    groundDecorTiles: 5, // Wald/Felsen-Ring um das Feld (nur Deko)
  },

  // SPEC 2 – Ablauf einer Ante (Sekunden)
  timers: {
    koboldCamp: 45,
    raidLagerTutorial: 60, // allererster Raid (Ante 1, Lager) im Tutorial «normal», für alle gleich
    buildA: 60,
    buildAFirstAnte: 90,
    koboldFortress: 60,
    buildB: 75,
    lock: 3,
    pvp: 90,
    result: 10,
  },

  // SPEC 1, 2, 3, 10 – Match, Leben, Blutmond, Trotz-Bonus
  match: {
    lives: { default: 3, min: 1, max: 5 },
    modes: ['1v1', '2v2'],
    playersPerSide: { '1v1': 1, '2v2': 2 },
    tutorialOptions: ['normal', 'kurz'],
    bloodMoonFromAnte: 5,
    lifeLoss: {
      normal: { loser: 1, draw: 0 },
      bloodMoon: { loser: 2, draw: 1 },
    },
    defianceBonus: { goldPerAnte: 150, energyPerAnte: 100 },
    // Annahme (nicht in SPEC): So lange wartet das Match nach Ablauf eines
    // Kampf-Timers auf ein fehlendes Ergebnis, dann zählt es als 0 Sterne,
    // 0 %, volle Zeit und keine Beute.
    resultGraceSeconds: 5,
  },

  // SPEC 3 – Ressourcen
  economy: {
    start: { gold: 300, energy: 200 },
    baseIncomePerRaid: { gold: 100, energy: 75 },
    koboldLoot: {
      camp: { gold: 400, energy: 250 },
      fortress: { gold: 700, energy: 400 },
    },
    // Index 0 = Ante 1; letzter Wert gilt ab Ante 5. In Prozent.
    lootFactorPctByAnte: [100, 150, 225, 340, 500],
    storage: {
      base: { gold: 1000, energy: 800 },
    },
    pvpLoot: 0,
  },

  // SPEC 4 – Truppen (attackInterval in Ticks, range/speed in Feldern)
  troops: {
    krieger: troop({ id: 'krieger', name: 'Krieger', slots: 1, hp: 120, dps: 14,
      attackInterval: 10, range: 0.6, speed: 2.0, target: 'any', cost: 25, kaserneLevel: 1 }),
    bogenschuetze: troop({ id: 'bogenschuetze', name: 'Bogenschütze', slots: 1, hp: 55, dps: 12,
      attackInterval: 10, range: 3.5, speed: 2.0, target: 'any', cost: 25, kaserneLevel: 1 }),
    pluenderer: troop({ id: 'pluenderer', name: 'Plünderer', slots: 1, hp: 60, dps: 10,
      attackInterval: 10, range: 0.6, speed: 3.0, target: 'resource', cost: 20, kaserneLevel: 2,
      multiplierVsResource: 2 }),
    sprengmeister: troop({ id: 'sprengmeister', name: 'Sprengmeister', slots: 2, hp: 60, dps: 0,
      attackInterval: 0, range: 0.6, speed: 3.0, target: 'wall', cost: 40, kaserneLevel: 2,
      splashRadius: 1.5, oneShot: true, wallDamage: 400, buildingDamage: 60 }),
    schildtraeger: troop({ id: 'schildtraeger', name: 'Schildträger', slots: 5, hp: 800, dps: 22,
      attackInterval: 15, range: 0.6, speed: 1.2, target: 'defense', cost: 100, kaserneLevel: 3 }),
    katapult: troop({ id: 'katapult', name: 'Katapult', slots: 3, hp: 120, dps: 30,
      attackInterval: 25, range: 8, speed: 0.8, target: 'any', cost: 90, kaserneLevel: 3,
      splashRadius: 1, shootsOverWalls: true, projectileTicks: 10 }), // Flugzeit 1 s
    magier: troop({ id: 'magier', name: 'Magier', slots: 4, hp: 110, dps: 42,
      attackInterval: 15, range: 3, speed: 1.6, target: 'any', cost: 100, kaserneLevel: 4,
      splashRadius: 1 }),
    bombenballon: troop({ id: 'bombenballon', name: 'Bombenballon', slots: 4, hp: 380, dps: 50,
      attackInterval: 20, range: 0.6, speed: 1.0, target: 'defense', cost: 108, kaserneLevel: 4,
      air: true, splashRadius: 1 }),
    heiler: troop({ id: 'heiler', name: 'Heiler', slots: 5, hp: 300, dps: 0,
      attackInterval: 5, range: 4, speed: 1.5, target: 'follow', cost: 110, kaserneLevel: 5,
      air: true, healPerSecond: 30, healRadius: 2, healsAir: false, healsHealers: false,
      followDistance: 2 }), // bleibt 2 Felder hinter der Bodentruppe
    greif: troop({ id: 'greif', name: 'Greif', slots: 6, hp: 500, dps: 45,
      attackInterval: 10, range: 1.0, speed: 2.0, target: 'any', cost: 150, kaserneLevel: 5,
      air: true }),
    steingolem: troop({ id: 'steingolem', name: 'Steingolem', slots: 12, hp: 2400, dps: 25,
      attackInterval: 20, range: 0.6, speed: 0.8, target: 'defense', cost: 220, kaserneLevel: 6,
      splitInto: { troop: 'miniGolem', count: 2, offset: 0.5 } }), // ±0.5 Feld versetzt
    // Entsteht nur beim Tod eines Steingolems. Reichweite nennt die SPEC
    // nicht; übernommen vom Steingolem (Nahkampf 0.6).
    miniGolem: troop({ id: 'miniGolem', name: 'Mini-Golem', slots: 0, hp: 400, dps: 10,
      attackInterval: 10, range: 0.6, speed: 1.2, target: 'defense', cost: 0, kaserneLevel: 0,
      trainable: false }),
  },

  // SPEC 4 – Forschung im Labor (Kosten in Energie)
  research: {
    costByLevel: { 2: 100, 3: 200, 4: 350, 5: 550 },
    bonusPctPerLevel: 15, // auf HP und Schaden
    maxLevel: 5, // zusätzlich begrenzt durch Labor-Stufe
  },

  // SPEC 5 – Gebäude (cost = Baukosten in Gold; attackInterval in Ticks)
  buildings: {
    // Verteidigungen. projectileTicks = Geschossflug (0 = sofort), Prompt 7.
    kanone: building({ id: 'kanone', projectileTicks: 3, name: 'Kanone', category: 'defense', size: 3, hp: 570,
      dps: 54, attackInterval: 8, range: 7, hitsGround: true, cost: 120, maxLevel: 5 }),
    bogenturm: building({ id: 'bogenturm', projectileTicks: 3, name: 'Bogenturm', category: 'defense', size: 3, hp: 510,
      dps: 30, attackInterval: 5, range: 9, hitsGround: true, hitsAir: true, cost: 130, maxLevel: 5 }),
    moerser: building({ id: 'moerser', projectileTicks: 15, name: 'Mörser', category: 'defense', size: 3, hp: 610,
      dps: 22, attackInterval: 30, range: 11, minRange: 4, hitsGround: true, splashRadius: 1.5,
      cost: 180, maxLevel: 5 }),
    luftabwehr: building({ id: 'luftabwehr', projectileTicks: 4, name: 'Luftabwehr', category: 'defense', size: 3, hp: 680,
      dps: 80, attackInterval: 10, range: 10, hitsAir: true, cost: 135, maxLevel: 5 }),
    flammenwerfer: building({ id: 'flammenwerfer', projectileTicks: 0, name: 'Flammenwerfer', category: 'defense', size: 2,
      hp: 610, dps: 47, attackInterval: 2, range: 4, hitsGround: true, coneDeg: 60, cost: 160, maxLevel: 5 }),
    blitzturm: building({ id: 'blitzturm', projectileTicks: 0, name: 'Blitzturm', category: 'defense', size: 2, hp: 540,
      dps: 61, attackInterval: 6, range: 6, hitsGround: true, hitsAir: true, hidden: true,
      revealRange: 6, cost: 220, maxLevel: 5 }),
    ballista: building({ id: 'ballista', projectileTicks: 4, name: 'Ballista', category: 'defense', size: 3, hp: 680,
      dps: 81, attackInterval: 30, range: 12, hitsGround: true, cost: 220, maxLevel: 5 }),

    // Mauer und Fallen (zählen nicht für %). maxLevel der Fallen: SPEC nennt
    // kein eigenes Maximum, vorläufig 5 wie Verteidigungen.
    mauer: building({ id: 'mauer', name: 'Mauer', category: 'wall', size: 1, hp: 300,
      hpByLevel: [300, 360, 430, 520, 620], cost: 5, maxLevel: 5, countsForPercent: false }),
    bombe: building({ id: 'bombe', name: 'Bombe', category: 'trap', size: 1, hp: 0, hitsGround: true,
      triggerRadius: 1, delayTicks: 5, damage: 60, splashRadius: 1.5, cost: 30, maxLevel: 5,
      countsForPercent: false }),
    federfalle: building({ id: 'federfalle', name: 'Federfalle', category: 'trap', size: 1, hp: 0,
      hitsGround: true, triggerRadius: 0, effectRadius: 1, maxSlotsRemoved: 5, cost: 60, maxLevel: 5,
      countsForPercent: false }),
    luftmine: building({ id: 'luftmine', name: 'Luftmine', category: 'trap', size: 1, hp: 0,
      hitsAir: true, triggerRadius: 1.5, damage: 250, cost: 50, maxLevel: 5, countsForPercent: false }),

    // Hauptgebäude (Upgrade-Kosten in CONFIG.upgrades.special)
    rathaus: building({ id: 'rathaus', name: 'Rathaus', category: 'main', size: 4, hp: 1500, townHall: true,
      hpPerLevel: 400, cost: 0, maxLevel: 5 }),
    kaserne: building({ id: 'kaserne', name: 'Kaserne', category: 'main', size: 3, hp: 500,
      cost: 0, maxLevel: 6 }),
    armeelager: building({ id: 'armeelager', name: 'Armeelager', category: 'main', size: 4, hp: 600,
      capacity: 20, capacityPerLevel: 8, cost: 0, maxLevel: 6 }),
    labor: building({ id: 'labor', name: 'Labor', category: 'main', size: 3, hp: 500,
      cost: 250, maxLevel: 5 }),

    // Wirtschaft. maxLevel: SPEC nennt kein eigenes Maximum, vorläufig 5.
    goldmine: building({ id: 'goldmine', name: 'Goldmine', category: 'economy', size: 2, hp: 350,
      producesGold: 55, producesGoldPerLevel: 28, cost: 250, maxLevel: 5 }),
    energiegenerator: building({ id: 'energiegenerator', name: 'Energiegenerator', category: 'economy',
      size: 2, hp: 350, producesEnergy: 60, producesEnergyPerLevel: 30, cost: 250, maxLevel: 5 }),
    goldlager: building({ id: 'goldlager', name: 'Goldlager', category: 'economy', size: 3, hp: 500, lootResource: 'gold',
      storesGold: 1000, storesGoldPerLevel: 500, cost: 150, maxLevel: 5 }),
    energiespeicher: building({ id: 'energiespeicher', name: 'Energiespeicher', category: 'economy',
      size: 3, hp: 500, lootResource: 'energy', storesEnergy: 800, storesEnergyPerLevel: 400, cost: 150, maxLevel: 5 }),

    // SPEC 7 – nur in Kobold-Dörfern (Spieler-Limit 0). +20 % HP pro Stufe
    // (Stufe = Ante, max. 5). Das Kobold-Rathaus bekommt seine Basis-HP je
    // nach Art aus CONFIG.kobold.camp/fortress.townHallHp. Hütten-Grösse
    // nennt die SPEC nicht; Prompt 10: 2×2.
    kobold_rathaus: building({ id: 'kobold_rathaus', name: 'Kobold-Rathaus', category: 'main', size: 4,
      hp: 1000, townHall: true, kobold: true, hpBonusPctPerLevel: KOBOLD_LEVEL_BONUS_PCT, cost: 0, maxLevel: 5 }),
    kobold_goldlager: building({ id: 'kobold_goldlager', name: 'Kobold-Goldlager', category: 'economy',
      size: 3, hp: 400, lootResource: 'gold', kobold: true, hpBonusPctPerLevel: KOBOLD_LEVEL_BONUS_PCT,
      cost: 0, maxLevel: 5 }),
    kobold_energiespeicher: building({ id: 'kobold_energiespeicher', name: 'Kobold-Energiespeicher',
      category: 'economy', size: 3, hp: 400, lootResource: 'energy', kobold: true,
      hpBonusPctPerLevel: KOBOLD_LEVEL_BONUS_PCT, cost: 0, maxLevel: 5 }),
    kobold_huette: building({ id: 'kobold_huette', name: 'Hütte', category: 'other', size: 2, hp: 230,
      kobold: true, hpBonusPctPerLevel: KOBOLD_LEVEL_BONUS_PCT, cost: 0, maxLevel: 5 }),
  },

  // SPEC 5 – Upgrade-Regeln
  upgrades: {
    maxLevelAboveTownHall: 1, // max. Stufe = min(Rathaus + 1, eigenes Max.)
    costFactorPct: 75, // Kosten = Baukosten × 0.75 × (Zielstufe − 1), gerundet
    bonusPctPerLevel: 20, // +20 % HP und Schaden bzw. Produktion
    payWith: ['gold', 'energy', 'mixed'],
    excludedFromGeneralRule: ['rathaus', 'kaserne', 'armeelager', 'labor'],
    special: {
      // Kosten für Zielstufe 2, 3, … der Reihe nach
      rathaus: { costsGold: [400, 720, 1120, 1600], payWith: ['gold'] },
      kaserne: { costs: [150, 300, 500, 800, 1100], hpBonusPctPerLevel: 20 },
      armeelager: { costs: [150, 300, 500, 800, 1100], hpBonusPctPerLevel: 20 },
      labor: { costs: [300, 500, 800, 1100], hpBonusPctPerLevel: 20 },
    },
  },

  // SPEC 5 – Limits pro Rathaus-Stufe [RH1, RH2, RH3, RH4, RH5]
  limits: {
    kanone: [2, 2, 3, 3, 4],
    bogenturm: [1, 2, 2, 3, 3],
    moerser: [0, 1, 1, 2, 2],
    luftabwehr: [0, 1, 1, 2, 2],
    flammenwerfer: [0, 0, 1, 1, 2],
    blitzturm: [0, 0, 0, 1, 2],
    ballista: [0, 0, 0, 1, 1],
    bombe: [2, 3, 4, 5, 6],
    federfalle: [0, 1, 2, 2, 3],
    luftmine: [0, 1, 1, 2, 3],
    mauer: [15, 30, 45, 60, 75],
    goldmine: [1, 1, 2, 2, 3],
    energiegenerator: [1, 1, 2, 2, 3],
    goldlager: [1, 1, 2, 2, 3],
    energiespeicher: [1, 1, 2, 2, 3],
    labor: [0, 1, 1, 1, 1],
    kaserne: [1, 1, 1, 1, 1],
    armeelager: [1, 1, 1, 1, 1],
    rathaus: [1, 1, 1, 1, 1],
    // nur in Kobold-Dörfern
    kobold_rathaus: [0, 0, 0, 0, 0],
    kobold_goldlager: [0, 0, 0, 0, 0],
    kobold_energiespeicher: [0, 0, 0, 0, 0],
    kobold_huette: [0, 0, 0, 0, 0],
  },

  // SPEC 5 – Kaserne schaltet Truppen frei
  kaserneUnlocks: {
    1: ['krieger', 'bogenschuetze'],
    2: ['pluenderer', 'sprengmeister'],
    3: ['schildtraeger', 'katapult'],
    4: ['magier', 'bombenballon'],
    5: ['heiler', 'greif'],
    6: ['steingolem'],
  },

  // SPEC 3, 5 – Startdorf, Startarmee, Startressourcen
  start: {
    // Positionen = linke obere Ecke im 26×26-Raster. Rathaus (4×4) genau in
    // der Mitte (11..14), Kaserne links, Armeelager rechts, 8 Mauern als
    // Reihe vor (unterhalb) dem Rathaus mit 1 Feld Abstand.
    village: [
      { id: 'rathaus', level: 1, positions: [[11, 11]] },
      { id: 'kaserne', level: 1, positions: [[6, 11]] },
      { id: 'armeelager', level: 1, positions: [[16, 11]] },
      { id: 'mauer', level: 1,
        positions: [[9, 16], [10, 16], [11, 16], [12, 16], [13, 16], [14, 16], [15, 16], [16, 16]] },
    ],
    army: { krieger: 10, bogenschuetze: 6 },
    resources: { gold: 300, energy: 200 },
  },

  // SPEC 8 – Tutorial (Bauphase A in Ante 1)
  tutorial: {
    freeBuilding: 'kanone',
    freeUpgradeToLevel: 2,
    freeTroops: { krieger: 3 },
  },

  // SPEC 7 – Kobold-Dörfer
  kobold: {
    layoutsPerType: 4,
    maxBuildingLevel: 5, // Gebäudestufe = Ante-Nr., höchstens 5
    levelBonusPct: KOBOLD_LEVEL_BONUS_PCT,
    // Balance (Prompt 14): Spieler-Verteidigungen wurden um 35 % stärker;
    // Kobold-Verteidigungen behalten ihre alte Stärke (HP und Schaden × 74 %).
    defensePowerPct: 74,
    // Ränder ohne Gebäude im 26×26-Raster (für die rote Zone)
    minBorder: 3,
    loot: { townHallPct: 20, storagesPct: 80 },
    camp: {
      townHallHp: 1150,
      buildings: {
        kobold_rathaus: 1, kanone: 1, bogenturm: 1, mauer: 10, kobold_goldlager: 2,
        kobold_energiespeicher: 1, kobold_huette: 3,
      },
      targetPercent: [60, 80],
      extraDefensePerAnteFrom: 2, // je Ante +1, abwechselnd:
      extraDefenseCycle: ['bogenturm', 'kanone'],
    },
    fortress: {
      townHallHp: 1500,
      buildings: {
        kobold_rathaus: 1, kanone: 2, bogenturm: 1, moerser: 1, luftabwehr: 1, bombe: 2, mauer: 20,
        kobold_goldlager: 3, kobold_energiespeicher: 2, kobold_huette: 4,
      },
      wallRing: true, // geschlossener Ring um Rathaus und Lager
      targetPercent: [25, 40],
      // Zusätzlich ab dieser Ante (kumulativ, gilt auch in späteren Antes)
      additionsFromAnte: {
        2: { flammenwerfer: 1, federfalle: 1 },
        3: { blitzturm: 1, luftmine: 1, moerser: 1 },
        4: { ballista: 1 },
        5: { blitzturm: 1 },
      },
    },
  },

  // SPEC 9 – Kampfregeln
  battle: {
    villageSize: 26,
    border: 2,
    fieldSize: 30,
    ticksPerSecond: 10,
    positionScale: 1000, // Positionen in Tausendstel-Feldern
    hpScale: 100, // HP und Schaden intern ×100
    deployClearance: 2,
    deployHoldPerSecond: 5,
    spawnDelayTicks: 5,
    pathDirections: 8,
    detourFactor: 3, // Weg länger als 3 × Luftlinie → Mauer angreifen
    pathNodeLimit: 2000, // max. untersuchte Felder pro A*-Aufruf
    stars: { percentStar: 50, fullPercent: 100 },
  },

  // SPEC 6, 11 – Anzeige und Bedienung
  visuals: {
    wallCrackPct: 50,
    wallCrumblePct: 25,
    pingSeconds: 3,
  },

  // Kampf-Szene (Prompt 15): Anzeige-Zeiten und Bedienung, keine SPEC-Zahlen
  battleUi: {
    countdownSeconds: 3, // «3, 2, 1» vor dem Kampf, zählt nicht zur Kampfzeit
    goMs: 700, // «Los!» bleibt so lange stehen
    overviewMs: 900, // Kamera fährt danach vom ganzen Dorf etwas näher
    overviewZoomPct: 135, // Zoom nach dem Countdown in % des Ganzes-Dorf-Zooms
    urgentSeconds: 10, // letzte Sekunden: Timer rot und pulsierend
    holdMs: 220, // ab so langem Halten setzt der Finger laufend ab
    minTouchPt: 44, // kleinste Tippfläche in CSS-Pixeln (pt)
    redFlashMs: 350,
    vibrateMs: 40,
    replaySpeeds: [1, 2, 4],
    starIntervalMs: 420, // Ergebnis: Sterne fliegen nacheinander ein
    countUpMs: 900, // Ergebnis: Prozent und Beute zählen hoch
    heartBreakMs: 900,
    lootCountPerSecond: 6, // Live-Beute zählt mit diesem Anteil pro Sekunde nach
  },

  // Effekte, die sich gut anfühlen sollen (nur Anzeige, keine SPEC-Zahlen)
  juice: {
    coinsPerSize: 3, // Münzen je Feld Kantenlänge eines zerstörten Gebäudes
    maxCoins: 12, // höchstens so viele Münzen pro Gebäude
    coinFlyMs: 650, // Flugzeit einer Münze zur Beute-Anzeige
    coinStaggerMs: 45, // Abstand zwischen zwei Münzen
    shockwaveMs: 420, // Druckwelle beim Zerstören
    popMs: 260, // Prozent- und Beute-Anzeige hüpfen so lange
    starBurstMs: 600, // Strahlen hinter einem neuen Stern
    starVibrateMs: 30,
    buttonSquashMs: 180, // Knopf federt nach dem Loslassen zurück
    placeBounceMs: 380, // neues oder verbessertes Gebäude hüpft
  },

  // Bauphase-Szene (Prompt 16): Anzeige und Bedienung, keine SPEC-Zahlen
  buildUi: {
    warnSeconds: 15, // darunter: Timer rot, Ticken jede Sekunde
    toastMs: 2200,
    vibrateMs: 40,
    trainHoldMs: 300, // ab so langem Halten wird schnell ausgebildet
    trainPerSecond: 5,
    layoutSlots: 3,
    ghostAlpha: 0.6, // Gebäude am Finger
    previewAlpha: 0.5, // Upgrade-Vorschau
    sandbox: { gold: 5000, energy: 5000, townHall: 3, botReadyAfterMs: 3000 },
  },

  // Tutorial-Overlay (Prompt 18): nur Darstellung
  tutorialUi: {
    dim: 0.62, // Abdunkelung ausserhalb des Spotlights
    holePad: 4, // Rand ums Ziel
    minShowMs: 350, // so lange mindestens sichtbar, bevor Tippen weiterschaltet
    fadeMs: 200,
    arrowPixel: 3,
    knirpsPixel: 3,
    bubbleWidth: 300,
  },

  // Einzelspieler gegen die KI (Prompt 17): KI-Verhalten und Ablauf,
  // keine SPEC-Zahlen (die Phasen-Timer stehen oben unter timers)
  singlePlayer: {
    playerId: 1,
    aiId: 2,
    // attack = Schwierigkeit der Angriffs-KI in Prozent (0.3 → 30)
    // strategy: 'zufall' = jede Bauphase neu ausgelost (schlecht),
    //           'fest' = einmal ausgelost, 'konter' = beste gegen das letzte Spieler-Dorf
    difficulties: {
      leicht: { label: 'Leicht', attack: 30, strategy: 'zufall' },
      mittel: { label: 'Mittel', attack: 60, strategy: 'fest' },
      schwer: { label: 'Schwer', attack: 90, strategy: 'konter' },
    },
    defaultDifficulty: 'mittel',
    aiReadySeconds: { min: 10, max: 30 }, // KI drückt «Bereit» nach so vielen Sekunden
    cardMs: 2200, // Zwischenkarten
    jobBudgetMs: 6, // Rechenzeit pro Logik-Tick für KI-Kämpfe im Hintergrund
    jobStepsPerCheck: 20, // Kampf-Ticks zwischen zwei Zeitmessungen
    devTaps: 5, // so oft aufs Logo tippen schaltet den Entwicklermodus um
    devTapWindowMs: 2500,
  },

  // Bedienung (technische Werte, keine SPEC-Zahlen)
  input: {
    longPressMs: 500,
    doubleTapMs: 300,
    tapMoveTolerance: 8, // Spieleinheiten, die ein Tipp wackeln darf
  },

  // SPEC 12 – Netzwerk und Determinismus
  net: {
    lockstepDelayTicks: 5,
    maxWaitTicks: 10,
    reconnectSeconds: 60,
    roomCodeLength: 4,
    rng: 'mulberry32',
    // Multiplayer-Unterbau (Prompt 19)
    gameVersion: '0.27.0', // Spielversion, steht in rooms/{code}/meta/version (Prompt 22: andere Version = kein Beitritt; 0.25: A*-Begrenzung; 0.26: Balancing 2026-12-18, SPEC 17; 0.27: HD-Grafik, Effekte, Bugfixes)
    codeLetters: 'ABCDEFGHJKLMNPQRSTUVWXYZ', // ohne I und O (Verwechslung mit 1 und 0)
    roomTtlHours: 6, // danach ist ein Raum ungültig (auch in database.rules.json)
    createTries: 20, // so viele Codes werden höchstens ausprobiert
    nameMax: 12,
    seatsPerSide: { '1v1': 1, '2v2': 2 },
    sideColors: ['blau', 'rot'],
    fakeMax: 3, // ?fake=N, höchstens so viele Bots
    fakeJoinMs: 700, // Bots treten so lange nach dem Spieler bei
    // Netz-Match (Prompt 20)
    battleLeadSeconds: 8, // Kampfphasen: Uhr steht so lange (Zwischenkarte + Countdown), wie im Einzelspieler
    flushMs: 100, // Host schreibt geänderte Zustände höchstens so oft
    botDifficulty: 'mittel', // Fake-Gegner ?fake=1: Angriff wie diese KI-Stufe
    // 2vs2 im Netz (Prompt 21)
    heartbeatTicks: 2, // Lockstep: «Herzschlag» {kind: 'clock', tick} so oft
    hashEveryTicks: 20, // Zustands-Prüfsumme für den Desync-Bericht so oft
    resultWaitSeconds: 6, // Host wartet so lange auf das Ergebnis des Partners
    lockSeconds: 10, // Sperre eines Gebäudes beim Verschieben verfällt danach
    cursorPerSecond: 5, // Partner-Cursor: höchstens so viele Updates
    cursorShowSeconds: 3, // Partner-Cursor verschwindet, wenn so lange nichts kommt
    pingSeconds: 3, // Ping im Kampf so lange sichtbar
    pingKinds: ['Hier angreifen', 'Vorsicht'],
    chatBubbleSeconds: 4,
    quickChat: ['Ich baue Verteidigung', 'Ich bilde Truppen aus', 'Spar Energie!', 'Mauern upgraden?', 'Bereit!', 'Warte kurz'],
    lagOptionsMs: [0, 150, 400], // Entwicklermenü: künstliche Verzögerung aller Netz-Nachrichten
    // Robustheit (Prompt 22)
    presenceBeatSeconds: 1, // jedes Gerät schreibt players/{uid}/lastSeen so oft
    goneAfterSeconds: 3, // fehlt der Herzschlag länger, gilt der Spieler als getrennt
    hostBeatSeconds: 1, // Host schreibt meta/hostHeartbeat so oft
    hostTimeoutSeconds: 5, // fehlt er länger, übernimmt der verbundene Spieler mit der kleinsten uid
    dropCheckMs: 500, // Host prüft im Kampf so oft, ob jemand getrennt ist
    spectatorCatchUpTicks: 30, // Zuschauer holt höchstens so viele Ticks pro Tick auf
    cleanupMinutes: 10, // Raum wird so lange nach Match-Ende vom Host gelöscht
    logMax: 300, // Fehler-Log: so viele Einträge werden lokal behalten
    devDropSeconds: 10, // Entwicklermenü «Funkloch»: Verbindung so lange weg
  },

  // Menüs (Prompt 24): Darstellung, Replays, Übergänge – technische Werte
  menus: {
    wipeMs: 300, // Pixel-Wischen zwischen Szenen (halb zu, halb auf)
    wipeBlock: 12, // Kantenlänge der Wisch-Blöcke (Spieleinheiten)
    pressMs: 140, // Knopf-Druck-Animation (Einfedern beim Loslassen)
    titleDayMs: 90000, // ein Tag-Nacht-Zyklus im Titelbild
    titleArmy: { krieger: 8, bogenschuetze: 6, pluenderer: 3, greif: 1 }, // marschiert im Titelbild
    titleSpeed: 0.5, // Titelbild-Kampf in halber Geschwindigkeit
    logoShineMs: 3500, // Glanz-Durchlauf über das Logo
    swipeMinPx: 40, // Mindest-Wischweg für «Seite weiter»
    confetti: 140, // Konfetti-Teilchen bei Sieg
    replayMatches: 20, // so viele Matches mit Replays bleiben im Gerät
    replaySpeeds: [1, 2, 4],
    shareMaxChars: 12000, // längster Teilen-Code in der Adresse
    // Grafikqualität: Anteil der Partikel, Leucht-Effekte, Bildrate (0 = frei)
    quality: {
      // artRes: Pixel pro Kunst-Pixel der Sprites (HD-Grafik; 1 = klassische Pixel-Art)
      hoch: { particles: 1, glow: true, fps: 0, artRes: 3 },
      mittel: { particles: 0.6, glow: true, fps: 0, artRes: 2 },
      sparsam: { particles: 0.5, glow: false, fps: 30, pixelRatio: 1, artRes: 1 }, // Prompt 25: halbe Partikel, DPR 1
    },
  },

  // Leistung (Prompt 25): Logik-Begrenzungen und Zeichen-Drosselung
  performance: {
    spatialBlockCells: 5, // Rasterblock der Zielsuche in Feldern
    maxPathSearchesPerTick: 20, // neue A*-Suchen pro Tick, Rest im nächsten Tick (nach Truppen-ID)
    idleFps: 30, // Bauphase ohne Bewegung: so viele Bilder pro Sekunde
    idleAfterMs: 1500, // so lange ohne Eingabe/Bewegung gilt als «ruhig»
  },

  // Sound (Prompt 23, SPEC 14): alles per Web Audio synthetisiert, keine Dateien
  audio: {
    maxVoices: 16, // gleichzeitige Effekte (Kampf), mehr werden verworfen
    maxUiVoices: 6, // gleichzeitige UI-Töne
    mergeMs: 50, // gleicher Sound innerhalb dieser Zeit = einmal
    panWidth: 0.6, // Stereo-Breite (0 = mono, 1 = ganz links/rechts am Bildrand)
    pitchVariation: 0.06, // zufällige Tonhöhe ± so viel (6 %)
    fadeSeconds: 1, // Überblenden zwischen Musikstücken
    lookaheadSeconds: 0.15, // Sequencer plant so weit voraus
    schedulerMs: 25, // und schaut so oft nach
    volumes: { music: 0.5, sfx: 0.8, ui: 0.7 }, // Standard-Lautstärken der Kanäle
    volumeSteps: [0, 0.25, 0.5, 0.75, 1], // Einstellungen: Tippen schaltet weiter
    masterGain: 0.8,
    bpm: { dorf: 90, raid: 140 },
    raidSpeedupLastSeconds: 10, // letzte Sekunden eines Kampfs: Tempo +raidSpeedupPct
    raidSpeedupPct: 10,
    haptics: { error: [30], lifeLost: [80, 60, 140], bigExplosion: [45] }, // Vibration in ms (an, aus, an …)
    bigExplosionMinSize: 3, // Gebäude ab dieser Grösse: «grosse» Explosion + Vibration
  },

  // SPEC 13 – Balancing-Zielwerte (für Bot-Tests in tools/)
  balance: {
    campStartArmyPercent: [60, 80],
    pvpAveragePercent: [40, 60],
    pvpThreeStarMaxPct: 15,
    drawMaxPct: 5,
    maxTroopShareOfSlotsPct: 40,
    minTroopUsagePctFromAnte3: 15,
    botWinRatePct: [35, 65],
    comebackWinRateMinPct: 30,
    matchMinutesAt3Lives: [14, 20],
    combatValuePerEnergy: [1.35, 1.65],
    combatValuePerGold: [0.9, 1.15],
  },
});
