// Tiny zero-dependency localization layer (EN, ES, PT-BR, FR).
// No DOM access at import time so Node tests can import it safely.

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
    en: 'Dig smart. Chain gems. Beat your country.',
    es: 'Cava con cabeza. Encadena gemas. Supera a tu país.',
    pt: 'Cave com esperteza. Faça correntes. Supere seu país.',
    fr: 'Creuse malin. Enchaîne les gemmes. Bats ton pays.',
  },
  'home.mine': { en: 'Mine #{n}', es: 'Mina #{n}', pt: 'Mina #{n}', fr: 'Mine n°{n}' },
  'home.record': {
    en: 'Record: {best} pts · {depth} m · chain x{chain}',
    es: 'Récord: {best} pts · {depth} m · cadena x{chain}',
    pt: 'Recorde: {best} pts · {depth} m · corrente x{chain}',
    fr: 'Record : {best} pts · {depth} m · chaîne x{chain}',
  },
  'home.best': { en: 'Best today {n}', es: 'Mejor hoy {n}', pt: 'Melhor hoje {n}', fr: 'Meilleur aujourd’hui {n}' },
  'home.play': { en: 'Play today’s mine', es: 'Jugar la mina de hoy', pt: 'Jogar a mina de hoje', fr: 'Jouer la mine du jour' },
  'home.done': { en: 'Done for today', es: 'Listo por hoy', pt: 'Feito por hoje', fr: 'Fini pour aujourd’hui' },
  'home.practice': { en: 'Practice', es: 'Práctica', pt: 'Treino', fr: 'Entraînement' },
  'home.ranking': { en: 'Ranking', es: 'Ranking', pt: 'Ranking', fr: 'Classement' },
  'home.howto': { en: 'How to play', es: 'Cómo jugar', pt: 'Como jogar', fr: 'Comment jouer' },
  'home.legend': { en: 'Legend', es: 'Leyenda', pt: 'Legenda', fr: 'Légende' },
  'home.close': { en: 'Close', es: 'Cerrar', pt: 'Fechar', fr: 'Fermer' },
  'home.home': { en: 'Home', es: 'Inicio', pt: 'Início', fr: 'Accueil' },
  'home.tryAgain': { en: 'Try again', es: 'Reintentar', pt: 'Tentar de novo', fr: 'Réessayer' },
  'home.share': { en: 'Share', es: 'Compartir', pt: 'Compartilhar', fr: 'Partager' },
  'home.shareToday': { en: 'Share score', es: 'Compartir', pt: 'Compartilhar', fr: 'Partager' },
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
    en: 'Chain matching gems for points. Your best score ranks your country.',
    es: 'Encadena gemas iguales para sumar puntos. Tu mejor puntuación clasifica a tu país.',
    pt: 'Faça correntes de gemas para pontuar. Sua melhor pontuação classifica seu país.',
    fr: 'Enchaîne les gemmes pour marquer. Ton meilleur score classe ton pays.',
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
  'rank.topPct': { en: 'Top {pct}% today', es: 'Top {pct}% de hoy', pt: 'Top {pct}% de hoje', fr: 'Top {pct}% aujourd’hui' },
  'rank.country': { en: 'Country #{rank}', es: 'País #{rank}', pt: 'País #{rank}', fr: 'Pays n°{rank}' },
  'rank.world': { en: 'World #{rank}', es: 'Mundo #{rank}', pt: 'Mundo #{rank}', fr: 'Monde n°{rank}' },
  'rank.savedOffline': {
    en: 'Score saved · ranking when online',
    es: 'Puntuación guardada · ranking al conectarte',
    pt: 'Pontuação salva · ranking quando conectar',
    fr: 'Score enregistré · classement dès la connexion',
  },
  'country.your': { en: 'your country', es: 'tu país', pt: 'seu país', fr: 'ton pays' },
  'toast.shield': { en: 'Shield: blocks one falling rock', es: 'Escudo: bloquea una roca cayendo', pt: 'Escudo: bloqueia uma pedra caindo', fr: 'Bouclier : bloque une pierre qui tombe' },
  'toast.magnet': { en: 'Magnet: pulls your chain colour for 8 s', es: 'Imán: atrae el color de tu cadena por 8 s', pt: 'Ímã: atrai a cor da sua cadeia por 8 s', fr: 'Aimant : attire la couleur de ta chaîne pendant 8 s' },
  'toast.doubler': { en: 'Doubler: next 3 gems score x2', es: 'Doblador: las próximas 3 gemas valen x2', pt: 'Dobrador: as próximas 3 gemas valem x2', fr: 'Doubleur : les 3 prochaines gemmes valent x2' },
  'toast.bomb': { en: 'Bomb: clears rocks around you', es: 'Bomba: limpia las rocas a tu alrededor', pt: 'Bomba: limpa as rochas ao seu redor', fr: 'Bombe : dégage les roches autour de toi' },
  'toast.speedPick': { en: 'Speed pick: faster digging and cracking for 8 s', es: 'Pico rápido: cava y rompe más rápido por 8 s', pt: 'Picareta rápida: cava e quebra mais rápido por 8 s', fr: 'Pioche rapide : creuse et casse plus vite pendant 8 s' },
  'toast.shieldBlocked': { en: 'Shield blocked', es: 'Escudo bloqueó', pt: 'Escudo bloqueou', fr: 'Bouclier a bloqué' },
  'toast.magnetPulled': { en: 'Magnet pulled {n} pts', es: 'Imán atrajo {n} pts', pt: 'Ímã atraiu {n} pts', fr: 'Aimant a attiré {n} pts' },
  'toast.bombCleared': { en: 'Bomb cleared {n} rocks', es: 'Bomba limpió {n} rocas', pt: 'Bomba limpou {n} rochas', fr: 'Bombe a dégagé {n} roches' },
  'hint.shield': { en: 'Shield: blocks the next falling rock', es: 'Escudo: bloquea la próxima roca cayendo', pt: 'Escudo: bloqueia a próxima pedra caindo', fr: 'Bouclier : bloque la prochaine pierre qui tombe' },
  'hint.magnet': { en: 'Magnet: pulls your chain colour to you for 8 s', es: 'Imán: atrae el color de tu cadena por 8 s', pt: 'Ímã: atrai a cor da sua cadeia por 8 s', fr: 'Aimant : attire la couleur de ta chaîne pendant 8 s' },
  'hint.doubler': { en: 'Doubler: next 3 gems score x2', es: 'Doblador: las próximas 3 gemas valen x2', pt: 'Dobrador: as próximas 3 gemas valem x2', fr: 'Doubleur : les 3 prochaines gemmes valent x2' },
  'hint.bomb': { en: 'Bomb: blasts rocks around you', es: 'Bomba: destruye rocas a tu alrededor', pt: 'Bomba: destrói rochas ao seu redor', fr: 'Bombe : détruit les roches autour de toi' },
  'hint.speedPick': { en: 'Speed pick: faster digging and cracking for 8 s', es: 'Pico rápido: cava y rompe más rápido por 8 s', pt: 'Picareta rápida: cava e quebra mais rápido por 8 s', fr: 'Pioche rapide : creuse et casse plus vite pendant 8 s' },
  'hint.geode': { en: 'Geode: +50 treasure', es: 'Geoda: +50 tesoro', pt: 'Geodo: +50 tesouro', fr: 'Géode : +50 trésor' },
  'hint.battery': { en: 'Battery: +30 energy', es: 'Batería: +30 energía', pt: 'Bateria: +30 energia', fr: 'Batterie : +30 énergie' },
  'twist.gemrush': { en: 'Gem rush', es: 'Fiebre de gemas', pt: 'Febre de gemas', fr: 'Ruée de gemmes' },
  'twist.rockfallrising': { en: 'Rockfall rising', es: 'Caída de rocas', pt: 'Queda de rochas', fr: 'Chute de roches' },
  'twist.rockstorm': { en: 'Rock storm', es: 'Tormenta de rocas', pt: 'Tempestade de rochas', fr: 'Tempête de roches' },
  'twist.powerhour': { en: 'Power hour', es: 'Hora de poder', pt: 'Hora do poder', fr: 'Heure de pouvoir' },
  'dead.title': { en: 'Run over', es: 'Fin de la partida', pt: 'Fim da partida', fr: 'Partie terminée' },
  'dead.reasonCeiling': {
    en: 'The ceiling caught you. Dig faster next time.',
    es: 'El techo te atrapó. Cava más rápido la próxima.',
    pt: 'O teto te pegou. Cave mais rápido da próxima vez.',
    fr: 'Le plafond t’a rattrapé. Creuse plus vite la prochaine fois.',
  },
  'dead.reasonLava': { en: 'The lava caught you. Dig down faster.', es: 'La lava te alcanzó. Cava más rápido hacia abajo.', pt: 'A lava te alcançou. Cave mais rápido para baixo.', fr: 'La lave t’a rattrapé. Creuse plus vite vers le bas.' },
  'dead.reasonEnergy': { en: 'Out of energy.', es: 'Sin energía.', pt: 'Sem energia.', fr: 'Plus d’énergie.' },
  'dead.reasonNoMove': { en: 'No safe move left.', es: 'No quedan movimientos posibles.', pt: 'Nenhum movimento possível.', fr: 'Plus aucun coup possible.' },
  'dead.depth': { en: '{depth} m deep', es: '{depth} m de profundidad', pt: '{depth} m de profundidade', fr: '{depth} m de profondeur' },
  'dead.longest': { en: 'Best chain x{n}', es: 'Mejor cadena x{n}', pt: 'Melhor corrente x{n}', fr: 'Meilleure chaîne x{n}' },
  'dead.breakdown': { en: '{gems} gems · {chains} chains', es: '{gems} gemas · {chains} cadenas', pt: '{gems} gemas · {chains} correntes', fr: '{gems} gemmes · {chains} chaînes' },
  'dead.triesLeft.one': { en: '1 try left today', es: 'Queda 1 intento hoy', pt: 'Resta 1 tentativa hoje', fr: '1 essai restant aujourd’hui' },
  'dead.triesLeft.other': { en: '{n} tries left today', es: 'Quedan {n} intentos hoy', pt: 'Restam {n} tentativas hoje', fr: '{n} essais restants aujourd’hui' },
  'dead.noTries': {
    en: 'That was your last try today. New mine at midnight UTC.',
    es: 'Ese fue tu último intento de hoy. Nueva mina a medianoche UTC.',
    pt: 'Essa foi sua última tentativa hoje. Nova mina à meia-noite UTC.',
    fr: 'C’était ton dernier essai. Nouvelle mine à minuit UTC.',
  },
  'dead.practice': { en: 'Practice run · no try used', es: 'Práctica · no gasta intento', pt: 'Treino · não gasta tentativa', fr: 'Entraînement · aucun essai utilisé' },
  'tut.1': { en: 'Tap the lit tile below you to dig.', es: 'Toca la casilla iluminada de abajo para cavar.', pt: 'Toque no bloco iluminado abaixo para cavar.', fr: 'Touche la case éclairée en dessous pour creuser.' },
  'tut.2': { en: 'Now tap right. Same color keeps the chain going.', es: 'Ahora toca a la derecha. El mismo color mantiene la cadena.', pt: 'Agora toque à direita. A mesma cor mantém a corrente.', fr: 'Touche à droite. La même couleur prolonge la chaîne.' },
  'tut.3': { en: 'Left goes back through dug dirt. Every dig costs 1 energy.', es: 'A la izquierda vuelves por tierra cavada. Cada paso cuesta 1 de energía.', pt: 'À esquerda você volta por terra cavada. Cada passo custa 1 de energia.', fr: 'À gauche, tu repasses par la terre creusée. Chaque pas coûte 1 d’énergie.' },
  'tut.4': { en: 'Dig down. You now have 3 red gems in a row.', es: 'Cava hacia abajo. Ya tienes 3 gemas rojas seguidas.', pt: 'Cave para baixo. Você já tem 3 gemas vermelhas seguidas.', fr: 'Creuse en bas. Tu as maintenant 3 gemmes rouges d’affilée.' },
  'tut.5': { en: 'Gems of one colour in a row build a chain and pay more as the chain grows. Another colour or a falling rock breaks the chain.', es: 'Gemas del mismo color en fila forman cadena y pagan mas a medida que crece. Otro color o una roca cayendo rompen la cadena.', pt: 'Gemas da mesma cor em fila formam corrente e pagam mais conforme cresce. Outra cor ou uma pedra caindo quebram a corrente.', fr: 'Les gemmes d une couleur en ligne forment une chaine et paient plus a mesure qu elle grandit. Une autre couleur ou une pierre qui tombe cassent la chaine.' },
  'tut.6': { en: 'Blue breaks the red chain. A new chain starts at 1.', es: 'La azul rompe la cadena roja. Empieza una cadena nueva en 1.', pt: 'A azul quebra a corrente vermelha. Uma nova corrente começa em 1.', fr: 'La bleue casse la chaîne rouge. Une nouvelle chaîne repart à 1.' },
  'tut.7': { en: 'Battery! +30 energy. Energy is your only limit.', es: '¡Batería! +30 de energía. La energía es tu único límite.', pt: 'Bateria! +30 de energia. A energia é seu único limite.', fr: 'Batterie ! +30 d’énergie. L’énergie est ta seule limite.' },
  'tut.8': { en: 'A different color starts a new chain. Jump back on red below.', es: 'Otro color inicia una cadena nueva. Vuelve al rojo abajo.', pt: 'Outra cor inicia uma nova corrente. Volte para o vermelho abaixo.', fr: 'Une autre couleur relance une chaîne. Reprends le rouge en dessous.' },
  'tut.9': { en: 'Rocks take two hits (2 energy each). Tap to crack it.', es: 'Las rocas aguantan 2 golpes (2 de energía cada uno). Toca para agrietarla.', pt: 'Rochas aguentam 2 golpes (2 de energia cada). Toque para rachar.', fr: 'Les roches demandent 2 coups (2 d’énergie chacun). Touche pour la fissurer.' },
  'tut.10': { en: 'One more tap to break through. That’s it — dig deep and chain gems!', es: 'Un toque más para romperla. Eso es todo: ¡cava hondo y encadena gemas!', pt: 'Mais um toque para quebrar. É isso: cave fundo e faça correntes!', fr: 'Encore un coup pour la briser. C’est tout — creuse profond et enchaîne !' },
  'color.red': { en: 'red', es: 'roja', pt: 'vermelha', fr: 'rouge' },
  'color.blue': { en: 'blue', es: 'azul', pt: 'azul', fr: 'bleue' },
  'color.gem': { en: 'gem', es: 'gema', pt: 'gema', fr: 'gemme' },
  'chain.start.red': { en: 'Dig a red gem to start a chain', es: 'Cava una gema roja para iniciar una cadena', pt: 'Cave uma gema vermelha para iniciar uma corrente', fr: 'Creuse une gemme rouge pour commencer une chaîne' },
  'chain.start.blue': { en: 'Dig a blue gem to start a chain', es: 'Cava una gema azul para iniciar una cadena', pt: 'Cave uma gema azul para iniciar uma corrente', fr: 'Creuse une gemme bleue pour commencer une chaîne' },
  'chain.start.gem': { en: 'Dig a gem to start a chain', es: 'Cava una gema para iniciar una cadena', pt: 'Cave uma gema para iniciar uma corrente', fr: 'Creuse une gemme pour commencer une chaîne' },
  'chain.part.one': { en: '{n} {color} gem in a row', es: '{n} gema {color} seguida', pt: '{n} gema {color} seguida', fr: '{n} gemme {color} d’affilée' },
  'chain.part.other': { en: '{n} {color} gems in a row', es: '{n} gemas {color} seguidas', pt: '{n} gemas {color} seguidas', fr: '{n} gemmes {color} d’affilée' },
  'chain.double': { en: ' · DOUBLE', es: ' · DOBLE', pt: ' · DOBRO', fr: ' · DOUBLE' },
  'chain.triple': { en: ' · TRIPLE!', es: ' · ¡TRIPLE!', pt: ' · TRIPLO!', fr: ' · TRIPLE !' },
  'chain.goal2': { en: '{n} more for double', es: 'faltan {n} para x2', pt: 'faltam {n} para x2', fr: 'encore {n} pour x2' },
  'chain.goal3': { en: '{n} more for triple', es: 'faltan {n} para x3', pt: 'faltam {n} para x3', fr: 'encore {n} pour x3' },
  'howto.title': { en: 'How to play', es: 'Cómo jugar', pt: 'Como jogar', fr: 'Comment jouer' },
  'howto.1': { en: 'Goal: score points by chaining matching gems and going deeper. Every 50m gives a depth bonus. Your best score ranks your country.', es: 'Objetivo: suma puntos encadenando gemas y bajando más. Cada 50 m da un bonus de profundidad. Tu mejor puntuación clasifica a tu país.', pt: 'Objetivo: pontue encadeando gemas e descendo mais. A cada 50 m você ganha bônus de profundidade. Sua melhor pontuação classifica seu país.', fr: 'But : marque des points en enchaînant des gemmes et en descendant. Tous les 50 m, bonus de profondeur. Ton meilleur score classe ton pays.' },
  'howto.2': { en: 'Tap left, right, or down to dig. You can never dig up.', es: 'Toca izquierda, derecha o abajo para cavar. Nunca puedes cavar hacia arriba.', pt: 'Toque esquerda, direita ou para baixo para cavar. Você nunca cava para cima.', fr: 'Touche gauche, droite ou bas pour creuser. On ne creuse jamais vers le haut.' },
  'howto.3': { en: 'Every dig costs energy. At 0 energy the run ends — so plan your route.', es: 'Cada cavada cuesta energía. Con 0 la partida termina, así que planifica tu ruta.', pt: 'Cada cavada gasta energia. Com 0 a partida termina — planeje sua rota.', fr: 'Chaque coup coûte de l’énergie. À 0, la partie s’arrête — planifie ta route.' },
  'howto.4': { en: 'Match the same gem color in a row. Chain of 5 = x2 points, chain of 10 = x3.', es: 'Encadena gemas del mismo color. Cadena de 5 = x2 puntos, cadena de 10 = x3.', pt: 'Encadeie gemas da mesma cor. Corrente de 5 = x2 pontos, de 10 = x3.', fr: 'Enchaîne la même couleur. Chaîne de 5 = x2, de 10 = x3.' },
  'howto.5': { en: 'A different color or a falling rock breaks your chain. Don’t waste a big streak!', es: 'Otro color o una roca cayendo rompen la cadena. ¡No desperdicies una buena racha!', pt: 'Outra cor ou uma pedra caindo quebram a corrente. Não desperdice uma boa sequência!', fr: 'Une autre couleur ou une pierre qui tombe casse la chaîne. Ne gâche pas une belle série !' },
  'howto.6': { en: 'Rocks take 2 to 4 hits (2 energy each hit). A falling rock costs 5 energy and breaks your chain — avoid it when you can.', es: 'Las rocas aguantan de 2 a 4 golpes (2 de energía cada uno). Una roca cayendo cuesta 5 de energía y rompe la cadena: evítala si puedes.', pt: 'Rochas aguentam de 2 a 4 golpes (2 de energia cada). Uma pedra caindo custa 5 de energia e quebra a corrente — evite quando puder.', fr: 'Les roches prennent 2 à 4 coups (2 d’énergie chacun). Une pierre qui tombe coûte 5 d’énergie et casse la chaîne — évite-la si possible.' },
  'howto.7': { en: 'Batteries give +30 energy. They’re rare — grab them!', es: 'Las baterías dan +30 de energía. Son raras: ¡aprovéchalas!', pt: 'Baterias dão +30 de energia. São raras — pegue!', fr: 'Les batteries rendent +30 d’énergie. Elles sont rares — prends-les !' },
  'howto.8': { en: '3 tries a day. Best score counts for your country. New mine at midnight UTC. Practice is free and uses a random mine.', es: '3 intentos al día. Cuenta tu mejor puntuación. Nueva mina a medianoche UTC. La práctica es gratis y usa una mina aleatoria.', pt: '3 tentativas por dia. Vale a melhor pontuação. Nova mina à meia-noite UTC. O treino é grátis e usa uma mina aleatória.', fr: '3 essais par jour. Seul le meilleur compte. Nouvelle mine à minuit UTC. L’entraînement est gratuit (mine aléatoire).' },
  'howto.9': { en: 'Shield: blocks one falling rock so your chain survives.', es: 'Escudo: bloquea una roca cayendo para que tu cadena sobreviva.', pt: 'Escudo: bloqueia uma pedra caindo para sua corrente sobreviver.', fr: 'Bouclier : bloque une pierre qui tombe pour que ta chaîne survive.' },
  'howto.10': { en: 'Magnet: pulls your chain colour to you for 8 s.', es: 'Imán: atrae el color de tu cadena por 8 s.', pt: 'Ímã: atrai a cor da sua cadeia por 8 s.', fr: 'Aimant : attire la couleur de ta chaîne pendant 8 s.' },
  'howto.11': { en: 'Doubler: your next 3 gems score x2 — bank points before a rock breaks the chain.', es: 'Doblador: tus próximas 3 gemas valen x2 — suma puntos antes de que una roca rompa la cadena.', pt: 'Dobrador: suas próximas 3 gemas valem x2 — some pontos antes que uma pedra quebre a corrente.', fr: 'Doubleur : tes 3 prochaines gemmes valent x2 — marque avant qu’une pierre ne casse la chaîne.' },
  'howto.12': { en: 'Bomb: clears rocks around you, including falling rocks.', es: 'Bomba: limpia las rocas a tu alrededor, incluidas las que caen.', pt: 'Bomba: limpa as rochas ao seu redor, incluindo as que caem.', fr: 'Bombe : dégage les roches autour de toi, y compris celles qui tombent.' },
  'howto.13': { en: 'Speed pick: faster digging and cracking for 8 s.', es: 'Pico rápido: cava y rompe más rápido por 8 s.', pt: 'Picareta rápida: cava e quebra mais rápido por 8 s.', fr: 'Pioche rapide : creuse et casse plus vite pendant 8 s.' },
  'howto.14': { en: 'Geode: a rare treasure worth +50 points.', es: 'Geoda: un tesoro raro que vale +50 puntos.', pt: 'Geodo: um tesouro raro que vale +50 pontos.', fr: 'Géode : un trésor rare qui vaut +50 points.' },
  'howto.15': { en: 'Lava: keep digging down or it catches you; shield pushes it back.', es: 'Lava: sigue cavando hacia abajo o te atrapa; el escudo la empuja.', pt: 'Lava: continue cavando para baixo ou ela te pega; o escudo a empurra.', fr: 'Lave : continue de creuser vers le bas ou elle t’attrape ; le bouclier la repousse.' },
  'legend.title': { en: 'Legend', es: 'Leyenda', pt: 'Legenda', fr: 'Légende' },
  'legend.dig': { en: 'Dig here', es: 'Cava aquí', pt: 'Cave aqui', fr: 'Creuse ici' },
  'legend.dirt': { en: 'Dirt / empty · 1 energy', es: 'Tierra / vacío · 1 energía', pt: 'Terra / vazio · 1 energia', fr: 'Terre / vide · 1 énergie' },
  'legend.rock': { en: 'Rock · 2-4 hits · 2 energy each', es: 'Roca · 2-4 golpes · 2 energía c/u', pt: 'Rocha · 2-4 golpes · 2 energia cada', fr: 'Roche · 2-4 coups · 2 énergie chacun' },
  'legend.rockfall': { en: 'Falling rock · costs 5 energy · breaks chain', es: 'Roca cayendo · cuesta 5 energía · rompe cadena', pt: 'Pedra caindo · custa 5 energia · quebra corrente', fr: 'Pierre qui tombe · coûte 5 énergie · casse la chaîne' },
  'legend.battery': { en: 'Battery · +30 energy', es: 'Batería · +30 energía', pt: 'Bateria · +30 energia', fr: 'Batterie · +30 énergie' },
  'legend.shield': { en: 'Shield · blocks one falling rock', es: 'Escudo · bloquea una roca cayendo', pt: 'Escudo · bloqueia uma pedra caindo', fr: 'Bouclier · bloque une pierre qui tombe' },
  'legend.magnet': { en: 'Magnet · pulls your chain colour for 8 s', es: 'Imán · atrae el color de tu cadena por 8 s', pt: 'Ímã · atrai a cor da sua cadeia por 8 s', fr: 'Aimant · attire la couleur de ta chaîne pendant 8 s' },
  'legend.doubler': { en: 'Doubler · next 3 gems score x2', es: 'Doblador · las próximas 3 gemas valen x2', pt: 'Dobrador · as próximas 3 gemas valem x2', fr: 'Doubleur · les 3 prochaines gemmes valent x2' },
  'legend.bomb': { en: 'Bomb · clears rocks around you', es: 'Bomba · limpia las rocas a tu alrededor', pt: 'Bomba · limpa as rochas ao seu redor', fr: 'Bombe · dégage les roches autour de toi' },
  'legend.speedPick': { en: 'Speed pick · faster digging and cracking for 8 s', es: 'Pico rápido · cava y rompe más rápido por 8 s', pt: 'Picareta rápida · cava e quebra mais rápido por 8 s', fr: 'Pioche rapide · creuse et casse plus vite pendant 8 s' },
  'legend.geode': { en: 'Geode · +50 points', es: 'Geoda · +50 puntos', pt: 'Geodo · +50 pontos', fr: 'Géode · +50 points' },
  'legend.gem0': { en: 'Red gem · chain for points', es: 'Gema roja · encadena para puntos', pt: 'Gema vermelha · corrente = pontos', fr: 'Gemme rouge · chaîne = points' },
  'legend.gem1': { en: 'Blue gem · chain for points', es: 'Gema azul · encadena para puntos', pt: 'Gema azul · corrente = pontos', fr: 'Gemme bleue · chaîne = points' },
  'legend.note': { en: 'Chain bonus: x2 at 5 gems, x3 at 10. A different color or a falling rock breaks the chain. Dig until you run out of energy.', es: 'Bonus de cadena: x2 a las 5 gemas, x3 a las 10. Otro color o una roca cayendo rompen la cadena. Cava hasta quedarte sin energía.', pt: 'Bônus de corrente: x2 em 5 gemas, x3 em 10. Outra cor ou uma pedra caindo quebram a corrente. Cave até a energia acabar.', fr: 'Bonus de chaîne : x2 à 5 gemmes, x3 à 10. Une autre couleur ou une pierre qui tombe casse la chaîne. Creuse jusqu’à manquer d’énergie.' },
  'share.copied': { en: '✓ Copied', es: '✓ Copiado', pt: '✓ Copiado', fr: '✓ Copié' },
  'share.shared': { en: '✓ Shared', es: '✓ Compartido', pt: '✓ Compartilhado', fr: '✓ Partagé' },
  'share.failed': { en: 'Copy failed', es: 'No se pudo copiar', pt: 'Falha ao copiar', fr: 'Échec de la copie' },
  'share.chain': { en: 'chain', es: 'cadena', pt: 'corrente', fr: 'chaîne' },
  'update.title': { en: 'New version available', es: 'Nueva versión disponible', pt: 'Nova versão disponível', fr: 'Nouvelle version disponible' },
  'update.body': { en: 'VEIN was updated. Refresh to load the new mine and keep your streak.', es: 'VEIN se actualizó. Actualiza para cargar la nueva mina y conservar tu racha.', pt: 'O VEIN foi atualizado. Atualize para carregar a nova mina e manter sua sequência.', fr: 'VEIN a été mis à jour. Actualise pour charger la nouvelle mine et garder ta série.' },
  'update.btn': { en: 'Refresh', es: 'Actualizar', pt: 'Atualizar', fr: 'Actualiser' },
};

const LANG_LABELS = { en: 'EN', es: 'ES', pt: 'PT', fr: 'FR' };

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
