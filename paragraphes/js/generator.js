// Dynamic French paragraph generator.
//
// Nothing here is a stored paragraph. Every text is assembled on the fly from
// small grammar-aware pieces: names with gender, nouns with articles
// (le/la/l'/les, au/à la/aux, du/de la/des), participles that agree with the
// subject, and sentence banks that are picked, ordered and filled at random.
// Three kinds of text, each at 100 / 200 / 300 words:
//   story        — a day told in the past (imparfait + passé composé)
//   presentation — "Bonjour, je m'appelle ..." in the present tense
//   facts        — true statements about a few topics, linked with connectors
//
// Item syntax used inside the sentence banks:
//   "?text"   optional sentence (added or dropped to hit the word target)
//   "§text"   first sentence of a story scene (gets a connector like "Ensuite, ")
//   "~FRIEND~" first mention becomes "son ami Hugo", later ones just "Hugo"
var ParaGen = (function () {
  'use strict';

  // ---------- random helpers (swappable so tests can be seeded) ----------
  var rnd = Math.random;
  function setRandom(fn) { rnd = fn || Math.random; }
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }
  function int(a, b) { return a + Math.floor(rnd() * (b - a + 1)); }
  function chance(p) { return rnd() < p; }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function sample(arr, n) { return shuffle(arr).slice(0, n); }

  // ---------- word counting ----------
  var WORD_RE = /[A-Za-zÀ-ÖØ-öø-ÿŒœ0-9]+(?:['’-][A-Za-zÀ-ÖØ-öø-ÿŒœ0-9]+)*/g;
  function countWords(s) {
    var m = s.match(WORD_RE);
    return m ? m.length : 0;
  }

  // ---------- French grammar helpers ----------
  // Nouns are [gender, word]: gender is 'm', 'f' or 'p' (plural).
  // No word in the lexicons starts with an aspirated h, so h is treated as mute.
  function isV(w) { return /^[aeiouyhâàäéèêëîïôöûùü]/i.test(w); }
  function def(n) {
    if (n[0] === 'p') return 'les ' + n[1];
    if (isV(n[1])) return "l'" + n[1];
    return (n[0] === 'm' ? 'le ' : 'la ') + n[1];
  }
  function indef(n) {
    if (n[0] === 'p') return 'des ' + n[1];
    return (n[0] === 'm' ? 'un ' : 'une ') + n[1];
  }
  // quantity: "un kilo de tomates", "un melon"
  function qty(n) {
    if (n[0] !== 'p') return indef(n);
    return 'un kilo ' + (isV(n[1]) ? "d'" : 'de ') + n[1];
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function lower(s) { return s.charAt(0).toLowerCase() + s.slice(1); }
  // "que" + sentence, eliding before a vowel: "que la", "qu'une", "qu'il"
  function que(s) {
    var l = lower(s);
    return (isV(l) ? "qu'" : 'que ') + l;
  }

  var UNITS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix',
    'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
  var TENS = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];
  // Numbers 0–69, enough for ages and durations.
  function num(n) {
    if (n < 20) return UNITS[n];
    var t = Math.floor(n / 10), u = n % 10;
    if (u === 0) return TENS[t];
    if (u === 1) return TENS[t] + ' et un';
    return TENS[t] + '-' + UNITS[u];
  }

  var NAMES_F = ['Léa', 'Chloé', 'Inès', 'Sophie', 'Manon', 'Clara', 'Emma', 'Lucie', 'Julie', 'Marie', 'Alice', 'Jade'];
  var NAMES_M = ['Lucas', 'Hugo', 'Louis', 'Thomas', 'Paul', 'Antoine', 'Mathieu', 'Nicolas', 'Julien', 'Maxime', 'Arthur', 'Théo'];
  var CITIES = ['Lyon', 'Nantes', 'Bordeaux', 'Toulouse', 'Lille', 'Strasbourg', 'Marseille', 'Nice', 'Rennes', 'Montpellier', 'Dijon', 'Grenoble'];

  var JOBS = [
    { m: 'infirmier', f: 'infirmière', at: 'dans un grand hôpital' },
    { m: 'boulanger', f: 'boulangère', at: 'dans une petite boulangerie' },
    { m: 'cuisinier', f: 'cuisinière', at: 'dans un restaurant du centre-ville' },
    { m: 'pharmacien', f: 'pharmacienne', at: 'dans une pharmacie près de la gare' },
    { m: 'journaliste', f: 'journaliste', at: 'dans un journal local' },
    { m: 'libraire', f: 'libraire', at: 'dans une librairie du centre' },
    { m: 'dentiste', f: 'dentiste', at: 'dans un cabinet près du parc' }
  ];

  function makePerson(forbidName) {
    var g = chance(0.5) ? 'f' : 'm';
    var name;
    do { name = pick(g === 'f' ? NAMES_F : NAMES_M); } while (name === forbidName);
    return { g: g, N: name };
  }

  // Character context shared by every sentence of one text.
  function makeContext() {
    var p = makePerson();
    var f = makePerson(p.N);
    var c = {
      g: p.g, N: p.N,
      e: p.g === 'f' ? 'e' : '',          // agreement ending for participles/adjectives
      P: p.g === 'f' ? 'elle' : 'il',     // subject pronoun
      city: pick(CITIES),
      fg: f.g, F: f.N,
      PP: (p.g === 'f' && f.g === 'f') ? 'elles' : 'ils'   // "protagonist + friend"
    };
    c.G = function (m, fem) { return c.g === 'f' ? fem : m; };
    c.FG = function (m, fem) { return c.fg === 'f' ? fem : m; };
    return c;
  }

  // =====================================================================
  //  STORY
  // =====================================================================
  var PAINS = [['f', 'baguette'], ['m', 'croissant'], ['m', 'pain au chocolat'], ['f', 'brioche'],
    ['m', 'chausson aux pommes'], ['m', 'pain aux céréales']];
  var FRUITS = [['p', 'fraises'], ['p', 'pommes'], ['p', 'poires'], ['p', 'tomates'], ['p', 'carottes'],
    ['p', 'cerises'], ['p', 'oranges'], ['m', 'melon']];
  var DISHES = [['f', 'soupe de légumes'], ['f', 'omelette aux champignons'], ['m', 'gratin de pommes de terre'],
    ['f', 'salade de tomates'], ['m', 'poulet rôti'], ['f', 'quiche lorraine']];
  var RELATIVES = [
    { w: 'sa grand-mère', p: 'elle', o: 'la' }, { w: 'son grand-père', p: 'il', o: 'le' },
    { w: 'sa sœur', p: 'elle', o: 'la' }, { w: 'son frère', p: 'il', o: 'le' },
    { w: 'sa mère', p: 'elle', o: 'la' }, { w: 'son père', p: 'il', o: 'le' }
  ];

  var SCENES = [
    // ---- slot 0 : morning ----
    { slot: 0, build: function (c) {
      var a = sample(PAINS, 2);
      return [
        '§' + c.N + ' est allé' + c.e + ' à la boulangerie au coin de la rue.',
        '?Le soleil se levait doucement sur la ville.',
        "?Il y avait déjà un peu de monde devant le magasin.",
        "?L'odeur du pain chaud flottait dans l'air.",
        c.N + ' a acheté ' + indef(a[0]) + ' et ' + indef(a[1]) + '.',
        '?La boulangère lui a souri et lui a dit : « Bonne journée ! »',
        'Puis ' + c.P + ' a mangé ' + def(a[0]) + " sur un banc, devant l'église.",
        '?' + c.N + ' était de très bonne humeur.'
      ];
    } },
    { slot: 0, build: function (c) {
      return [
        '§' + c.N + ' a mis ses baskets et est parti' + c.e + ' courir au bord de la rivière.',
        "?L'air du matin était frais et le ciel était clair.",
        '?Quelques personnes se promenaient déjà avec leur chien.',
        'Pendant ' + pick(['vingt minutes', 'trente minutes', 'quarante minutes', 'une heure']) + ', ' + c.P + ' a couru sans s\'arrêter.',
        '?' + c.N + ' écoutait de la musique dans ses écouteurs.',
        '?Un autre coureur lui a fait un petit signe de la main.',
        'En rentrant, ' + c.P + " a bu un grand verre d'eau et s'est senti" + c.e + ' en pleine forme.'
      ];
    } },
    // ---- slot 1 : late morning ----
    { slot: 1, build: function (c) {
      var f = sample(FRUITS, 3);
      return [
        '§' + c.N + ' est allé' + c.e + ' au marché du quartier.',
        '?Il y avait beaucoup de monde, et les marchands criaient leurs prix avec bonne humeur.',
        c.P + ' voulait acheter des fruits et des légumes pour la semaine.',
        "?Devant un grand étal, " + c.P + " s'est arrêté" + c.e + ' pour regarder les couleurs.',
        'Le marchand lui a montré ' + def(f[0]) + ' de la région.',
        c.N + ' a acheté ' + qty(f[1]) + ' et ' + qty(f[2]) + '.',
        '?Le marchand lui a donné un petit sac en papier.',
        c.P + ' a payé ' + pick(['cinq euros', 'six euros', 'sept euros', 'huit euros']) + ' et a remercié le marchand.',
        '?Avant de partir, ' + c.P + ' a aussi acheté un bouquet de fleurs.'
      ];
    } },
    { slot: 1, build: function (c) {
      var w = pick(['Il faisait beau et le ciel était bleu.', 'Le soleil brillait et il faisait doux.',
        'Il y avait un peu de vent, mais il faisait bon.']);
      return [
        '§' + c.N + ' a décidé de faire une promenade au parc.',
        w,
        '?Des enfants jouaient au ballon près de la fontaine.',
        '?Un vieux monsieur donnait du pain aux canards.',
        c.N + " s'est assis" + c.G('', 'e') + ' sur un banc, sous un grand arbre.',
        '?' + c.P + ' a lu quelques pages de son livre.',
        '?Un petit chien est venu jouer avec ' + c.G('lui', 'elle') + '.',
        'Quand le soleil a commencé à descendre, ' + c.N + ' a quitté le parc avec le sourire.'
      ];
    } },
    // ---- slot 2 : afternoon ----
    { slot: 2, build: function (c) {
      var t = pick(['la peinture moderne', "l'histoire de la ville", 'la photographie', 'les voitures anciennes', 'la vie des insectes']);
      return [
        "§" + c.N + " a passé l'après-midi au musée.",
        'Il y avait une exposition sur ' + t + '.',
        '?' + c.N + ' a acheté son billet à l\'entrée.',
        '?Les salles étaient calmes et très grandes.',
        '?Un guide expliquait chaque œuvre avec passion.',
        c.P + ' a regardé longtemps un grand tableau bleu.',
        '?Autour de ' + c.G('lui', 'elle') + ', les visiteurs parlaient à voix basse.',
        'À la fin de la visite, ' + c.P + ' est passé' + c.e + ' par la boutique et a acheté une carte postale.'
      ];
    } },
    { slot: 2, build: function (c) {
      return [
        '§' + c.N + ' avait rendez-vous avec ~FRIEND~ dans un petit café.',
        '?Il y avait une terrasse au soleil, et ' + c.PP + ' ont choisi une table dehors.',
        'La serveuse leur a apporté deux cafés et un grand verre d\'eau.',
        c.PP + ' ont beaucoup parlé de leurs projets et de leurs vacances.',
        '?' + c.F + ' a raconté une histoire drôle, et ' + c.N + ' a beaucoup ri.',
        '?Le temps a passé très vite.',
        'Avant de partir, ' + c.PP + ' ont promis de se revoir bientôt.'
      ];
    } },
    { slot: 2, build: function (c) {
      var t = pick(['les voyages', 'la cuisine italienne', "l'histoire de France", 'les étoiles', 'les chats']);
      return [
        '§' + c.N + ' est entré' + c.e + ' dans la bibliothèque municipale.',
        '?Tout le monde parlait à voix basse.',
        c.P + ' cherchait un livre sur ' + t + '.',
        "?La bibliothécaire l'a aidé" + c.e + ' à trouver le bon rayon.',
        c.N + ' a emprunté deux livres et une revue.',
        '?Puis ' + c.P + " s'est installé" + c.e + ' dans un fauteuil pour lire le premier chapitre.',
        '?Dehors, la pluie commençait à tomber, mais ' + c.P + ' ne l\'a pas remarquée.'
      ];
    } },
    // ---- slot 3 : evening ----
    { slot: 3, build: function (c) {
      var d = pick(DISHES);
      return [
        '§' + c.N + ' a décidé de préparer ' + indef(d) + '.',
        "?Il n'y avait pas grand-chose dans le frigo, mais cela suffisait.",
        c.P + ' a sorti les ingrédients et a mis un tablier.',
        '?La cuisine sentait déjà très bon.',
        'Après ' + pick(['vingt', 'trente', 'quarante']) + ' minutes, le plat était prêt.',
        'Enfin, ' + c.N + ' a goûté le plat, et c\'était délicieux !',
        '?Après le repas, ' + c.P + ' a fait la vaisselle en écoutant de la musique.'
      ];
    } },
    { slot: 3, build: function (c) {
      return [
        '§' + c.N + ' est allé' + c.e + ' au cinéma avec ~FRIEND~.',
        '?La salle était presque pleine.',
        c.PP + ' ont vu un film ' + pick(['comique', "d'aventure", 'policier', "d'animation", 'romantique']) + '.',
        '?' + cap(c.PP) + ' ont partagé un grand sac de pop-corn.',
        '?Le film était long, mais l\'histoire était belle.',
        'En sortant, ' + c.PP + ' ont discuté du film pendant une demi-heure.'
      ];
    } },
    { slot: 3, build: function (c) {
      var r = pick(RELATIVES);
      return [
        '§' + c.N + ' a téléphoné à ' + r.w + '.',
        cap(r.w) + ' habitait loin, dans un petit village.',
        '?On a parlé de tout et de rien pendant presque une heure.',
        cap(r.p) + ' lui a raconté sa semaine, et ' + c.N + ' a écouté avec plaisir.',
        '?' + c.N + ' a promis de venir ' + r.o + ' voir bientôt.',
        "Après l'appel, " + c.N + " s'est senti" + c.e + ' très ' + c.G('heureux', 'heureuse') + '.'
      ];
    } }
  ];

  function storyIntro(c) {
    var G = c.G, j = pick(['samedi', 'dimanche']), job = pick(JOBS);
    var a = pick([
      c.N + ', ' + G('un jeune homme', 'une jeune femme') + ' de ' + num(int(20, 40)) + ' ans, habitait à ' + c.city + '.',
      c.N + ' habitait à ' + c.city + ' depuis quelques années.',
      'À ' + c.city + ', il y avait ' + G('un jeune homme', 'une jeune femme') + " qui s'appelait " + c.N + '.'
    ]);
    var b = pick([
      'Ce ' + j + '-là, ' + c.P + " n'avait rien de prévu.",
      "C'était un " + j + ' ' + pick(['tranquille', 'ordinaire', 'plein de promesses']) + '.',
      'Ce ' + j + '-là, ' + c.P + ' avait enfin du temps libre.'
    ]);
    return [a, b,
      '?Dans la semaine, ' + c.P + ' travaillait comme ' + G(job.m, job.f) + '.',
      "?Aujourd'hui, " + c.P + ' avait envie de profiter de la ville.'];
  }

  function storyOutro(c) {
    var G = c.G;
    return pick([
      ['?' + c.N + ' était fatigué' + c.e + ', mais ' + G('heureux', 'heureuse') + '.', "C'était vraiment une belle journée !"],
      ['Ce jour-là, ' + c.N + ' a compris une chose : les petits moments sont souvent les meilleurs.'],
      ['Au fond, ' + c.P + " n'avait pas besoin de grand-chose pour être " + G('heureux', 'heureuse') + '.'],
      ['?' + c.N + ' a souri.', 'Demain, ' + c.P + ' recommencerait peut-être !'],
      ['Ce soir-là, ' + c.N + " s'est endormi" + c.e + ' avec le sourire.']
    ]);
  }

  var SCENE_RANGE = { 100: [1, 2], 200: [2, 3], 300: [3, 5] };
  var CONNECTORS = ['Ensuite, ', 'Plus tard, ', 'Après cela, ', 'Un peu plus tard, ', 'Puis, '];

  function storyBuilder(target) {
    var c = makeContext();
    var r = SCENE_RANGE[target];
    var n = int(r[0], r[1]);
    var scenes = sample(SCENES, n).sort(function (x, y) { return x.slot - y.slot; });
    var blocks = [storyIntro(c)];
    var conn = shuffle(CONNECTORS), k = 0;
    scenes.forEach(function (s, i) {
      var items = s.build(c);
      var cn = i === 0 ? '' : conn[k++ % conn.length];
      items[0] = items[0].replace('§', cn);
      blocks.push(items);
    });
    blocks.push(storyOutro(c));
    return { tag: 'Histoire', title: 'Une journée à ' + c.city, blocks: blocks, ctx: c };
  }

  // =====================================================================
  //  PRESENTATION  (first person, present tense)
  // =====================================================================
  var HOBBIES = ['lire des romans', 'écouter de la musique', 'faire de la photo', 'cuisiner', 'dessiner',
    'jouer de la guitare', 'regarder des séries', 'faire du vélo', 'jardiner'];
  var LANGS = [["l'anglais", 'à Londres'], ["l'espagnol", 'à Madrid'], ["l'italien", 'à Rome'], ["l'allemand", 'à Berlin']];

  function presentationBuilder(target) {
    var c = makeContext();
    var G = c.G;
    var age = int(19, 45);
    var living = chance(0.65) ? 'family' : 'alone';
    var student = chance(0.4);
    var job = pick(JOBS);
    var sib = makePerson(c.N);
    var hobbies = sample(HOBBIES, 4);

    var s0 = [
      pick(['Bonjour !', 'Salut !', 'Bonjour à tous !']),
      "Je m'appelle " + c.N + '.',
      "J'ai " + num(age) + " ans et j'habite à " + c.city + '.',
      '?Je suis ' + G('français', 'française') + ' et je parle aussi un peu ' + pick(LANGS)[0] + '.'
    ];

    var family;
    if (living === 'alone') {
      family = ["J'habite " + G('seul', 'seule') + ' dans un petit appartement.',
        '?Mes parents habitent dans une autre ville.',
        '?Je leur téléphone tous les dimanches.',
        "?J'ai un chat qui s'appelle " + pick(['Minou', 'Pacha', 'Mimi', 'Filou']) + '.'];
    } else if (sib.g === 'm') {
      var older = chance(0.5);
      family = ["J'habite avec mes parents et mon " + (older ? 'grand' : 'petit') + ' frère, ' + sib.N + '.',
        '?' + sib.N + ' a ' + num(older ? age + int(2, 6) : int(7, 15)) + ' ans.',
        '?Mon père est ' + pick(['cuisinier', 'mécanicien', 'facteur', 'ingénieur']) + ' et ma mère est ' + pick(['médecin', 'infirmière', 'avocate', 'vendeuse']) + '.',
        '?Nous dînons tous ensemble le dimanche.'];
    } else {
      var older2 = chance(0.5);
      family = ['Je vis avec ma mère et ma ' + (older2 ? 'grande' : 'petite') + ' sœur, ' + sib.N + '.',
        '?' + sib.N + ' a ' + num(older2 ? age + int(2, 6) : int(7, 15)) + ' ans.',
        '?Elle adore ' + pick(['dessiner', 'chanter', 'danser', 'lire']) + '.',
        '?Nous dînons tous ensemble le dimanche.'];
    }

    var work;
    if (student) {
      work = ['Je suis ' + G('étudiant', 'étudiante') + ' en ' + pick(['histoire', 'biologie', 'droit', 'informatique', 'médecine']) + '.',
        '?Mes cours commencent à ' + pick(['huit', 'neuf']) + ' heures.',
        "?J'aime beaucoup mes professeurs.",
        '?Après les cours, je révise à la bibliothèque.'];
    } else {
      work = ['Je suis ' + G(job.m, job.f) + '.',
        'Je travaille ' + job.at + '.',
        "?J'aime mon travail parce que " + pick(['chaque journée est différente', 'je rencontre beaucoup de monde', 'mes collègues sont très sympathiques']) + '.'];
    }

    var home = [];
    if (living === 'alone') home.push('Mon appartement est petit, mais il est très lumineux.');
    else home.push('Nous habitons dans ' + pick(['une petite maison avec un jardin', 'un grand appartement près du centre', 'une maison au bord de la rivière']) + '.');
    home.push('?' + c.city + ' est ' + pick(['une ville agréable', 'une belle ville', 'une ville très animée', 'une ville tranquille']) + '.');
    home.push('?Dans mon quartier, il y a ' + pick(['un parc, une boulangerie et un cinéma', 'une école, un marché et une pharmacie', 'un café, une bibliothèque et une piscine']) + '.');
    home.push('?Je connais bien mes voisins.');

    var routine = ['Le matin, je me lève à ' + pick(['six heures et demie', 'sept heures', 'sept heures et quart', 'huit heures']) + '.',
      '?Je prends mon petit-déjeuner avec ' + pick(['un café et du pain', 'du thé et des tartines', "un jus d'orange et des céréales"]) + '.',
      'Puis je prends ' + pick(['le bus', 'le tram', 'le métro']) + ' pour aller ' + (student ? "à l'université" : 'au travail') + '.',
      '?Le soir, je rentre vers ' + pick(['cinq', 'six', 'sept']) + ' heures.',
      '?Après le dîner, je regarde un peu la télévision ou je lis un livre.'];

    var leisure = ["Pendant mon temps libre, j'aime " + hobbies[0] + ' et ' + hobbies[1] + '.',
      '?Mon sport préféré, c\'est ' + pick(['le tennis', 'le football', 'la natation', 'le basket', 'le volley']) + '.',
      '?Le week-end, je ' + pick(['retrouve mes amis au café', 'vais au cinéma', 'me promène au parc', 'fais une longue promenade en forêt', 'rends visite à mes grands-parents']) + '.'];

    var food = ["Mon plat préféré, c'est " + pick(['la ratatouille', 'le couscous', 'la pizza', 'le poulet rôti', "la soupe à l'oignon", 'le gratin']) + '.',
      '?Comme dessert, je prends souvent ' + pick(['une glace', 'une tarte aux pommes', 'un fruit', 'une crème brûlée']) + '.',
      '?Je cuisine souvent le dimanche pour mes amis.'];

    var L = pick(LANGS);
    var langs = ["J'apprends " + L[0] + ' depuis ' + pick(['six mois', 'un an', 'deux ans', 'trois ans']) + '.',
      '?C\'est une belle langue, mais la grammaire est parfois difficile.',
      '?Mon rêve est de voyager ' + L[1] + ' pour la pratiquer.'];

    var friends = ['Mes amis sont très importants pour moi.',
      "?J'ai surtout deux bons amis, " + c.F + ' et ' + pick(NAMES_M.concat(NAMES_F).filter(function (x) { return x !== c.N && x !== c.F; })) + '.',
      '?Nous nous voyons presque tous les week-ends.',
      '?Ensemble, nous ' + pick(['jouons aux cartes', 'allons au restaurant', 'faisons des promenades', 'regardons des films']) + '.',
      "?Ce sont des personnes drôles et gentilles."];

    var seasonPair = pick([['le printemps', 'les fleurs sont partout'], ["l'été", 'les journées sont longues'],
      ["l'automne", 'les couleurs des arbres sont magnifiques'], ["l'hiver", 'la neige rend tout calme']]);
    var season = ['Ma saison préférée, c\'est ' + seasonPair[0] + '.',
      '?Pourquoi ? Parce que ' + seasonPair[1] + '.',
      '?Pendant cette saison, je sors beaucoup plus souvent.'];

    var holidays = ["Pour les vacances, j'aime " + pick(['voyager', 'rester à la maison', 'visiter de nouvelles villes']) + '.',
      "?L'année dernière, je suis allé" + c.e + ' ' + pick(['à la montagne', 'au bord de la mer', 'à la campagne']) + '.',
      "?J'ai pris beaucoup de photos et j'ai mangé de bonnes choses.",
      "?Cette année, j'ai envie de découvrir un nouveau pays."];

    var weekend = ['Le dimanche soir, ' + pick(["je prépare ma semaine", 'je range un peu la maison', 'je lis tranquillement']) + '.',
      '?Je me couche vers ' + pick(['dix', 'onze']) + ' heures.',
      "?J'ai besoin de beaucoup dormir pour être en forme."];

    var end = pick([
      ['Plus tard, je voudrais ' + pick(['voyager dans beaucoup de pays', 'ouvrir mon propre café', 'écrire un livre', 'apprendre à jouer du piano']) + '.',
        'Voilà, vous savez presque tout sur moi !',
        '?Et vous, comment vous appelez-vous ?'],
      ['Voilà un petit résumé de ma vie.', 'Enchanté' + c.e + ' de faire votre connaissance !', '?À bientôt !']
    ]);

    var ALL = [family, work, home, routine, leisure, food, langs, friends, season, holidays, weekend];
    var middle = shuffle(ALL);
    // keep a natural order: whichever middle blocks are chosen, family/work/home come first
    var rank = function (b) { return ALL.indexOf(b); };
    var maxMid = target === 100 ? 3 : target === 200 ? 6 : 11;
    var minMid = target === 100 ? 1 : target === 200 ? 3 : 7;
    var chosen = middle.slice(0, int(minMid, maxMid)).sort(function (a, b) { return rank(a) - rank(b); });

    return { tag: 'Présentation', title: 'Je m\'appelle ' + c.N, blocks: [s0].concat(chosen, [end]), ctx: c };
  }

  // =====================================================================
  //  FACTS  (true statements, linked with connectors)
  // =====================================================================
  var TOPICS = [
    { about: 'la France', of: 'de la France', facts: [
      'La capitale de la France est Paris.',
      'La tour Eiffel mesure plus de trois cents mètres de haut.',
      "La tour Eiffel a été construite en 1889 pour l'Exposition universelle.",
      'Le drapeau français est bleu, blanc et rouge.',
      'La fête nationale française a lieu le quatorze juillet.',
      "Le Louvre, à Paris, est l'un des musées les plus visités du monde.",
      'Le Mont-Blanc est le plus haut sommet des Alpes.',
      'Plus de soixante millions de personnes vivent en France.',
      'Le Tour de France est une grande course de vélo qui a lieu chaque été.',
      'La France produit des centaines de fromages différents.',
      'La Seine traverse la ville de Paris.',
      'Chaque année, des millions de touristes visitent la France.'
    ] },
    { about: 'les animaux', of: 'des animaux', facts: [
      'Le chat dort souvent entre douze et seize heures par jour.',
      'La baleine bleue est le plus grand animal du monde.',
      'Les abeilles fabriquent du miel avec le nectar des fleurs.',
      "Le guépard est l'animal terrestre le plus rapide du monde.",
      'Le cou de la girafe est très long, mais il compte sept vertèbres, comme le nôtre.',
      'La pieuvre a trois cœurs.',
      'Les dauphins communiquent avec des sifflements et des clics.',
      "L'éléphant est le plus grand animal terrestre.",
      'Les chauves-souris sont les seuls mammifères capables de voler.',
      "Le chien a un odorat beaucoup plus développé que celui de l'homme.",
      'Un colibri bat des ailes des dizaines de fois par seconde.'
    ] },
    { about: 'le corps humain', of: 'du corps humain', facts: [
      'Un adulte a deux cent six os.',
      'Le cœur bat environ cent mille fois par jour.',
      'Le cerveau contrôle presque toutes nos actions.',
      'La peau est le plus grand organe du corps.',
      "Nous avons cinq sens : la vue, l'ouïe, l'odorat, le goût et le toucher.",
      "Le corps humain est composé en grande partie d'eau.",
      "Les poumons nous permettent de respirer l'oxygène de l'air.",
      "Le plus petit os du corps se trouve dans l'oreille.",
      'Un adulte a besoin de sept à neuf heures de sommeil par nuit.',
      'Les dents sont les parties les plus dures du corps.'
    ] },
    { about: "l'espace", of: "de l'espace", facts: [
      'Le Soleil est une étoile.',
      'La Terre tourne autour du Soleil en un an.',
      'La Lune tourne autour de la Terre.',
      'La planète Mars est surnommée la planète rouge.',
      'La planète Jupiter est la plus grande planète du système solaire.',
      'Le système solaire compte huit planètes.',
      'La lumière du Soleil met environ huit minutes à arriver sur la Terre.',
      'La planète Saturne est entourée de beaux anneaux.',
      "Le premier homme à marcher sur la Lune s'appelait Neil Armstrong.",
      "Sur la Lune, il n'y a pas d'air pour respirer."
    ] },
    { about: 'la nature', of: 'de la nature', facts: [
      "L'eau couvre environ soixante-dix pour cent de la surface de la Terre.",
      "L'Amazonie est la plus grande forêt tropicale du monde.",
      "Les arbres produisent de l'oxygène et absorbent le gaz carbonique.",
      'Le Sahara est le plus grand désert chaud du monde.',
      "L'océan Pacifique est le plus grand océan de la planète.",
      'Un arc-en-ciel apparaît quand le soleil brille à travers des gouttes de pluie.',
      'La pluie se forme dans les nuages.',
      'Le Nil et l\'Amazone font partie des plus longs fleuves du monde.',
      "La lumière de l'éclair arrive avant le bruit du tonnerre.",
      'Les volcans crachent de la lave quand ils entrent en éruption.'
    ] },
    { about: 'la nourriture', of: 'de la nourriture', facts: [
      'Le miel ne se périme presque jamais.',
      "Le café vient d'un arbuste qu'on appelle le caféier.",
      'Le chocolat est fabriqué à partir des fèves de cacao.',
      'Les tomates sont des fruits, mais on les mange comme des légumes.',
      'Le fromage, le beurre et le yaourt sont fabriqués avec du lait.',
      'Les carottes contiennent beaucoup de vitamine A.',
      "Le riz est l'aliment de base de millions de personnes dans le monde.",
      "Le pain est l'un des plus anciens aliments préparés par les humains.",
      "Les pommes flottent sur l'eau parce qu'elles contiennent beaucoup d'air.",
      "La vanille est une épice qui vient d'une fleur."
    ] },
    { about: 'le calendrier', of: 'du calendrier', facts: [
      'Une semaine compte sept jours.',
      'Une année compte douze mois.',
      "Février est le mois le plus court de l'année.",
      'Une année bissextile compte trois cent soixante-six jours.',
      'Un jour compte vingt-quatre heures.',
      "Il y a quatre saisons : le printemps, l'été, l'automne et l'hiver.",
      'Une heure compte soixante minutes.',
      'Un siècle compte cent ans.',
      "Les mois de juillet et d'août ont chacun trente et un jours.",
      'En général, une année bissextile revient tous les quatre ans.'
    ] },
    { about: 'la langue française', of: 'de la langue française', facts: [
      "L'alphabet français compte vingt-six lettres.",
      'Le français est une langue romane qui vient du latin.',
      'Plus de trois cents millions de personnes parlent français dans le monde.',
      "Le français est l'une des langues officielles de l'ONU.",
      'Au Canada, le français est une langue officielle.',
      'Beaucoup de mots anglais, comme « restaurant » ou « ballet », viennent du français.',
      'En français, les noms ont un genre : masculin ou féminin.',
      "Les accents changent parfois le sens ou la prononciation d'un mot.",
      'Le français est parlé sur tous les continents.'
    ] },
    { about: 'le sport', of: 'du sport', facts: [
      'Le football est le sport le plus populaire du monde.',
      "Les Jeux olympiques d'été ont lieu tous les quatre ans.",
      "La ville de Paris a accueilli les Jeux olympiques en 1900, en 1924 et en 2024.",
      'Une équipe de football compte onze joueurs sur le terrain.',
      'Au basket, chaque équipe a cinq joueurs sur le terrain.',
      'Le marathon mesure un peu plus de quarante-deux kilomètres.',
      'Le tournoi de Roland-Garros a lieu chaque année à Paris.',
      'La natation est un sport complet qui fait travailler tout le corps.'
    ] }
  ];

  var FACT_INTRO = [
    function (t) { return 'Voici quelques faits intéressants sur ' + t.about + '.'; },
    function (t) { return "Aujourd'hui, nous parlons " + t.of + '.'; },
    function (t) { return 'Que sais-tu sur ' + t.about + ' ? Voici quelques faits.'; }
  ];
  var FACT_NEXT = [
    function (t) { return 'Parlons maintenant ' + t.of + '.'; },
    function (t) { return 'Passons à un autre sujet : ' + t.about + '.'; },
    function (t) { return 'Voyons maintenant quelques faits sur ' + t.about + '.'; }
  ];
  var FACT_END = [
    'Voilà quelques faits intéressants !',
    'Il y a encore tant de choses à découvrir.',
    'Et toi, quel fait préfères-tu ?',
    'Lire en français, c\'est aussi apprendre sur le monde !'
  ];
  var FACT_LINKS = ['De plus, ', 'En outre, ', 'Par ailleurs, '];

  var TOPIC_RANGE = { 100: [1, 2], 200: [2, 3], 300: [3, 4] };

  function factsBuilder(target) {
    var r = TOPIC_RANGE[target];
    var topics = sample(TOPICS, int(r[0], r[1]));
    var blocks = [];
    topics.forEach(function (t, i) {
      var head = (i === 0 ? pick(FACT_INTRO) : pick(FACT_NEXT))(t);
      var items = [head];
      shuffle(t.facts).forEach(function (f, k) {
        var s = f;
        if (k > 0 && chance(0.3)) s = pick(FACT_LINKS) + lower(f);
        else if (k > 0 && chance(0.1)) s = 'Il est intéressant de noter ' + que(f);
        items.push(k < 2 ? s : '?' + s);
      });
      blocks.push(items);
    });
    blocks.push([pick(FACT_END)]);
    var names = topics.map(function (t) { return t.about; });
    var title = names.length === 1 ? names[0] : names.slice(0, -1).join(', ') + ' et ' + names[names.length - 1];
    return { tag: 'Faits', title: cap(title), blocks: blocks, ctx: null };
  }

  // =====================================================================
  //  Assembly: choose optional sentences to land on the word target
  // =====================================================================
  function approxWords(s) {
    return countWords(s.replace(/^[?§]/, '').replace('~FRIEND~', 'son ami Xx'));
  }

  function render(chosen, ctx) {
    var friendSeen = false;
    var out = chosen.map(function (s) {
      s = s.replace(/^\?/, '');
      if (ctx) {
        s = s.replace(/~FRIEND~/g, function () {
          if (!friendSeen) {
            friendSeen = true;
            return ctx.FG('son ami ', 'son amie ') + ctx.F;
          }
          return ctx.F;
        });
      }
      return cap(s.trim());
    });
    return out.join(' ').replace(/\s{2,}/g, ' ');
  }

  // Returns {text, words, ok}. `ok` = inside the ±7% window.
  function fitOnce(spec, target) {
    var lo = Math.round(target * 0.93), hi = Math.round(target * 1.07);
    var items = [];       // {s, opt, on}
    spec.blocks.forEach(function (b) {
      b.forEach(function (s) { items.push({ s: s, opt: s.charAt(0) === '?', on: s.charAt(0) !== '?', w: approxWords(s) }); });
    });
    var total = 0;
    items.forEach(function (it) { if (it.on) total += it.w; });
    if (total > hi) return { ok: false, words: total, text: '' };
    var opts = shuffle(items.filter(function (it) { return it.opt; }));
    for (var i = 0; i < opts.length && total < target; i++) {
      if (total + opts[i].w <= hi) { opts[i].on = true; total += opts[i].w; }
    }
    var text = render(items.filter(function (it) { return it.on; }).map(function (it) { return it.s; }), spec.ctx);
    var words = countWords(text);
    return { ok: words >= lo && words <= hi, words: words, text: text };
  }

  var BUILDERS = { story: storyBuilder, presentation: presentationBuilder, facts: factsBuilder };
  var GENRES = ['story', 'presentation', 'facts'];

  // generate({length: 100|200|300, genre: 'story'|'presentation'|'facts'|'any'})
  function generate(opts) {
    opts = opts || {};
    var target = opts.length === 200 ? 200 : opts.length === 300 ? 300 : 100;
    var genre = BUILDERS[opts.genre] ? opts.genre : pick(GENRES);
    var best = null;
    for (var tries = 0; tries < 400; tries++) {
      var spec = BUILDERS[genre](target);
      var res = fitOnce(spec, target);
      if (res.text && (!best || Math.abs(res.words - target) < Math.abs(best.words - target))) {
        best = { tag: spec.tag, title: spec.title, text: res.text, words: res.words, genre: genre, target: target };
      }
      if (res.ok) break;
    }
    return best;
  }

  return { generate: generate, setRandom: setRandom, countWords: countWords, GENRES: GENRES };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = ParaGen;
