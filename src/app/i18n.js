// Tiny zero-dependency localization layer (EN, ES, PT-BR, FR).
// No DOM access at import time so Node tests can import it safely.
// Key-major table: each key maps to { en, es, pt, fr }.

export const LANGS = ['en', 'es', 'pt', 'fr'];

const STRINGS = {
  'app.title': {
    en: 'VEIN — The Daily Mine',
    es: 'VEIN — La mina diaria',
    pt: 'VEIN — A mina diária',
    fr: 'VEIN — La mine du jour',
  },
  'home.tagline': {
    en: 'One mine a day. Three tries.',
    es: 'Una mina al día. Tres intentos.',
    pt: 'Uma mina por dia. Três tentativas.',
    fr: 'Une mine par jour. Trois essais.',
  },
  'home.hint': {
    en: 'Dig left, right or down. Chain matching gems.',
    es: 'Cava a izquierda, derecha o abajo. Encadena gemas iguales.',
    pt: 'Cave à esquerda, à direita ou para baixo. Faça correntes com gemas iguais.',
    fr: 'Creuse à gauche, à droite ou en bas. Enchaîne les gemmes identiques.',
  },
  'home.record': {
    en: 'Record: best {best} · {depth} m · chain {chain}',
    es: 'Récord: mejor {best} · {depth} m · cadena {chain}',
    pt: 'Recorde: melhor {best} · {depth} m · corrente {chain}',
    fr: 'Record : meilleur {best} · {depth} m · chaîne {chain}',
  },
  'home.best': {
    en: 'Today {n}',
    es: 'Hoy {n}',
    pt: 'Hoje {n}',
    fr: 'Aujourd’hui {n}',
  },
  'home.play': { en: 'Play', es: 'Jugar', pt: 'Jogar', fr: 'Jouer' },
  'home.done': {
    en: 'Done for today',
    es: 'Listo por hoy',
    pt: 'Feito por hoje',
    fr: 'Fini pour aujourd’hui',
  },
  'home.practice': { en: 'Practice', es: 'Práctica', pt: 'Treino', fr: 'Entraînement' },
  'home.ranking': { en: 'Ranking', es: 'Ranking', pt: 'Ranking', fr: 'Classement' },
  'home.howto': { en: 'How to play', es: 'Cómo jugar', pt: 'Como jogar', fr: 'Comment jouer' },
  'home.legend': { en: 'Legend', es: 'Leyenda', pt: 'Legenda', fr: 'Légende' },
  'home.close': { en: 'Close', es: 'Cerrar', pt: 'Fechar', fr: 'Fermer' },
  'home.home': { en: 'Home', es: 'Inicio', pt: 'Início', fr: 'Accueil' },
  'home.tryAgain': { en: 'Try again', es: 'Reintentar', pt: 'Tentar de novo', fr: 'Réessayer' },
  'home.share': { en: 'Share', es: 'Compartir', pt: 'Compartilhar', fr: 'Partager' },
  'home.shareToday': {
    en: 'Share score',
    es: 'Compartir',
    pt: 'Compartilhar',
    fr: 'Partager',
  },
  'home.privacy': { en: 'Privacy', es: 'Privacidad', pt: 'Privacidade', fr: 'Confidentialité' },
  'home.sound': { en: 'Sound', es: 'Sonido', pt: 'Som', fr: 'Son' },
  'home.myCountry': { en: 'My country', es: 'Mi país', pt: 'Meu país', fr: 'Mon pays' },
  'home.skip': { en: 'Skip', es: 'Saltar', pt: 'Pular', fr: 'Passer' },
  'home.tries': {
    en: '3 tries a day · best score counts',
    es: '3 intentos al día · cuenta tu mejor puntuación',
    pt: '3 tentativas por dia · vale sua melhor pontuação',
    fr: '3 essais par jour · seul le meilleur compte',
  },
  'goal': {
    en: 'Score = gem chains. Rank uses score.',
    es: 'Puntos = cadenas de gemas. El ranking usa la puntuación.',
    pt: 'Pontos = correntes de gemas. O ranking usa a pontuação.',
    fr: 'Points = chaînes de gemmes. Le classement utilise le score.',
  },
  'err.render': {
    en: 'Something went wrong, continue',
    es: 'Algo salió mal, sigue jugando',
    pt: 'Algo deu errado, continue',
    fr: 'Un problème est survenu, continue',
  },
  'players.one': { en: '{n} player', es: '{n} jugador', pt: '{n} jogador', fr: '{n} joueur' },
  'players.other': { en: '{n} players', es: '{n} jugadores', pt: '{n} jogadores', fr: '{n} joueurs' },
  'rank.ranked': {
    en: '#{rank} of {total} · avg {avg}',
    es: '#{rank} de {total} · media {avg}',
    pt: '#{rank} de {total} · média {avg}',
    fr: '#{rank} sur {total} · moy. {avg}',
  },
  'rank.playersToday.one': {
    en: '{n} player today · avg {avg}',
    es: '{n} jugador hoy · media {avg}',
    pt: '{n} jogador hoje · média {avg}',
    fr: '{n} joueur aujourd’hui · moy. {avg}',
  },
  'rank.playersToday.other': {
    en: '{n} players today · avg {avg}',
    es: '{n} jugadores hoy · media {avg}',
    pt: '{n} jogadores hoje · média {avg}',
    fr: '{n} joueurs aujourd’hui · moy. {avg}',
  },
  'rank.first': {
    en: 'Be the first from {country} today',
    es: 'Sé el primero de {country} hoy',
    pt: 'Seja o primeiro de {country} hoje',
    fr: 'Sois le premier de {country} aujourd’hui',
  },
  'rank.topPct': {
    en: 'Top {pct}% today',
    es: 'Top {pct}% de hoy',
    pt: 'Top {pct}% de hoje',
    fr: 'Top {pct}% aujourd’hui',
  },
  'rank.country': { en: 'Country #{rank}', es: 'País #{rank}', pt: 'País #{rank}', fr: 'Pays #{rank}' },
  'rank.world': { en: 'World #{rank}', es: 'Mundo #{rank}', pt: 'Mundo #{rank}', fr: 'Monde #{rank}' },
  'rank.savedOffline': {
    en: 'Score saved · ranking when online',
    es: 'Puntuación guardada · ranking al conectarte',
    pt: 'Pontuação salva · ranking quando conectar',
    fr: 'Score enregistré · classement dès la connexion',
  },
  'country.your': { en: 'your country', es: 'tu país', pt: 'seu país', fr: 'ton pays' },
  'dead.title': { en: 'Run over', es: 'Fin de la partida', pt: 'Fim da partida', fr: 'Partie terminée' },
  'dead.reasonCeiling': {
    en: 'The ceiling fell on you. Dig faster.',
    es: 'Te cayó el techo encima. Cava más rápido.',
    pt: 'O teto caiu sobre você. Cave mais rápido.',
    fr: 'Le plafond t’est tombé dessus. Creuse plus vite.',
  },
  'dead.reasonEnergy': {
    en: 'Out of energy.',
    es: 'Sin energía.',
    pt: 'Sem energia.',
    fr: 'Plus d’énergie.',
  },
  'dead.reasonNoMove': {
    en: 'No safe move left.',
    es: 'No quedan movimientos posibles.',
    pt: 'Nenhum movimento possível.',
    fr: 'Plus aucun coup possible.',
  },
  'dead.depth': {
    en: '{depth} m deep',
    es: '{depth} m de profundidad',
    pt: '{depth} m de profundidade',
    fr: '{depth} m de profondeur',
  },
  'dead.longest': {
    en: 'Best chain {n}',
    es: 'Mejor cadena {n}',
    pt: 'Melhor corrente {n}',
    fr: 'Meilleure chaîne {n}',
  },
  'dead.breakdown': {
    en: '{gems} gems · {chains} chains',
    es: '{gems} gemas · {chains} cadenas',
    pt: '{gems} gemas · {chains} correntes',
    fr: '{gems} gemmes · {chains} chaînes',
  },
  'dead.triesLeft.one': {
    en: '1 try left today',
    es: 'Queda 1 intento hoy',
    pt: 'Resta 1 tentativa hoje',
    fr: '1 essai restant aujourd’hui',
  },
  'dead.triesLeft.other': {
    en: '{n} tries left today',
    es: 'Quedan {n} intentos hoy',
    pt: 'Restam {n} tentativas hoje',
    fr: '{n} essais restants aujourd’hui',
  },
  'dead.noTries': {
    en: 'That was your last try today. Come back tomorrow for a new mine.',
    es: 'Ese fue tu último intento de hoy. Vuelve mañana para una mina nueva.',
    pt: 'Essa foi sua última tentativa hoje. Volte amanhã para uma nova mina.',
    fr: 'C’était ton dernier essai aujourd’hui. Reviens demain pour une nouvelle mine.',
  },
  'dead.practice': {
    en: 'Practice run · no try used',
    es: 'Práctica · no gasta intento',
    pt: 'Treino · não gasta tentativa',
    fr: 'Entraînement · aucun essai utilisé',
  },
  'tut.1': {
    en: 'Tap the lit tile below you to dig.',
    es: 'Toca la casilla iluminada de abajo para cavar.',
    pt: 'Toque no bloco iluminado abaixo para cavar.',
    fr: 'Touche la case éclairée en dessous pour creuser.',
  },
  'tut.2': {
    en: 'Now tap right. The same color keeps the chain going.',
    es: 'Ahora toca a la derecha. El mismo color mantiene la cadena.',
    pt: 'Agora toque à direita. A mesma cor mantém a corrente.',
    fr: 'Touche à droite. La même couleur prolonge la chaîne.',
  },
  'tut.3': {
    en: 'Left goes back through dug dirt. Every dig still costs 1 energy.',
    es: 'A la izquierda vuelves por tierra ya cavada. Cada paso cuesta 1 de energía.',
    pt: 'À esquerda você volta por terra já cavada. Cada passo custa 1 de energia.',
    fr: 'À gauche, tu reviens par la terre déjà creusée. Chaque pas coûte 1 d’énergie.',
  },
  'tut.4': {
    en: 'Dig down. You now have 3 red gems in a row.',
    es: 'Cava hacia abajo. Ya tienes 3 gemas rojas seguidas.',
    pt: 'Cave para baixo. Você já tem 3 gemas vermelhas seguidas.',
    fr: 'Creuse en bas. Tu as maintenant 3 gemmes rouges d’affilée.',
  },
  'tut.5': {
    en: '4 red gems! A chain of 5 pays double points.',
    es: '¡4 gemas rojas! Una cadena de 5 paga el doble de puntos.',
    pt: '4 gemas vermelhas! Uma corrente de 5 paga o dobro de pontos.',
    fr: '4 gemmes rouges ! Une chaîne de 5 rapporte le double.',
  },
  'tut.6': {
    en: 'Blue breaks the red chain. A new chain starts at 1.',
    es: 'La azul rompe la cadena roja. Empieza una cadena nueva en 1.',
    pt: 'A azul quebra a corrente vermelha. Uma nova corrente começa em 1.',
    fr: 'La bleue casse la chaîne rouge. Une nouvelle chaîne repart à 1.',
  },
  'tut.7': {
    en: 'Battery! It restores +15 energy. Energy is your only limit.',
    es: '¡Batería! Da +15 de energía. La energía es tu único límite.',
    pt: 'Bateria! Dá +15 de energia. A energia é seu único limite.',
    fr: 'Batterie ! Elle rend +15 d’énergie. L’énergie est ta seule limite.',
  },
  'tut.8': {
    en: 'A different color starts a new chain. Jump back on red below.',
    es: 'Otro color inicia una cadena nueva. Vuelve al rojo abajo.',
    pt: 'Outra cor inicia uma nova corrente. Volte para o vermelho abaixo.',
    fr: 'Une autre couleur relance une chaîne. Reprends le rouge en dessous.',
  },
  'tut.9': {
    en: 'Rocks take two hits and cost 2 energy per hit. Tap the rock to crack it.',
    es: 'Las rocas aguantan 2 golpes y cuestan 2 de energía cada uno. Toca la roca para agrietarla.',
    pt: 'Rochas aguentam 2 golpes e custam 2 de energia cada. Toque na rocha para rachá-la.',
    fr: 'Les roches demandent 2 coups et coûtent 2 d’énergie chacun. Touche la roche pour la fissurer.',
  },
  'tut.10': {
    en: 'One more tap to break through. That’s everything — dig deep and chain gems!',
    es: 'Un toque más para romperla. Eso es todo: ¡cava hondo y encadena gemas!',
    pt: 'Mais um toque para quebrar. É isso: cave fundo e faça correntes de gemas!',
    fr: 'Encore un coup pour la briser. C’est tout — creuse profond et enchaîne les gemmes !',
  },
  'color.red': { en: 'red', es: 'roja', pt: 'vermelha', fr: 'rouge' },
  'color.blue': { en: 'blue', es: 'azul', pt: 'azul', fr: 'bleue' },
  'color.gem': { en: 'gem', es: 'gema', pt: 'gema', fr: 'gemme' },
  'chain.start.red': {
    en: 'Dig a red gem to start a chain',
    es: 'Cava una gema roja para iniciar una cadena',
    pt: 'Cave uma gema vermelha para iniciar uma corrente',
    fr: 'Creuse une gemme rouge pour commencer une chaîne',
  },
  'chain.start.blue': {
    en: 'Dig a blue gem to start a chain',
    es: 'Cava una gema azul para iniciar una cadena',
    pt: 'Cave uma gema azul para iniciar uma corrente',
    fr: 'Creuse une gemme bleue pour commencer une chaîne',
  },
  'chain.start.gem': {
    en: 'Dig a gem to start a chain',
    es: 'Cava una gema para iniciar una cadena',
    pt: 'Cave uma gema para iniciar uma corrente',
    fr: 'Creuse une gemme pour commencer une chaîne',
  },
  'chain.part.one': {
    en: '{n} {color} gem in a row',
    es: '{n} gema {color} seguida',
    pt: '{n} gema {color} seguida',
    fr: '{n} gemme {color} d’affilée',
  },
  'chain.part.other': {
    en: '{n} {color} gems in a row',
    es: '{n} gemas {color} seguidas',
    pt: '{n} gemas {color} seguidas',
    fr: '{n} gemmes {color} d’affilée',
  },
  'chain.double': { en: ' · double points', es: ' · puntos x2', pt: ' · pontos x2', fr: ' · points x2' },
  'chain.triple': { en: ' · triple points', es: ' · puntos x3', pt: ' · pontos x3', fr: ' · points x3' },
  'chain.goal2': {
    en: '{n} more for double points',
    es: 'faltan {n} para x2',
    pt: 'faltam {n} para x2',
    fr: 'encore {n} pour x2',
  },
  'chain.goal3': {
    en: '{n} more for triple points',
    es: 'faltan {n} para x3',
    pt: 'faltam {n} para x3',
    fr: 'encore {n} pour x3',
  },
  'howto.title': { en: 'How to play', es: 'Cómo jugar', pt: 'Como jogar', fr: 'Comment jouer' },
  'howto.1': {
    en: 'Goal: score points with matching gem chains. Depth is in meters. Your country rank uses score.',
    es: 'Objetivo: suma puntos con cadenas de gemas iguales. La profundidad se mide en metros. Tu ranking de país usa la puntuación.',
    pt: 'Objetivo: ganhe pontos com correntes de gemas iguais. A profundidade é em metros. O ranking do país usa a pontuação.',
    fr: 'But : marquer des points avec des chaînes de gemmes identiques. La profondeur est en mètres. Ton classement de pays utilise le score.',
  },
  'howto.2': {
    en: 'Tap left, right or down. You can never dig up.',
    es: 'Toca izquierda, derecha o abajo. Nunca puedes cavar hacia arriba.',
    pt: 'Toque à esquerda, à direita ou para baixo. Você nunca cava para cima.',
    fr: 'Touche à gauche, à droite ou en bas. On ne creuse jamais vers le haut.',
  },
  'howto.3': {
    en: 'Every dig costs energy: dirt, gems and batteries cost 1. At 0 energy the run ends.',
    es: 'Cada paso cuesta energía: tierra, gemas y baterías cuestan 1. Con 0 de energía termina la partida.',
    pt: 'Cada cavada gasta energia: terra, gemas e baterias custam 1. Com 0 de energia a partida termina.',
    fr: 'Chaque coup coûte de l’énergie : terre, gemmes et batteries coûtent 1. À 0 énergie, la partie s’arrête.',
  },
  'howto.4': {
    en: 'Red and blue gems build chains of the same color. A chain of 5 pays x2; a chain of 10 pays x3.',
    es: 'Las gemas rojas y azules forman cadenas del mismo color. Una cadena de 5 paga x2; una de 10 paga x3.',
    pt: 'Gemas vermelhas e azuis formam correntes da mesma cor. Corrente de 5 paga x2; de 10 paga x3.',
    fr: 'Les gemmes rouges et bleues forment des chaînes de même couleur. Chaîne de 5 = x2 ; chaîne de 10 = x3.',
  },
  'howto.5': {
    en: 'A different color or lava breaks the chain.',
    es: 'Otro color o la lava rompen la cadena.',
    pt: 'Outra cor ou lava quebram a corrente.',
    fr: 'Une autre couleur ou la lave casse la chaîne.',
  },
  'howto.6': {
    en: 'Rocks take two hits and cost 2 energy per hit. Lava costs 5 energy and breaks the chain.',
    es: 'Las rocas aguantan 2 golpes y cuestan 2 de energía cada uno. La lava cuesta 5 y rompe la cadena.',
    pt: 'Rochas aguentam 2 golpes e custam 2 de energia cada. Lava custa 5 e quebra a corrente.',
    fr: 'Les roches demandent 2 coups et coûtent 2 d’énergie chacun. La lave coûte 5 et casse la chaîne.',
  },
  'howto.7': {
    en: 'Batteries restore +15 energy. They are rare, so grab them when you can.',
    es: 'Las baterías dan +15 de energía. Son raras: aprovéchalas.',
    pt: 'Baterias dão +15 de energia. São raras: aproveite.',
    fr: 'Les batteries rendent +15 d’énergie. Elles sont rares : saisis-les au passage.',
  },
  'howto.8': {
    en: 'You get 3 tries a day. Your best score counts for your country. A new mine arrives at midnight UTC. Practice uses a random mine and no try.',
    es: 'Tienes 3 intentos al día. Tu mejor puntuación cuenta para tu país. Cada día llega una mina nueva a medianoche UTC. La práctica usa una mina aleatoria sin gastar intento.',
    pt: 'Você tem 3 tentativas por dia. Sua melhor pontuação conta para o país. Uma nova mina chega à meia-noite UTC. O treino usa uma mina aleatória sem gastar tentativa.',
    fr: 'Tu as 3 essais par jour. Ton meilleur score compte pour ton pays. Une nouvelle mine arrive à minuit UTC. L’entraînement utilise une mine aléatoire sans essai.',
  },
  'legend.title': { en: 'Legend', es: 'Leyenda', pt: 'Legenda', fr: 'Légende' },
  'legend.dig': {
    en: 'Dig now',
    es: 'Cavar aquí',
    pt: 'Cavar aqui',
    fr: 'Creuser ici',
  },
  'legend.dirt': {
    en: 'Dirt or empty · 1 energy',
    es: 'Tierra o vacío · 1 energía',
    pt: 'Terra ou vazio · 1 energia',
    fr: 'Terre ou vide · 1 énergie',
  },
  'legend.rock': {
    en: 'Rock · 2 hits · 2 energy each',
    es: 'Roca · 2 golpes · 2 de energía cada uno',
    pt: 'Rocha · 2 golpes · 2 de energia cada',
    fr: 'Roche · 2 coups · 2 énergie chacun',
  },
  'legend.lava': {
    en: 'Lava · 5 energy · breaks chain',
    es: 'Lava · 5 de energía · rompe cadena',
    pt: 'Lava · 5 de energia · quebra corrente',
    fr: 'Lave · 5 énergie · casse la chaîne',
  },
  'legend.battery': {
    en: 'Battery · +15 energy',
    es: 'Batería · +15 de energía',
    pt: 'Bateria · +15 de energia',
    fr: 'Batterie · +15 énergie',
  },
  'legend.gem0': {
    en: 'Red gem · chain points',
    es: 'Gema roja · puntos de cadena',
    pt: 'Gema vermelha · pontos de corrente',
    fr: 'Gemme rouge · points de chaîne',
  },
  'legend.gem1': {
    en: 'Blue gem · chain points',
    es: 'Gema azul · puntos de cadena',
    pt: 'Gema azul · pontos de corrente',
    fr: 'Gemme bleue · points de chaîne',
  },
  'legend.note': {
    en: 'Chain: x2 at 5 gems, x3 at 10. A different color or lava breaks the chain. Dig until your energy runs out.',
    es: 'Cadena: x2 a las 5 gemas, x3 a las 10. Otro color o la lava rompen la cadena. Cava hasta quedarte sin energía.',
    pt: 'Corrente: x2 em 5 gemas, x3 em 10. Outra cor ou lava quebram a corrente. Cave até a energia acabar.',
    fr: 'Chaîne : x2 à 5 gemmes, x3 à 10. Une autre couleur ou la lave casse la chaîne. Creuse jusqu’à manquer d’énergie.',
  },
  'share.copied': { en: '✓ Copied', es: '✓ Copiado', pt: '✓ Copiado', fr: '✓ Copié' },
  'share.shared': { en: '✓ Shared', es: '✓ Compartido', pt: '✓ Compartilhado', fr: '✓ Partagé' },
  'share.failed': { en: 'Copy failed', es: 'No se pudo copiar', pt: 'Falha ao copiar', fr: 'Échec de la copie' },
  'share.chain': { en: 'chain', es: 'cadena', pt: 'corrente', fr: 'chaîne' },
  'update.title': {
    en: 'New version available',
    es: 'Nueva versión disponible',
    pt: 'Nova versão disponível',
    fr: 'Nouvelle version disponible',
  },
  'update.body': {
    en: 'VEIN was updated. Refresh to load the new mine and keep your streak.',
    es: 'VEIN se actualizó. Actualiza para cargar la nueva mina y conservar tu racha.',
    pt: 'O VEIN foi atualizado. Atualize para carregar a nova mina e manter sua sequência.',
    fr: 'VEIN a été mis à jour. Actualise pour charger la nouvelle mine et garder ta série.',
  },
  'update.btn': { en: 'Refresh', es: 'Actualizar', pt: 'Atualizar', fr: 'Actualiser' },
};

