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
  'home.statRank': { en: 'Rank', es: 'Rango', pt: 'Rank', fr: 'Rang' },
  'home.statToday': { en: 'Today', es: 'Hoy', pt: 'Hoje', fr: 'Aujourd’hui' },
  'home.statRecord': { en: 'Record', es: 'Récord', pt: 'Recorde', fr: 'Record' },
  'home.triesWord': { en: 'tries', es: 'intentos', pt: 'tentativas', fr: 'essais' },
  'home.noTries': { en: 'No tries left today', es: 'Sin intentos hoy', pt: 'Sem tentativas hoje', fr: 'Plus d’essais aujourd’hui' },
  'home.newMineLabel': { en: 'New mine in', es: 'Nueva mina en', pt: 'Nova mina em', fr: 'Nouvelle mine dans' },
  'home.play': { en: 'Play today’s mine', es: 'Jugar la mina de hoy', pt: 'Jogar a mina de hoje', fr: 'Jouer la mine du jour' },
  'home.done': { en: 'Done for today', es: 'Listo por hoy', pt: 'Feito por hoje', fr: 'Fini pour aujourd’hui' },
  'home.practice': { en: 'Practice', es: 'Práctica', pt: 'Treino', fr: 'Entraînement' },
  'home.expedition': { en: 'Expedition', es: 'Expedición', pt: 'Expedição', fr: 'Expédition' },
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
  'home.vibe': { en: 'Vibration', es: 'Vibración', pt: 'Vibração', fr: 'Vibration' },
  'pause.title': { en: 'Paused', es: 'Pausado', pt: 'Pausado', fr: 'En pause' },
  'pause.resume': { en: 'Resume', es: 'Reanudar', pt: 'Continuar', fr: 'Reprendre' },
  'pause.home': { en: 'Home', es: 'Inicio', pt: 'Início', fr: 'Accueil' },
  'vibe.toggle': { en: 'Vibration', es: 'Vibración', pt: 'Vibração', fr: 'Vibration' },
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
  'toast.bomb': { en: 'Bomb stored', es: 'Bomba guardada', pt: 'Bomba guardada', fr: 'Bombe stockée' },
  'toast.ghost': { en: 'Ghost: walk through rocks', es: 'Fantasma: atraviesa rocas', pt: 'Fantasma: atravessa rochas', fr: 'Fantôme : traverse les roches' },
  'toast.speedPick': { en: 'Speed pick: faster digging and cracking', es: 'Pico rápido: cava y rompe más rápido', pt: 'Picareta rápida: cava e quebra mais rápido', fr: 'Pioche rapide : creuse et casse plus vite' },
  'toast.shieldBlocked': { en: 'Shield blocked', es: 'Escudo bloqueó', pt: 'Escudo bloqueou', fr: 'Bouclier a bloqué' },
  'toast.magnetPulled': { en: 'Magnet pulled {n} pts', es: 'Imán atrajo {n} pts', pt: 'Ímã atraiu {n} pts', fr: 'Aimant a attiré {n} pts' },
  'toast.bombCleared': { en: 'Bomb cleared {n} rocks', es: 'Bomba limpió {n} rocas', pt: 'Bomba limpou {n} rochas', fr: 'Bombe a dégagé {n} roches' },
  'hint.shield': { en: 'Shield: blocks the next falling rock', es: 'Escudo: bloquea la próxima roca cayendo', pt: 'Escudo: bloqueia a próxima pedra caindo', fr: 'Bouclier : bloque la prochaine pierre qui tombe' },
  'hint.magnet': { en: 'Magnet: pulls your chain colour to you for 8 s', es: 'Imán: atrae el color de tu cadena por 8 s', pt: 'Ímã: atrai a cor da sua cadeia por 8 s', fr: 'Aimant : attire la couleur de ta chaîne pendant 8 s' },
  'hint.doubler': { en: 'Doubler: next 3 gems score x2', es: 'Doblador: las próximas 3 gemas valen x2', pt: 'Dobrador: as próximas 3 gemas valem x2', fr: 'Doubleur : les 3 prochaines gemmes valent x2' },
  'hint.bomb': { en: 'Bomb: blasts rocks around you', es: 'Bomba: destruye rocas a tu alrededor', pt: 'Bomba: destrói rochas ao seu redor', fr: 'Bombe : détruit les roches autour de toi' },
  'hint.ghost': { en: 'Ghost: walk through rocks', es: 'Fantasma: atraviesa rocas', pt: 'Fantasma: atravessa rochas', fr: 'Fantôme : traverse les roches' },
  'hint.speedPick': { en: 'Speed pick: faster digging and cracking', es: 'Pico rápido: cava y rompe más rápido', pt: 'Picareta rápida: cava e quebra mais rápido', fr: 'Pioche rapide : creuse et casse plus vite' },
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
  'dead.reasonEnergy': { en: 'Out of energy.', es: 'Sin energía.', pt: 'Sem energia.', fr: 'Plus d’énergie.' },
  'dead.reasonNoMove': { en: 'No safe move left.', es: 'No quedan movimientos posibles.', pt: 'Nenhum movimento possível.', fr: 'Plus aucun coup possible.' },
  'dead.depth': { en: '{depth} m deep', es: '{depth} m de profundidad', pt: '{depth} m de profundidade', fr: '{depth} m de profondeur' },
  'dead.longest': { en: 'Best chain x{n}', es: 'Mejor cadena x{n}', pt: 'Melhor corrente x{n}', fr: 'Meilleure chaîne x{n}' },
  'dead.breakdown': { en: '{gems} gems · {chains} chains', es: '{gems} gemas · {chains} cadenas', pt: '{gems} gemas · {chains} correntes', fr: '{gems} gemmes · {chains} chaînes' },
  'dead.gems.one': { en: '1 gem', es: '1 gema', pt: '1 gema', fr: '1 gemme' },
  'dead.gems.other': { en: '{n} gems', es: '{n} gemas', pt: '{n} gemas', fr: '{n} gemmes' },
  'dead.chains.one': { en: '1 chain', es: '1 cadena', pt: '1 corrente', fr: '1 chaîne' },
  'dead.chains.other': { en: '{n} chains', es: '{n} cadenas', pt: '{n} correntes', fr: '{n} chaînes' },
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
  'chain.part.one': { en: '{n} {color} gem in a row', es: '{n} gema {color} seguida', pt: '{n} gema {color} seguida', fr: '{n} gemme {color} d’affilée' },
  'chain.part.other': { en: '{n} {color} gems in a row', es: '{n} gemas {color} seguidas', pt: '{n} gemas {color} seguidas', fr: '{n} gemmes {color} d’affilée' },
  'chain.double': { en: ' · DOUBLE', es: ' · DOBLE', pt: ' · DOBRO', fr: ' · DOUBLE' },
  'chain.triple': { en: ' · TRIPLE!', es: ' · ¡TRIPLE!', pt: ' · TRIPLO!', fr: ' · TRIPLE !' },
  'chain.goal2': { en: '{n} more for double', es: 'faltan {n} para x2', pt: 'faltam {n} para x2', fr: 'encore {n} pour x2' },
  'chain.goal3': { en: '{n} more for triple', es: 'faltan {n} para x3', pt: 'faltam {n} para x3', fr: 'encore {n} pour x3' },
  'howto.title': { en: 'How to play', es: 'Cómo jugar', pt: 'Como jogar', fr: 'Comment jouer' },
  'howto.1': { en: 'Tap lit tiles to dig.', es: 'Toca casillas iluminadas para cavar.', pt: 'Toque nos blocos acesos para cavar.', fr: 'Touche les cases éclairées pour creuser.' },
  'howto.2': { en: 'Chain same gems for points.', es: 'Encadena gemas iguales para puntos.', pt: 'Encadeie gemas iguais para pontos.', fr: 'Enchaîne les mêmes gemmes pour des points.' },
  'howto.3': { en: 'Watch your energy.', es: 'Cuida tu energía.', pt: 'Cuide da sua energia.', fr: 'Gère ton énergie.' },
  'howto.sand': { en: 'Falling sand costs 5 energy and breaks your chain.', es: 'La arena cayendo cuesta 5 energía y rompe la cadena.', pt: 'A areia caindo custa 5 energia e quebra a corrente.', fr: 'Le sable qui tombe coûte 5 énergie et casse la chaîne.' },
  'howto.5': { en: 'Items help for a few seconds.', es: 'Los objetos ayudan unos segundos.', pt: 'Itens ajudam por alguns segundos.', fr: 'Les objets aident quelques secondes.' },
  'howto.6': { en: 'Dig left, right, or down.', es: 'Cava izquierda, derecha o abajo.', pt: 'Cave esquerda, direita ou baixo.', fr: 'Creuse gauche, droite ou bas.' },
  'howto.7': { en: 'Rocks take two to four hits.', es: 'Las rocas aguantan dos a cuatro golpes.', pt: 'Rochas aguentam dois a quatro golpes.', fr: 'Les roches prennent deux à quatre coups.' },
  'howto.8': { en: 'Batteries give +30 energy.', es: 'Baterías dan +30 energía.', pt: 'Baterias dão +30 energia.', fr: 'Batteries rendent +30 énergie.' },
  'howto.9': { en: 'Shield blocks one rock.', es: 'El escudo bloquea una roca.', pt: 'Escudo bloqueia uma pedra.', fr: 'Le bouclier bloque une pierre.' },
  'howto.10': { en: 'Magnet pulls your chain color.', es: 'El imán atrae el color de tu cadena.', pt: 'Ímã atrai a cor da sua cadeia.', fr: 'L’aimant attire la couleur de ta chaîne.' },
  'howto.11': { en: 'Doubler: next three gems x2.', es: 'Doblador: próximas tres gemas x2.', pt: 'Dobrador: próximas três gemas x2.', fr: 'Doubleur : trois prochaines gemmes x2.' },
  'howto.12': { en: 'Bomb clears nearby rocks.', es: 'Bomba limpia rocas cercanas.', pt: 'Bomba limpa rochas próximas.', fr: 'Bombe dégage les roches proches.' },
  'howto.13': { en: 'Speed pick digs faster.', es: 'Pico rápido cava más rápido.', pt: 'Picareta rápida cava mais rápido.', fr: 'Pioche rapide creuse plus vite.' },
  'howto.14': { en: 'Geode: rare +50 treasure.', es: 'Geoda: tesoro raro +50.', pt: 'Geodo: tesouro raro +50.', fr: 'Géode : trésor rare +50.' },
  'legend.title': { en: 'Legend', es: 'Leyenda', pt: 'Legenda', fr: 'Légende' },
  'legend.dig': { en: 'Dig here', es: 'Cava aquí', pt: 'Cave aqui', fr: 'Creuse ici' },
  'legend.dirt': { en: 'Dirt / empty · 1 energy', es: 'Tierra / vacío · 1 energía', pt: 'Terra / vazio · 1 energia', fr: 'Terre / vide · 1 énergie' },
  'legend.rock': { en: 'Rock · 2-4 hits · 2 energy each', es: 'Roca · 2-4 golpes · 2 energía c/u', pt: 'Rocha · 2-4 golpes · 2 energia cada', fr: 'Roche · 2-4 coups · 2 énergie chacun' },
  'legend.rockfall': { en: 'Falling sand · costs 5 energy · breaks chain', es: 'Roca cayendo · cuesta 5 energía · rompe cadena', pt: 'Pedra caindo · custa 5 energia · quebra corrente', fr: 'Pierre qui tombe · coûte 5 énergie · casse la chaîne' },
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
  'share.copied': { en: 'Copied', es: 'Copiado', pt: 'Copiado', fr: 'Copié' },
  'share.shared': { en: 'Shared', es: 'Compartido', pt: 'Compartilhado', fr: 'Partagé' },
  'share.failed': { en: 'Copy failed', es: 'No se pudo copiar', pt: 'Falha ao copiar', fr: 'Échec de la copie' },
  'share.chain': { en: 'chain', es: 'cadena', pt: 'corrente', fr: 'chaîne' },
  'update.title': { en: 'New version available', es: 'Nueva versión disponible', pt: 'Nova versão disponível', fr: 'Nouvelle version disponible' },
  'update.body': { en: 'VEIN was updated. Refresh to load the new mine and keep your streak.', es: 'VEIN se actualizó. Actualiza para cargar la nueva mina y conservar tu racha.', pt: 'O VEIN foi atualizado. Atualize para carregar a nova mina e manter sua sequência.', fr: 'VEIN a été mis à jour. Actualise pour charger la nouvelle mine et garder ta série.' },
  'update.btn': { en: 'Refresh', es: 'Actualizar', pt: 'Atualizar', fr: 'Actualiser' },
  'miner.btn': { en: 'Miner', es: 'Minero', pt: 'Mineiro', fr: 'Mineur' },
  'miner.title': { en: 'Customise miner', es: 'Personalizar minero', pt: 'Personalizar mineiro', fr: 'Personnaliser le mineur' },
  'miner.helmet': { en: 'Helmet', es: 'Casco', pt: 'Capacete', fr: 'Casque' },
  'miner.suit': { en: 'Suit', es: 'Traje', pt: 'Traje', fr: 'Tenue' },
  'miner.skin': { en: 'Skin', es: 'Piel', pt: 'Pele', fr: 'Peau' },
  'miner.preset': { en: 'Presets', es: 'Preajustes', pt: 'Predefinições', fr: 'Préréglages' },
  'miner.hatStyle': { en: 'Hat style', es: 'Estilo de casco', pt: 'Estilo do capacete', fr: 'Style de casque' },
  'miner.hatColor': { en: 'Hat colour', es: 'Color del casco', pt: 'Cor do capacete', fr: 'Couleur du casque' },
  'miner.suitColor': { en: 'Suit colour', es: 'Color del traje', pt: 'Cor do traje', fr: 'Couleur de la tenue' },
  'miner.skinTone': { en: 'Skin tone', es: 'Tono de piel', pt: 'Tom de pele', fr: 'Teint de peau' },
  'miner.pickaxe': { en: 'Pickaxe', es: 'Pico', pt: 'Picareta', fr: 'Pioche' },
  'miner.lampGlow': { en: 'Lamp glow', es: 'Brillo de lámpara', pt: 'Brilho da lâmpada', fr: 'Lueur de lampe' },
  'miner.presets': { en: 'Presets', es: 'Preajustes', pt: 'Predefinições', fr: 'Préréglages' },
  'miner.save': { en: 'Save', es: 'Guardar', pt: 'Salvar', fr: 'Enregistrer' },
  'miner.cancel': { en: 'Cancel', es: 'Cancelar', pt: 'Cancelar', fr: 'Annuler' },
};

const LANG_LABELS = { en: 'EN', es: 'ES', pt: 'PT', fr: 'FR' };

const _EXTRA_COUNTRY_KEYS = {
  'country.bestRooms': { en: 'Best countries (rooms)', es: 'Mejores países (salas)', pt: 'Melhores países (salas)', fr: 'Meilleurs pays (salles)' },
  'country.winsNote': { en: 'Wins = multiplayer games won today', es: 'Victorias = partidas multijugador ganadas hoy', pt: 'Vitórias = partidas multijogador ganhas hoje', fr: 'Victoires = parties multijoueur gagnées aujourd’hui' },
  'country.gameWins': { en: 'game wins', es: 'partidas ganadas', pt: 'partidas ganhas', fr: 'parties gagnées' },
};
Object.assign(STRINGS, _EXTRA_COUNTRY_KEYS);

const _MP_KEYS = {
  'mp.shareCode': { en: 'Share code', es: 'Comparte código', pt: 'Compartilhe o código', fr: 'Partage le code' },
  'mp.copy': { en: 'Copy', es: 'Copiar', pt: 'Copiar', fr: 'Copier' },
  'mp.copied': { en: 'Copied', es: 'Copiado', pt: 'Copiado', fr: 'Copié' },
  'mp.joinWithCode': { en: 'Join with code', es: 'Unirse con código', pt: 'Entrar com código', fr: 'Rejoindre avec un code' },
  'mp.join': { en: 'Join', es: 'Unirse', pt: 'Entrar', fr: 'Rejoindre' },
  'mp.joining': { en: 'Joining...', es: 'Conectando...', pt: 'Conectando...', fr: 'Connexion...' },
  'mp.connecting': { en: 'Connecting...', es: 'Conectando...', pt: 'Conectando...', fr: 'Connexion...' },
  'mp.connected': { en: 'Connected. Starting...', es: 'Conectado. Empezando...', pt: 'Conectado. Começando...', fr: 'Connecté. Démarrage...' },
  'mp.enterCode': { en: 'Enter a code.', es: 'Ingresa un código.', pt: 'Digite um código.', fr: 'Entre un code.' },
  'mp.codeNotFound': { en: 'Code not found. Check the code and try again.', es: 'Código no encontrado. Verifica e intenta de nuevo.', pt: 'Código não encontrado. Verifique e tente de novo.', fr: 'Code introuvable. Vérifie et réessaie.' },
  'mp.cannotConnect': { en: 'Cannot connect right now. Try again later.', es: 'No se puede conectar ahora. Intenta más tarde.', pt: 'Não foi possível conectar agora. Tente mais tarde.', fr: 'Connexion impossible maintenant. Réessaie plus tard.' },
  'mp.joinFailed': { en: 'Join failed.', es: 'Error al unirse.', pt: 'Falha ao entrar.', fr: 'Échec de la connexion.' },
  'mp.waiting': { en: 'Looking for players...', es: 'Buscando jugadores...', pt: 'Buscando jogadores...', fr: 'Recherche de joueurs...' },
  'mp.otherLeft': { en: 'Other player left', es: 'El otro jugador se fue', pt: 'O outro jogador saiu', fr: 'L’autre joueur est parti' },
  'mp.startingIn': { en: 'Starting in {n}...', es: 'Empieza en {n}...', pt: 'Começa em {n}...', fr: 'Début dans {n}...' },
  'mp.go': { en: 'Go!', es: '¡Ya!', pt: 'Vai!', fr: 'C’est parti !' },
  'mp.tryAgain': { en: 'Try again', es: 'Reintentar', pt: 'Tentar de novo', fr: 'Réessayer' },
  'mp.cancel': { en: 'Cancel', es: 'Cancelar', pt: 'Cancelar', fr: 'Annuler' },
  'mp.players': { en: '{n} player', es: '{n} jugador', pt: '{n} jogador', fr: '{n} joueur' },
  'mp.playersOther': { en: '{n} players', es: '{n} jugadores', pt: '{n} jogadores', fr: '{n} joueurs' },
};
Object.assign(STRINGS, _MP_KEYS);

const _LOAD_KEYS = {
  'load.loading': { en: 'Loading…', es: 'Cargando…', pt: 'Carregando…', fr: 'Chargement…' },
  'load.offline': { en: 'Offline', es: 'Sin conexión', pt: 'Offline', fr: 'Hors ligne' },
  'load.offlineRanking': { en: 'Offline — ranking needs a connection', es: 'Sin conexión — el ranking necesita conexión', pt: 'Offline — o ranking precisa de conexão', fr: 'Hors ligne — le classement demande une connexion' },
};
Object.assign(STRINGS, _LOAD_KEYS);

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