const LANG_LABELS = { en: 'English', es: 'Español', pt: 'Português', fr: 'Français' };

let current = 'en';

export function resolveLang(input) {
  const raw = String(input || '').toLowerCase();
  if (raw.startsWith('es')) return 'es';
  if (raw.startsWith('pt')) return 'pt';
  if (raw.startsWith('fr')) return 'fr';
  return 'en';
}

export function detectLang() {
  try {
    const list = (typeof navigator !== 'undefined' && (navigator.languages || [navigator.language])) || [];
    for (const l of list) {
      if (!l) continue;
      const r = String(l).toLowerCase();
      if (r.startsWith('en') || r.startsWith('es') || r.startsWith('pt') || r.startsWith('fr')) return resolveLang(r);
    }
  } catch {}
  return 'en';
}

export function init(lang) {
  current = resolveLang(lang || detectLang());
  return current;
}

export function getLang() {
  return current;
}

export function setLang(lang) {
  current = resolveLang(lang);
  return current;
}

export function nextLang() {
  const i = LANGS.indexOf(current);
  return LANGS[(i + 1) % LANGS.length];
}

export function langLabel(code) {
  return LANG_LABELS[resolveLang(code)] || LANG_LABELS.en;
}

export function t(key, vars) {
  const entry = STRINGS[key];
  let s = entry ? (entry[current] != null ? entry[current] : entry.en) : null;
  if (s == null) return key;
  if (vars) {
    s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
  }
  return s;
}

// Plural helper: looks up key.one / key.other.
export function tn(key, n, vars) {
  return t(key + (Number(n) === 1 ? '.one' : '.other'), { n, ...(vars || {}) });
}

export function apply(root) {
  const scope = root || (typeof document !== 'undefined' ? document : null);
  if (!scope || !scope.querySelectorAll) return;
  try {
    if (typeof document !== 'undefined' && document.documentElement) document.documentElement.lang = current;
  } catch {}
  try {
    if (typeof document !== 'undefined' && document.title) document.title = t('app.title');
  } catch {}
  scope.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.getAttribute('data-i18n'));
  });
  scope.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')));
  });
}
