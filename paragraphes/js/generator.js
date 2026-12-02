// Dynamic French paragraph generator (with an English twin of every text).
//
// Nothing here is a stored paragraph. Every text is assembled on the fly from
// small grammar-aware pieces: names with gender, nouns with articles
// (le/la/l'/les, au/à la/aux, du/de la/des), participles that agree with the
// subject, and sentence banks that are picked, ordered and filled at random.
// Every French sentence is written together with its English version, so the
// "FR ⇄ EN" button shows an exact translation instead of a machine guess.
// Three kinds of text, each at 100 / 200 / 300 words:
//   story        — a day told in the past (imparfait + passé composé)
//   presentation — "Bonjour, je m'appelle ..." in the present tense
//   facts        — true statements about a few topics, linked with connectors
//
// Item syntax inside the sentence banks — S(fr, en):
//   fr starting with "?"  optional sentence (added/dropped to hit the word target)
//   "§" at the start      first sentence of a story scene (gets a connector like "Ensuite, ")
//   "~FRIEND~"            first mention becomes "son ami Hugo" / "his friend Hugo", later ones just "Hugo"
// The word target counts the French text.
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
  // Nouns are arrays starting [gender, word]: gender is 'm', 'f' or 'p' (plural).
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

  // A sentence in both languages. A leading "?" on the French marks it optional.
  function S(fr, en) { return { fr: fr, en: en }; }
  // Picks one [fr, en, ...] row from a list.
  var pickP = pick;

  var NAMES_F = ['Léa', 'Chloé', 'Inès', 'Sophie', 'Manon', 'Clara', 'Emma', 'Lucie', 'Julie', 'Marie', 'Alice', 'Jade'];
  var NAMES_M = ['Lucas', 'Hugo', 'Louis', 'Thomas', 'Paul', 'Antoine', 'Mathieu', 'Nicolas', 'Julien', 'Maxime', 'Arthur', 'Théo'];
  var CITIES = ['Lyon', 'Nantes', 'Bordeaux', 'Toulouse', 'Lille', 'Strasbourg', 'Marseille', 'Nice', 'Rennes', 'Montpellier', 'Dijon', 'Grenoble'];

  var JOBS = [
    { m: 'infirmier', f: 'infirmière', en: 'nurse', at: 'dans un grand hôpital', atEn: 'in a large hospital' },
    { m: 'boulanger', f: 'boulangère', en: 'baker', at: 'dans une petite boulangerie', atEn: 'in a small bakery' },
    { m: 'cuisinier', f: 'cuisinière', en: 'cook', at: 'dans un restaurant du centre-ville', atEn: 'in a restaurant downtown' },
    { m: 'pharmacien', f: 'pharmacienne', en: 'pharmacist', at: 'dans une pharmacie près de la gare', atEn: 'in a pharmacy near the station' },
    { m: 'journaliste', f: 'journaliste', en: 'journalist', at: 'dans un journal local', atEn: 'for a local newspaper' },
    { m: 'libraire', f: 'libraire', en: 'bookseller', at: 'dans une librairie du centre', atEn: 'in a bookstore in the center' },
    { m: 'dentiste', f: 'dentiste', en: 'dentist', at: 'dans un cabinet près du parc', atEn: 'in a dental office near the park' }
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
      he: p.g === 'f' ? 'she' : 'he',     // English pronouns
      him: p.g === 'f' ? 'her' : 'him',
      his: p.g === 'f' ? 'her' : 'his',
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
  // [gender, fr, en with a/an, en with the]
  var PAINS = [
    ['f', 'baguette', 'a baguette', 'the baguette'],
    ['m', 'croissant', 'a croissant', 'the croissant'],
    ['m', 'pain au chocolat', 'a chocolate croissant', 'the chocolate croissant'],
    ['f', 'brioche', 'a brioche', 'the brioche'],
    ['m', 'chausson aux pommes', 'an apple turnover', 'the apple turnover'],
    ['m', 'pain aux céréales', 'a loaf of multigrain bread', 'the multigrain bread']
  ];
  // [gender, fr, en, en quantity]
  var FRUITS = [
    ['p', 'fraises', 'strawberries', 'a kilo of strawberries'], ['p', 'pommes', 'apples', 'a kilo of apples'],
    ['p', 'poires', 'pears', 'a kilo of pears'], ['p', 'tomates', 'tomatoes', 'a kilo of tomatoes'],
    ['p', 'carottes', 'carrots', 'a kilo of carrots'], ['p', 'cerises', 'cherries', 'a kilo of cherries'],
    ['p', 'oranges', 'oranges', 'a kilo of oranges'], ['m', 'melon', 'melon', 'a melon']
  ];
  // [gender, fr, en with a/an]
  var DISHES = [
    ['f', 'soupe de légumes', 'vegetable soup'], ['f', 'omelette aux champignons', 'a mushroom omelet'],
    ['m', 'gratin de pommes de terre', 'potato gratin'], ['f', 'salade de tomates', 'tomato salad'],
    ['m', 'poulet rôti', 'roast chicken'], ['f', 'quiche lorraine', 'a quiche Lorraine']
  ];
  // w = French phrase, o = French object pronoun, p = French subject pronoun,
  // en = English noun, pe = English subject pronoun, poss = English possessive
  var RELATIVES = [
    { w: 'sa grand-mère', o: 'la', p: 'elle', en: 'grandmother', pe: 'she', poss: 'her' },
    { w: 'son grand-père', o: 'le', p: 'il', en: 'grandfather', pe: 'he', poss: 'his' },
    { w: 'sa sœur', o: 'la', p: 'elle', en: 'sister', pe: 'she', poss: 'her' },
    { w: 'son frère', o: 'le', p: 'il', en: 'brother', pe: 'he', poss: 'his' },
    { w: 'sa mère', o: 'la', p: 'elle', en: 'mother', pe: 'she', poss: 'her' },
    { w: 'son père', o: 'le', p: 'il', en: 'father', pe: 'he', poss: 'his' }
  ];
  var DURATIONS = [['vingt minutes', 'twenty minutes'], ['trente minutes', 'thirty minutes'],
    ['quarante minutes', 'forty minutes'], ['une heure', 'an hour']];
  var PRICES = [['cinq euros', 'five euros'], ['six euros', 'six euros'], ['sept euros', 'seven euros'], ['huit euros', 'eight euros']];

  var SCENES = [
    // ---- slot 0 : morning ----
    { slot: 0, build: function (c) {
      var a = sample(PAINS, 2);
      return [
        S('§' + c.N + ' est allé' + c.e + ' à la boulangerie au coin de la rue.',
          '§' + c.N + ' went to the bakery on the corner.'),
        S('?Le soleil se levait doucement sur la ville.', '?The sun was slowly rising over the city.'),
        S('?Il y avait déjà un peu de monde devant le magasin.', '?There were already a few people in front of the shop.'),
        S("?L'odeur du pain chaud flottait dans l'air.", '?The smell of warm bread was in the air.'),
        S(c.N + ' a acheté ' + indef(a[0]) + ' et ' + indef(a[1]) + '.',
          c.N + ' bought ' + a[0][2] + ' and ' + a[1][2] + '.'),
        S('?La boulangère lui a souri et lui a dit : « Bonne journée ! »',
          '?The baker smiled at ' + c.him + ' and said, “Have a nice day!”'),
        S('Puis ' + c.P + ' a mangé ' + def(a[0]) + " sur un banc, devant l'église.",
          'Then ' + c.he + ' ate ' + a[0][3] + ' on a bench in front of the church.'),
        S('?' + c.N + ' était de très bonne humeur.', '?' + c.N + ' was in a very good mood.')
      ];
    } },
    { slot: 0, build: function (c) {
      var d = pickP(DURATIONS);
      return [
        S('§' + c.N + ' a mis ses baskets et est parti' + c.e + ' courir au bord de la rivière.',
          '§' + c.N + ' put on ' + c.his + ' sneakers and went for a run along the river.'),
        S("?L'air du matin était frais et le ciel était clair.", '?The morning air was cool and the sky was clear.'),
        S('?Quelques personnes se promenaient déjà avec leur chien.', '?A few people were already out walking their dogs.'),
        S('Pendant ' + d[0] + ', ' + c.P + " a couru sans s'arrêter.", 'For ' + d[1] + ', ' + c.he + ' ran without stopping.'),
        S('?' + c.N + ' écoutait de la musique dans ses écouteurs.', '?' + c.N + ' was listening to music on ' + c.his + ' headphones.'),
        S('?Un autre coureur lui a fait un petit signe de la main.', '?Another runner gave ' + c.him + ' a little wave.'),
        S('En rentrant, ' + c.P + " a bu un grand verre d'eau et s'est senti" + c.e + ' en pleine forme.',
          'On the way home, ' + c.he + ' drank a big glass of water and felt great.')
      ];
    } },
    // ---- slot 1 : late morning ----
    { slot: 1, build: function (c) {
      var f = sample(FRUITS, 3), pr = pickP(PRICES);
      return [
        S('§' + c.N + ' est allé' + c.e + ' au marché du quartier.', '§' + c.N + ' went to the neighborhood market.'),
        S('?Il y avait beaucoup de monde, et les marchands criaient leurs prix avec bonne humeur.',
          '?It was crowded, and the vendors were cheerfully calling out their prices.'),
        S(c.P + ' voulait acheter des fruits et des légumes pour la semaine.',
          c.he + ' wanted to buy fruit and vegetables for the week.'),
        S('?Devant un grand étal, ' + c.P + " s'est arrêté" + c.e + ' pour regarder les couleurs.',
          '?In front of a big stall, ' + c.he + ' stopped to look at the colors.'),
        S('Le marchand lui a montré ' + def(f[0]) + ' de la région.',
          'The vendor showed ' + c.him + ' the local ' + f[0][2] + '.'),
        S(c.N + ' a acheté ' + qty(f[1]) + ' et ' + qty(f[2]) + '.', c.N + ' bought ' + f[1][3] + ' and ' + f[2][3] + '.'),
        S('?Le marchand lui a donné un petit sac en papier.', '?The vendor gave ' + c.him + ' a small paper bag.'),
        S(c.P + ' a payé ' + pr[0] + ' et a remercié le marchand.', c.he + ' paid ' + pr[1] + ' and thanked the vendor.'),
        S('?Avant de partir, ' + c.P + ' a aussi acheté un bouquet de fleurs.',
          '?Before leaving, ' + c.he + ' also bought a bunch of flowers.')
      ];
    } },
    { slot: 1, build: function (c) {
      var w = pickP([['Il faisait beau et le ciel était bleu.', 'The weather was nice and the sky was blue.'],
        ['Le soleil brillait et il faisait doux.', 'The sun was shining and it was mild.'],
        ['Il y avait un peu de vent, mais il faisait bon.', 'It was a little windy, but pleasant.']]);
      return [
        S('§' + c.N + ' a décidé de faire une promenade au parc.', '§' + c.N + ' decided to go for a walk in the park.'),
        S(w[0], w[1]),
        S('?Des enfants jouaient au ballon près de la fontaine.', '?Children were playing ball near the fountain.'),
        S('?Un vieux monsieur donnait du pain aux canards.', '?An old man was feeding bread to the ducks.'),
        S(c.N + " s'est assis" + c.G('', 'e') + ' sur un banc, sous un grand arbre.',
          c.N + ' sat down on a bench under a big tree.'),
        S('?' + c.P + ' a lu quelques pages de son livre.', '?' + c.he + ' read a few pages of ' + c.his + ' book.'),
        S('?Un petit chien est venu jouer avec ' + c.G('lui', 'elle') + '.', '?A little dog came to play with ' + c.him + '.'),
        S('Quand le soleil a commencé à descendre, ' + c.N + ' a quitté le parc avec le sourire.',
          'When the sun began to go down, ' + c.N + ' left the park with a smile.')
      ];
    } },
    // ---- slot 2 : afternoon ----
    { slot: 2, build: function (c) {
      var t = pickP([['la peinture moderne', 'modern painting'], ["l'histoire de la ville", 'the history of the city'],
        ['la photographie', 'photography'], ['les voitures anciennes', 'old cars'], ['la vie des insectes', 'the life of insects']]);
      return [
        S("§" + c.N + " a passé l'après-midi au musée.", '§' + c.N + ' spent the afternoon at the museum.'),
        S('Il y avait une exposition sur ' + t[0] + '.', 'There was an exhibition on ' + t[1] + '.'),
        S("?" + c.N + " a acheté son billet à l'entrée.", '?' + c.N + ' bought ' + c.his + ' ticket at the entrance.'),
        S('?Les salles étaient calmes et très grandes.', '?The rooms were quiet and very large.'),
        S('?Un guide expliquait chaque œuvre avec passion.', '?A guide was explaining each work with passion.'),
        S(c.P + ' a regardé longtemps un grand tableau bleu.', c.he + ' looked at a large blue painting for a long time.'),
        S('?Autour de ' + c.G('lui', 'elle') + ', les visiteurs parlaient à voix basse.',
          '?Around ' + c.him + ', the visitors were speaking quietly.'),
        S('À la fin de la visite, ' + c.P + ' est passé' + c.e + ' par la boutique et a acheté une carte postale.',
          'At the end of the visit, ' + c.he + ' stopped by the gift shop and bought a postcard.')
      ];
    } },
    { slot: 2, build: function (c) {
      return [
        S('§' + c.N + ' avait rendez-vous avec ~FRIEND~ dans un petit café.', '§' + c.N + ' was meeting ~FRIEND~ at a small café.'),
        S('?Il y avait une terrasse au soleil, et ' + c.PP + ' ont choisi une table dehors.',
          '?There was a sunny terrace, and they chose a table outside.'),
        S("La serveuse leur a apporté deux cafés et un grand verre d'eau.",
          'The waitress brought them two coffees and a large glass of water.'),
        S(cap(c.PP) + ' ont beaucoup parlé de leurs projets et de leurs vacances.',
          'They talked a lot about their plans and their vacations.'),
        S('?' + c.F + ' a raconté une histoire drôle, et ' + c.N + ' a beaucoup ri.',
          '?' + c.F + ' told a funny story, and ' + c.N + ' laughed a lot.'),
        S('?Le temps a passé très vite.', '?Time passed very quickly.'),
        S('Avant de partir, ' + c.PP + ' ont promis de se revoir bientôt.', 'Before leaving, they promised to see each other again soon.')
      ];
    } },
    { slot: 2, build: function (c) {
      var t = pickP([['les voyages', 'travel'], ['la cuisine italienne', 'Italian cooking'], ["l'histoire de France", 'French history'],
        ['les étoiles', 'the stars'], ['les chats', 'cats']]);
      return [
        S('§' + c.N + ' est entré' + c.e + ' dans la bibliothèque municipale.', '§' + c.N + ' walked into the public library.'),
        S('?Tout le monde parlait à voix basse.', '?Everyone was speaking quietly.'),
        S(c.P + ' cherchait un livre sur ' + t[0] + '.', c.he + ' was looking for a book about ' + t[1] + '.'),
        S("?La bibliothécaire l'a aidé" + c.e + ' à trouver le bon rayon.', '?The librarian helped ' + c.him + ' find the right shelf.'),
        S(c.N + ' a emprunté deux livres et une revue.', c.N + ' borrowed two books and a magazine.'),
        S('?Puis ' + c.P + " s'est installé" + c.e + ' dans un fauteuil pour lire le premier chapitre.',
          '?Then ' + c.he + ' settled into an armchair to read the first chapter.'),
        S("?Dehors, la pluie commençait à tomber, mais " + c.P + " ne l'a pas remarquée.",
          '?Outside, it was starting to rain, but ' + c.he + " didn't notice.")
      ];
    } },
    // ---- slot 3 : evening ----
    { slot: 3, build: function (c) {
      var d = pickP(DISHES), t = pickP([['vingt', 'twenty'], ['trente', 'thirty'], ['quarante', 'forty']]);
      return [
        S('§' + c.N + ' a décidé de préparer ' + indef(d) + '.', '§' + c.N + ' decided to make ' + d[2] + '.'),
        S("?Il n'y avait pas grand-chose dans le frigo, mais cela suffisait.", "?There wasn't much in the fridge, but it was enough."),
        S(c.P + ' a sorti les ingrédients et a mis un tablier.', c.he + ' took out the ingredients and put on an apron.'),
        S('?La cuisine sentait déjà très bon.', '?The kitchen already smelled wonderful.'),
        S('Après ' + t[0] + ' minutes, le plat était prêt.', 'After ' + t[1] + ' minutes, the dish was ready.'),
        S('Enfin, ' + c.N + " a goûté le plat, et c'était délicieux !", 'Finally, ' + c.N + ' tasted the dish, and it was delicious!'),
        S('?Après le repas, ' + c.P + ' a fait la vaisselle en écoutant de la musique.',
          '?After the meal, ' + c.he + ' did the dishes while listening to music.')
      ];
    } },
    { slot: 3, build: function (c) {
      var f = pickP([['comique', 'a funny movie'], ["d'aventure", 'an adventure movie'], ['policier', 'a detective movie'],
        ["d'animation", 'an animated movie'], ['romantique', 'a romantic movie']]);
      return [
        S('§' + c.N + ' est allé' + c.e + ' au cinéma avec ~FRIEND~.', '§' + c.N + ' went to the movies with ~FRIEND~.'),
        S('?La salle était presque pleine.', '?The theater was almost full.'),
        S(cap(c.PP) + ' ont vu un film ' + f[0] + '.', 'They watched ' + f[1] + '.'),
        S('?' + cap(c.PP) + ' ont partagé un grand sac de pop-corn.', '?They shared a big bag of popcorn.'),
        S("?Le film était long, mais l'histoire était belle.", '?The movie was long, but the story was beautiful.'),
        S('En sortant, ' + c.PP + ' ont discuté du film pendant une demi-heure.', 'On the way out, they talked about the movie for half an hour.')
      ];
    } },
    { slot: 3, build: function (c) {
      var r = pick(RELATIVES);
      return [
        S('§' + c.N + ' a téléphoné à ' + r.w + '.', '§' + c.N + ' called ' + c.his + ' ' + r.en + '.'),
        S(cap(r.w) + ' habitait loin, dans un petit village.', cap(c.his) + ' ' + r.en + ' lived far away, in a small village.'),
        S('?On a parlé de tout et de rien pendant presque une heure.', '?They talked about everything and nothing for almost an hour.'),
        S(cap(r.p) + ' lui a raconté sa semaine, et ' + c.N + ' a écouté avec plaisir.',
          cap(r.pe) + ' told ' + c.him + ' about ' + r.poss + ' week, and ' + c.N + ' listened happily.'),
        S('?' + c.N + ' a promis de venir ' + r.o + ' voir bientôt.', '?' + c.N + ' promised to come and see ' + (r.pe === 'she' ? 'her' : 'him') + ' soon.'),
        S("Après l'appel, " + c.N + " s'est senti" + c.e + ' très ' + c.G('heureux', 'heureuse') + '.',
          'After the call, ' + c.N + ' felt very happy.')
      ];
    } }
  ];

  function storyIntro(c) {
    var G = c.G, j = pickP([['samedi', 'Saturday'], ['dimanche', 'Sunday']]), job = pick(JOBS);
    var age = int(20, 40);
    var a = pickP([
      S(c.N + ', ' + G('un jeune homme', 'une jeune femme') + ' de ' + num(age) + ' ans, habitait à ' + c.city + '.',
        c.N + ', a ' + age + '-year-old ' + G('young man', 'young woman') + ', lived in ' + c.city + '.'),
      S(c.N + ' habitait à ' + c.city + ' depuis quelques années.', c.N + ' had lived in ' + c.city + ' for a few years.'),
      S('À ' + c.city + ', il y avait ' + G('un jeune homme', 'une jeune femme') + " qui s'appelait " + c.N + '.',
        'In ' + c.city + ', there was a young ' + G('man', 'woman') + ' named ' + c.N + '.')
    ]);
    var adj = pickP([['tranquille', function (d) { return 'a quiet ' + d; }],
      ['ordinaire', function (d) { return 'an ordinary ' + d; }],
      ['plein de promesses', function (d) { return 'a ' + d + ' full of promise'; }]]);
    var b = pickP([
      S('Ce ' + j[0] + '-là, ' + c.P + " n'avait rien de prévu.", 'That ' + j[1] + ', ' + c.he + ' had nothing planned.'),
      S("C'était un " + j[0] + ' ' + adj[0] + '.', 'It was ' + adj[1](j[1]) + '.'),
      S('Ce ' + j[0] + '-là, ' + c.P + ' avait enfin du temps libre.', 'That ' + j[1] + ', ' + c.he + ' finally had some free time.')
    ]);
    return [a, b,
      S('?Dans la semaine, ' + c.P + ' travaillait comme ' + G(job.m, job.f) + '.', '?During the week, ' + c.he + ' worked as a ' + job.en + '.'),
      S("?Aujourd'hui, " + c.P + ' avait envie de profiter de la ville.', '?Today, ' + c.he + ' felt like enjoying the city.')];
  }

  function storyOutro(c) {
    var G = c.G;
    return pick([
      [S('?' + c.N + ' était fatigué' + c.e + ', mais ' + G('heureux', 'heureuse') + '.', '?' + c.N + ' was tired but happy.'),
        S("C'était vraiment une belle journée !", 'It was truly a beautiful day!')],
      [S('Ce jour-là, ' + c.N + ' a compris une chose : les petits moments sont souvent les meilleurs.',
        'That day, ' + c.N + ' understood one thing: the little moments are often the best.')],
      [S('Au fond, ' + c.P + " n'avait pas besoin de grand-chose pour être " + G('heureux', 'heureuse') + '.',
        'Deep down, ' + c.he + " didn't need much to be happy.")],
      [S('?' + c.N + ' a souri.', '?' + c.N + ' smiled.'),
        S('Demain, ' + c.P + ' recommencerait peut-être !', 'Tomorrow, ' + c.he + ' might do it all again!')],
      [S('Ce soir-là, ' + c.N + " s'est endormi" + c.e + ' avec le sourire.', 'That night, ' + c.N + ' fell asleep with a smile.')]
    ]);
  }

  var SCENE_RANGE = { 100: [1, 2], 200: [2, 3], 300: [3, 5] };
  var CONNECTORS = [['Ensuite, ', 'Then, '], ['Plus tard, ', 'Later, '], ['Après cela, ', 'After that, '],
    ['Un peu plus tard, ', 'A little later, '], ['Puis, ', 'Next, ']];

  function storyBuilder(target) {
    var c = makeContext();
    var r = SCENE_RANGE[target];
    var n = int(r[0], r[1]);
    var scenes = sample(SCENES, n).sort(function (x, y) { return x.slot - y.slot; });
    var blocks = [storyIntro(c)];
    var conn = shuffle(CONNECTORS), k = 0;
    scenes.forEach(function (s, i) {
      var items = s.build(c);
      var cn = i === 0 ? ['', ''] : conn[k++ % conn.length];
      items[0] = S(items[0].fr.replace('§', cn[0]), items[0].en.replace('§', cn[1]));
      blocks.push(items);
    });
    blocks.push(storyOutro(c));
    return { tag: 'Histoire', title: 'Une journée à ' + c.city, titleEn: 'A day in ' + c.city, blocks: blocks, ctx: c };
  }

  // =====================================================================
  //  PRESENTATION  (first person, present tense)
  // =====================================================================
  var HOBBIES = [['lire des romans', 'reading novels'], ['écouter de la musique', 'listening to music'],
    ['faire de la photo', 'taking photos'], ['cuisiner', 'cooking'], ['dessiner', 'drawing'],
    ['jouer de la guitare', 'playing the guitar'], ['regarder des séries', 'watching series'],
    ['faire du vélo', 'cycling'], ['jardiner', 'gardening']];
  // [French language, English language, French destination, English destination]
  var LANGS = [["l'anglais", 'English', 'à Londres', 'London'], ["l'espagnol", 'Spanish', 'à Madrid', 'Madrid'],
    ["l'italien", 'Italian', 'à Rome', 'Rome'], ["l'allemand", 'German', 'à Berlin', 'Berlin']];

  function presentationBuilder(target) {
    var c = makeContext();
    var G = c.G;
    var age = int(19, 45);
    var living = chance(0.65) ? 'family' : 'alone';
    var student = chance(0.4);
    var job = pick(JOBS);
    var sib = makePerson(c.N);
    var hobbies = sample(HOBBIES, 4);
    var spoken = pick(LANGS);

    var s0 = [
      pickP([S('Bonjour !', 'Hello!'), S('Salut !', 'Hi!'), S('Bonjour à tous !', 'Hello, everyone!')]),
      S("Je m'appelle " + c.N + '.', 'My name is ' + c.N + '.'),
      S("J'ai " + num(age) + " ans et j'habite à " + c.city + '.', 'I am ' + age + ' years old and I live in ' + c.city + '.'),
      S('?Je suis ' + G('français', 'française') + ' et je parle aussi un peu ' + spoken[0] + '.',
        '?I am French and I also speak a little ' + spoken[1] + '.')
    ];

    var family;
    if (living === 'alone') {
      var cat = pick(['Minou', 'Pacha', 'Mimi', 'Filou']);
      family = [S("J'habite " + G('seul', 'seule') + ' dans un petit appartement.', 'I live alone in a small apartment.'),
        S('?Mes parents habitent dans une autre ville.', '?My parents live in another city.'),
        S('?Je leur téléphone tous les dimanches.', '?I call them every Sunday.'),
        S("?J'ai un chat qui s'appelle " + cat + '.', '?I have a cat named ' + cat + '.')];
    } else if (sib.g === 'm') {
      var older = chance(0.5);
      var fj = pickP([['cuisinier', 'a cook'], ['mécanicien', 'a mechanic'], ['facteur', 'a mail carrier'], ['ingénieur', 'an engineer']]);
      var mj = pickP([['médecin', 'a doctor'], ['infirmière', 'a nurse'], ['avocate', 'a lawyer'], ['vendeuse', 'a shop assistant']]);
      var sa = older ? age + int(2, 6) : int(7, 15);
      family = [S("J'habite avec mes parents et mon " + (older ? 'grand' : 'petit') + ' frère, ' + sib.N + '.',
          'I live with my parents and my ' + (older ? 'big' : 'little') + ' brother, ' + sib.N + '.'),
        S('?' + sib.N + ' a ' + num(sa) + ' ans.', '?' + sib.N + ' is ' + sa + ' years old.'),
        S('?Mon père est ' + fj[0] + ' et ma mère est ' + mj[0] + '.', '?My father is ' + fj[1] + ' and my mother is ' + mj[1] + '.'),
        S('?Nous dînons tous ensemble le dimanche.', '?We all have dinner together on Sundays.')];
    } else {
      var older2 = chance(0.5);
      var like = pickP([['dessiner', 'drawing'], ['chanter', 'singing'], ['danser', 'dancing'], ['lire', 'reading']]);
      var sa2 = older2 ? age + int(2, 6) : int(7, 15);
      family = [S('Je vis avec ma mère et ma ' + (older2 ? 'grande' : 'petite') + ' sœur, ' + sib.N + '.',
          'I live with my mother and my ' + (older2 ? 'big' : 'little') + ' sister, ' + sib.N + '.'),
        S('?' + sib.N + ' a ' + num(sa2) + ' ans.', '?' + sib.N + ' is ' + sa2 + ' years old.'),
        S('?Elle adore ' + like[0] + '.', '?She loves ' + like[1] + '.'),
        S('?Nous dînons tous ensemble le dimanche.', '?We all have dinner together on Sundays.')];
    }

    var work;
    if (student) {
      var sub = pickP([['histoire', 'history'], ['biologie', 'biology'], ['droit', 'law'], ['informatique', 'computer science'], ['médecine', 'medical']]);
      var hr = pickP([['huit', 'eight'], ['neuf', 'nine']]);
      work = [S('Je suis ' + G('étudiant', 'étudiante') + ' en ' + sub[0] + '.', 'I am a ' + sub[1] + ' student.'),
        S('?Mes cours commencent à ' + hr[0] + ' heures.', '?My classes start at ' + hr[1] + " o'clock."),
        S("?J'aime beaucoup mes professeurs.", '?I like my teachers a lot.'),
        S('?Après les cours, je révise à la bibliothèque.', '?After class, I study at the library.')];
    } else {
      var why = pickP([['chaque journée est différente', 'every day is different'],
        ['je rencontre beaucoup de monde', 'I meet a lot of people'],
        ['mes collègues sont très sympathiques', 'my colleagues are very friendly']]);
      work = [S('Je suis ' + G(job.m, job.f) + '.', 'I am a ' + job.en + '.'),
        S('Je travaille ' + job.at + '.', 'I work ' + job.atEn + '.'),
        S("?J'aime mon travail parce que " + why[0] + '.', '?I like my job because ' + why[1] + '.')];
    }

    var home = [];
    if (living === 'alone') {
      home.push(S('Mon appartement est petit, mais il est très lumineux.', 'My apartment is small, but it is very bright.'));
    } else {
      var h = pickP([['une petite maison avec un jardin', 'a small house with a garden'],
        ['un grand appartement près du centre', 'a large apartment near the center'],
        ['une maison au bord de la rivière', 'a house by the river']]);
      home.push(S('Nous habitons dans ' + h[0] + '.', 'We live in ' + h[1] + '.'));
    }
    var cityKind = pickP([['une ville agréable', 'a pleasant city'], ['une belle ville', 'a beautiful city'],
      ['une ville très animée', 'a very lively city'], ['une ville tranquille', 'a quiet city']]);
    var hood = pickP([['un parc, une boulangerie et un cinéma', 'a park, a bakery and a movie theater'],
      ['une école, un marché et une pharmacie', 'a school, a market and a pharmacy'],
      ['un café, une bibliothèque et une piscine', 'a café, a library and a swimming pool']]);
    home.push(S('?' + c.city + ' est ' + cityKind[0] + '.', '?' + c.city + ' is ' + cityKind[1] + '.'));
    home.push(S('?Dans mon quartier, il y a ' + hood[0] + '.', '?In my neighborhood, there is ' + hood[1] + '.'));
    home.push(S('?Je connais bien mes voisins.', '?I know my neighbors well.'));

    var wake = pickP([['six heures et demie', 'six thirty'], ['sept heures', "seven o'clock"],
      ['sept heures et quart', 'a quarter past seven'], ['huit heures', "eight o'clock"]]);
    var brk = pickP([['un café et du pain', 'coffee and bread'], ['du thé et des tartines', 'tea and toast'],
      ["un jus d'orange et des céréales", 'orange juice and cereal']]);
    var tr = pickP([['le bus', 'the bus'], ['le tram', 'the tram'], ['le métro', 'the subway']]);
    var back = pickP([['cinq', 'five'], ['six', 'six'], ['sept', 'seven']]);
    var routine = [S('Le matin, je me lève à ' + wake[0] + '.', 'In the morning, I get up at ' + wake[1] + '.'),
      S('?Je prends mon petit-déjeuner avec ' + brk[0] + '.', '?I have breakfast with ' + brk[1] + '.'),
      S('Puis je prends ' + tr[0] + ' pour aller ' + (student ? "à l'université" : 'au travail') + '.',
        'Then I take ' + tr[1] + ' to go to ' + (student ? 'university' : 'work') + '.'),
      S('?Le soir, je rentre vers ' + back[0] + ' heures.', '?In the evening, I get home around ' + back[1] + " o'clock."),
      S('?Après le dîner, je regarde un peu la télévision ou je lis un livre.', '?After dinner, I watch a little TV or read a book.')];

    var sport = pickP([['le tennis', 'tennis'], ['le football', 'soccer'], ['la natation', 'swimming'], ['le basket', 'basketball'], ['le volley', 'volleyball']]);
    var wk = pickP([['retrouve mes amis au café', 'meet my friends at a café'], ['vais au cinéma', 'go to the movies'],
      ['me promène au parc', 'go for a walk in the park'], ['fais une longue promenade en forêt', 'take a long walk in the forest'],
      ['rends visite à mes grands-parents', 'visit my grandparents']]);
    var leisure = [S("Pendant mon temps libre, j'aime " + hobbies[0][0] + ' et ' + hobbies[1][0] + '.',
        'In my free time, I like ' + hobbies[0][1] + ' and ' + hobbies[1][1] + '.'),
      S("?Mon sport préféré, c'est " + sport[0] + '.', '?My favorite sport is ' + sport[1] + '.'),
      S('?Le week-end, je ' + wk[0] + '.', '?On weekends, I ' + wk[1] + '.')];

    var dish = pickP([['la ratatouille', 'ratatouille'], ['le couscous', 'couscous'], ['la pizza', 'pizza'], ['le poulet rôti', 'roast chicken'],
      ["la soupe à l'oignon", 'onion soup'], ['le gratin', 'gratin']]);
    var dessert = pickP([['une glace', 'ice cream'], ['une tarte aux pommes', 'apple pie'], ['un fruit', 'a piece of fruit'], ['une crème brûlée', 'crème brûlée']]);
    var food = [S("Mon plat préféré, c'est " + dish[0] + '.', 'My favorite dish is ' + dish[1] + '.'),
      S('?Comme dessert, je prends souvent ' + dessert[0] + '.', '?For dessert, I often have ' + dessert[1] + '.'),
      S('?Je cuisine souvent le dimanche pour mes amis.', '?I often cook on Sundays for my friends.')];

    var L = pick(LANGS), since = pickP([['six mois', 'six months'], ['un an', 'a year'], ['deux ans', 'two years'], ['trois ans', 'three years']]);
    var langs = [S("J'apprends " + L[0] + ' depuis ' + since[0] + '.', 'I have been learning ' + L[1] + ' for ' + since[1] + '.'),
      S("?C'est une belle langue, mais la grammaire est parfois difficile.", '?It is a beautiful language, but the grammar is sometimes difficult.'),
      S('?Mon rêve est de voyager ' + L[2] + ' pour la pratiquer.', '?My dream is to travel to ' + L[3] + ' to practice it.')];

    var other = pick(NAMES_M.concat(NAMES_F).filter(function (x) { return x !== c.N && x !== c.F; }));
    var act = pickP([['jouons aux cartes', 'play cards'], ['allons au restaurant', 'go to restaurants'],
      ['faisons des promenades', 'go for walks'], ['regardons des films', 'watch movies']]);
    var friends = [S('Mes amis sont très importants pour moi.', 'My friends are very important to me.'),
      S("?J'ai surtout deux bons amis, " + c.F + ' et ' + other + '.', '?I have two close friends in particular, ' + c.F + ' and ' + other + '.'),
      S('?Nous nous voyons presque tous les week-ends.', '?We see each other almost every weekend.'),
      S('?Ensemble, nous ' + act[0] + '.', '?Together, we ' + act[1] + '.'),
      S('?Ce sont des personnes drôles et gentilles.', '?They are funny and kind people.')];

    var sea = pickP([['le printemps', 'spring', 'les fleurs sont partout', 'flowers are everywhere'],
      ["l'été", 'summer', 'les journées sont longues', 'the days are long'],
      ["l'automne", 'autumn', 'les couleurs des arbres sont magnifiques', 'the colors of the trees are magnificent'],
      ["l'hiver", 'winter', 'la neige rend tout calme', 'the snow makes everything calm']]);
    var season = [S("Ma saison préférée, c'est " + sea[0] + '.', 'My favorite season is ' + sea[1] + '.'),
      S('?Pourquoi ? Parce que ' + sea[2] + '.', '?Why? Because ' + sea[3] + '.'),
      S('?Pendant cette saison, je sors beaucoup plus souvent.', '?During this season, I go out much more often.')];

    var hol = pickP([['voyager', 'traveling'], ['rester à la maison', 'staying home'], ['visiter de nouvelles villes', 'visiting new cities']]);
    var where = pickP([['à la montagne', 'to the mountains'], ['au bord de la mer', 'to the seaside'], ['à la campagne', 'to the countryside']]);
    var holidays = [S("Pour les vacances, j'aime " + hol[0] + '.', 'For vacations, I like ' + hol[1] + '.'),
      S("?L'année dernière, je suis allé" + c.e + ' ' + where[0] + '.', '?Last year, I went ' + where[1] + '.'),
      S("?J'ai pris beaucoup de photos et j'ai mangé de bonnes choses.", '?I took a lot of photos and ate good food.'),
      S("?Cette année, j'ai envie de découvrir un nouveau pays.", '?This year, I want to discover a new country.')];

    var sun = pickP([['je prépare ma semaine', 'I get ready for my week'], ['je range un peu la maison', 'I tidy up the house a little'],
      ['je lis tranquillement', 'I read quietly']]);
    var bed = pickP([['dix', 'ten'], ['onze', 'eleven']]);
    var weekend = [S('Le dimanche soir, ' + sun[0] + '.', 'On Sunday evenings, ' + sun[1] + '.'),
      S('?Je me couche vers ' + bed[0] + ' heures.', '?I go to bed around ' + bed[1] + " o'clock."),
      S("?J'ai besoin de beaucoup dormir pour être en forme.", '?I need a lot of sleep to feel good.')];

    var plan = pickP([['voyager dans beaucoup de pays', 'travel to many countries'], ['ouvrir mon propre café', 'open my own café'],
      ['écrire un livre', 'write a book'], ['apprendre à jouer du piano', 'learn to play the piano']]);
    var end = pick([
      [S('Plus tard, je voudrais ' + plan[0] + '.', 'Later, I would like to ' + plan[1] + '.'),
        S('Voilà, vous savez presque tout sur moi !', 'There you go, you know almost everything about me!'),
        S('?Et vous, comment vous appelez-vous ?', '?And you, what is your name?')],
      [S('Voilà un petit résumé de ma vie.', 'That is a short summary of my life.'),
        S('Enchanté' + c.e + ' de faire votre connaissance !', 'Nice to meet you!'),
        S('?À bientôt !', '?See you soon!')]
    ]);

    var ALL = [family, work, home, routine, leisure, food, langs, friends, season, holidays, weekend];
    var middle = shuffle(ALL);
    // keep a natural order: whichever middle blocks are chosen, they stay in ALL's order
    var rank = function (b) { return ALL.indexOf(b); };
    var maxMid = target === 100 ? 3 : target === 200 ? 6 : 11;
    var minMid = target === 100 ? 1 : target === 200 ? 3 : 7;
    var chosen = middle.slice(0, int(minMid, maxMid)).sort(function (a, b) { return rank(a) - rank(b); });

    return { tag: 'Présentation', title: "Je m'appelle " + c.N, titleEn: 'My name is ' + c.N,
      blocks: [s0].concat(chosen, [end]), ctx: c };
  }

  // =====================================================================
  //  FACTS  (true statements, linked with connectors)
  // =====================================================================
  // facts: [French, English] pairs. English facts never start with a proper
  // noun, so a connector can safely lower-case their first letter.
  var TOPICS = [
    { about: 'la France', of: 'de la France', en: 'France', facts: [
      ['La capitale de la France est Paris.', 'The capital of France is Paris.'],
      ['La tour Eiffel mesure plus de trois cents mètres de haut.', 'The Eiffel Tower is more than three hundred meters tall.'],
      ["La tour Eiffel a été construite en 1889 pour l'Exposition universelle.", "The Eiffel Tower was built in 1889 for the World's Fair."],
      ['Le drapeau français est bleu, blanc et rouge.', 'The French flag is blue, white and red.'],
      ['La fête nationale française a lieu le quatorze juillet.', 'The French national holiday takes place on July 14th.'],
      ["Le Louvre, à Paris, est l'un des musées les plus visités du monde.", 'The Louvre, in Paris, is one of the most visited museums in the world.'],
      ['Le Mont-Blanc est le plus haut sommet des Alpes.', 'The highest peak in the Alps is Mont Blanc.'],
      ['Plus de soixante millions de personnes vivent en France.', 'More than sixty million people live in France.'],
      ['Le Tour de France est une grande course de vélo qui a lieu chaque été.', 'The Tour de France is a big cycling race that takes place every summer.'],
      ['La France produit des centaines de fromages différents.', 'Hundreds of different cheeses are produced in France.'],
      ['La Seine traverse la ville de Paris.', 'The Seine flows through the city of Paris.'],
      ['Chaque année, des millions de touristes visitent la France.', 'Every year, millions of tourists visit France.']
    ] },
    { about: 'les animaux', of: 'des animaux', en: 'animals', facts: [
      ['Le chat dort souvent entre douze et seize heures par jour.', 'Cats often sleep between twelve and sixteen hours a day.'],
      ['La baleine bleue est le plus grand animal du monde.', 'The blue whale is the largest animal in the world.'],
      ['Les abeilles fabriquent du miel avec le nectar des fleurs.', 'Bees make honey from the nectar of flowers.'],
      ["Le guépard est l'animal terrestre le plus rapide du monde.", 'The cheetah is the fastest land animal in the world.'],
      ['Le cou de la girafe est très long, mais il compte sept vertèbres, comme le nôtre.', "A giraffe's neck is very long, but it has seven vertebrae, just like ours."],
      ['La pieuvre a trois cœurs.', 'The octopus has three hearts.'],
      ['Les dauphins communiquent avec des sifflements et des clics.', 'Dolphins communicate with whistles and clicks.'],
      ["L'éléphant est le plus grand animal terrestre.", 'The elephant is the largest land animal.'],
      ['Les chauves-souris sont les seuls mammifères capables de voler.', 'Bats are the only mammals that can fly.'],
      ["Le chien a un odorat beaucoup plus développé que celui de l'homme.", "A dog's sense of smell is much better than a human's."],
      ['Un colibri bat des ailes des dizaines de fois par seconde.', 'A hummingbird beats its wings dozens of times per second.']
    ] },
    { about: 'le corps humain', of: 'du corps humain', en: 'the human body', facts: [
      ['Un adulte a deux cent six os.', 'An adult has two hundred and six bones.'],
      ['Le cœur bat environ cent mille fois par jour.', 'The heart beats about one hundred thousand times a day.'],
      ['Le cerveau contrôle presque toutes nos actions.', 'The brain controls almost all of our actions.'],
      ['La peau est le plus grand organe du corps.', 'The skin is the largest organ of the body.'],
      ["Nous avons cinq sens : la vue, l'ouïe, l'odorat, le goût et le toucher.", 'We have five senses: sight, hearing, smell, taste and touch.'],
      ["Le corps humain est composé en grande partie d'eau.", 'The human body is mostly made of water.'],
      ["Les poumons nous permettent de respirer l'oxygène de l'air.", 'The lungs allow us to breathe the oxygen in the air.'],
      ["Le plus petit os du corps se trouve dans l'oreille.", 'The smallest bone in the body is in the ear.'],
      ['Un adulte a besoin de sept à neuf heures de sommeil par nuit.', 'An adult needs seven to nine hours of sleep a night.'],
      ['Les dents sont les parties les plus dures du corps.', 'Teeth are the hardest parts of the body.']
    ] },
    { about: "l'espace", of: "de l'espace", en: 'space', facts: [
      ['Le Soleil est une étoile.', 'The Sun is a star.'],
      ['La Terre tourne autour du Soleil en un an.', 'The Earth goes around the Sun in one year.'],
      ['La Lune tourne autour de la Terre.', 'The Moon goes around the Earth.'],
      ['La planète Mars est surnommée la planète rouge.', 'The planet Mars is nicknamed the red planet.'],
      ['La planète Jupiter est la plus grande planète du système solaire.', 'The planet Jupiter is the largest planet in the solar system.'],
      ['Le système solaire compte huit planètes.', 'The solar system has eight planets.'],
      ['La lumière du Soleil met environ huit minutes à arriver sur la Terre.', 'Sunlight takes about eight minutes to reach the Earth.'],
      ['La planète Saturne est entourée de beaux anneaux.', 'The planet Saturn is surrounded by beautiful rings.'],
      ["Le premier homme à marcher sur la Lune s'appelait Neil Armstrong.", 'The first man to walk on the Moon was Neil Armstrong.'],
      ["Sur la Lune, il n'y a pas d'air pour respirer.", 'There is no air to breathe on the Moon.']
    ] },
    { about: 'la nature', of: 'de la nature', en: 'nature', facts: [
      ["L'eau couvre environ soixante-dix pour cent de la surface de la Terre.", "Water covers about seventy percent of the Earth's surface."],
      ["L'Amazonie est la plus grande forêt tropicale du monde.", 'The Amazon is the largest tropical rainforest in the world.'],
      ["Les arbres produisent de l'oxygène et absorbent le gaz carbonique.", 'Trees produce oxygen and absorb carbon dioxide.'],
      ['Le Sahara est le plus grand désert chaud du monde.', 'The Sahara is the largest hot desert in the world.'],
      ["L'océan Pacifique est le plus grand océan de la planète.", 'The Pacific Ocean is the largest ocean on the planet.'],
      ['Un arc-en-ciel apparaît quand le soleil brille à travers des gouttes de pluie.', 'A rainbow appears when the sun shines through drops of rain.'],
      ['La pluie se forme dans les nuages.', 'Rain forms in the clouds.'],
      ["Le Nil et l'Amazone font partie des plus longs fleuves du monde.", 'The Nile and the Amazon are among the longest rivers in the world.'],
      ["La lumière de l'éclair arrive avant le bruit du tonnerre.", 'The light of a lightning bolt arrives before the sound of thunder.'],
      ['Les volcans crachent de la lave quand ils entrent en éruption.', 'Volcanoes spit out lava when they erupt.']
    ] },
    { about: 'la nourriture', of: 'de la nourriture', en: 'food', facts: [
      ['Le miel ne se périme presque jamais.', 'Honey almost never spoils.'],
      ["Le café vient d'un arbuste qu'on appelle le caféier.", 'Coffee comes from a shrub called the coffee plant.'],
      ['Le chocolat est fabriqué à partir des fèves de cacao.', 'Chocolate is made from cocoa beans.'],
      ['Les tomates sont des fruits, mais on les mange comme des légumes.', 'Tomatoes are fruits, but we eat them like vegetables.'],
      ['Le fromage, le beurre et le yaourt sont fabriqués avec du lait.', 'Cheese, butter and yogurt are made with milk.'],
      ['Les carottes contiennent beaucoup de vitamine A.', 'Carrots contain a lot of vitamin A.'],
      ["Le riz est l'aliment de base de millions de personnes dans le monde.", 'Rice is the staple food of millions of people around the world.'],
      ["Le pain est l'un des plus anciens aliments préparés par les humains.", 'Bread is one of the oldest foods prepared by humans.'],
      ["Les pommes flottent sur l'eau parce qu'elles contiennent beaucoup d'air.", 'Apples float on water because they contain a lot of air.'],
      ["La vanille est une épice qui vient d'une fleur.", 'Vanilla is a spice that comes from a flower.']
    ] },
    { about: 'le calendrier', of: 'du calendrier', en: 'the calendar', facts: [
      ['Une semaine compte sept jours.', 'A week has seven days.'],
      ['Une année compte douze mois.', 'A year has twelve months.'],
      ["Février est le mois le plus court de l'année.", 'The shortest month of the year is February.'],
      ['Une année bissextile compte trois cent soixante-six jours.', 'A leap year has three hundred and sixty-six days.'],
      ['Un jour compte vingt-quatre heures.', 'A day has twenty-four hours.'],
      ["Il y a quatre saisons : le printemps, l'été, l'automne et l'hiver.", 'There are four seasons: spring, summer, autumn and winter.'],
      ['Une heure compte soixante minutes.', 'An hour has sixty minutes.'],
      ['Un siècle compte cent ans.', 'A century has one hundred years.'],
      ["Les mois de juillet et d'août ont chacun trente et un jours.", 'The months of July and August each have thirty-one days.'],
      ['En général, une année bissextile revient tous les quatre ans.', 'A leap year usually comes around every four years.']
    ] },
    { about: 'la langue française', of: 'de la langue française', en: 'the French language', facts: [
      ["L'alphabet français compte vingt-six lettres.", 'The French alphabet has twenty-six letters.'],
      ['Le français est une langue romane qui vient du latin.', 'The French language is a Romance language that comes from Latin.'],
      ['Plus de trois cents millions de personnes parlent français dans le monde.', 'More than three hundred million people speak French around the world.'],
      ["Le français est l'une des langues officielles de l'ONU.", 'One of the official languages of the UN is French.'],
      ['Au Canada, le français est une langue officielle.', 'In Canada, French is an official language.'],
      ['Beaucoup de mots anglais, comme « restaurant » ou « ballet », viennent du français.', 'Many English words, such as “restaurant” or “ballet”, come from French.'],
      ['En français, les noms ont un genre : masculin ou féminin.', 'In French, nouns have a gender: masculine or feminine.'],
      ["Les accents changent parfois le sens ou la prononciation d'un mot.", 'Accents sometimes change the meaning or pronunciation of a word.'],
      ['Le français est parlé sur tous les continents.', 'The French language is spoken on every continent.']
    ] },
    { about: 'le sport', of: 'du sport', en: 'sport', facts: [
      ['Le football est le sport le plus populaire du monde.', 'Soccer is the most popular sport in the world.'],
      ["Les Jeux olympiques d'été ont lieu tous les quatre ans.", 'The Summer Olympic Games take place every four years.'],
      ['La ville de Paris a accueilli les Jeux olympiques en 1900, en 1924 et en 2024.', 'The city of Paris hosted the Olympic Games in 1900, 1924 and 2024.'],
      ['Une équipe de football compte onze joueurs sur le terrain.', 'A soccer team has eleven players on the field.'],
      ['Au basket, chaque équipe a cinq joueurs sur le terrain.', 'In basketball, each team has five players on the court.'],
      ['Le marathon mesure un peu plus de quarante-deux kilomètres.', 'The marathon is a little over forty-two kilometers long.'],
      ['Le tournoi de Roland-Garros a lieu chaque année à Paris.', 'The Roland-Garros tournament takes place in Paris every year.'],
      ['La natation est un sport complet qui fait travailler tout le corps.', 'Swimming is a complete sport that works the whole body.']
    ] }
  ];

  var FACT_INTRO = [
    function (t) { return S('Voici quelques faits intéressants sur ' + t.about + '.', 'Here are some interesting facts about ' + t.en + '.'); },
    function (t) { return S("Aujourd'hui, nous parlons " + t.of + '.', 'Today, we are talking about ' + t.en + '.'); },
    function (t) { return S('Que sais-tu sur ' + t.about + ' ? Voici quelques faits.', 'What do you know about ' + t.en + '? Here are some facts.'); }
  ];
  var FACT_NEXT = [
    function (t) { return S('Parlons maintenant ' + t.of + '.', "Now let's talk about " + t.en + '.'); },
    function (t) { return S('Passons à un autre sujet : ' + t.about + '.', "Let's move on to another subject: " + t.en + '.'); },
    function (t) { return S('Voyons maintenant quelques faits sur ' + t.about + '.', "Now let's look at some facts about " + t.en + '.'); }
  ];
  var FACT_END = [
    S('Voilà quelques faits intéressants !', 'Those are some interesting facts!'),
    S('Il y a encore tant de choses à découvrir.', 'There is still so much to discover.'),
    S('Et toi, quel fait préfères-tu ?', 'And you, which fact do you like best?'),
    S("Lire en français, c'est aussi apprendre sur le monde !", 'Reading in French is also a way to learn about the world!')
  ];
  var FACT_LINKS = [['De plus, ', 'In addition, '], ['En outre, ', 'Furthermore, '], ['Par ailleurs, ', 'Moreover, ']];

  var TOPIC_RANGE = { 100: [1, 2], 200: [2, 3], 300: [3, 4] };

  function factsBuilder(target) {
    var r = TOPIC_RANGE[target];
    var topics = sample(TOPICS, int(r[0], r[1]));
    var blocks = [];
    topics.forEach(function (t, i) {
      var items = [(i === 0 ? pick(FACT_INTRO) : pick(FACT_NEXT))(t)];
      shuffle(t.facts).forEach(function (f, k) {
        var fr = f[0], en = f[1];
        if (k > 0 && chance(0.3)) {
          var l = pickP(FACT_LINKS);
          fr = l[0] + lower(f[0]); en = l[1] + lower(f[1]);
        } else if (k > 0 && chance(0.1)) {
          fr = 'Il est intéressant de noter ' + que(f[0]); en = 'It is interesting to note that ' + lower(f[1]);
        }
        items.push(k < 2 ? S(fr, en) : S('?' + fr, '?' + en));
      });
      blocks.push(items);
    });
    blocks.push([pick(FACT_END)]);
    var names = topics.map(function (t) { return t.about; });
    var namesEn = topics.map(function (t) { return t.en; });
    function join(a, and) { return a.length === 1 ? a[0] : a.slice(0, -1).join(', ') + and + a[a.length - 1]; }
    return { tag: 'Faits', title: cap(join(names, ' et ')), titleEn: cap(join(namesEn, ' and ')), blocks: blocks, ctx: null };
  }

  // =====================================================================
  //  Assembly: choose optional sentences to land on the word target
  // =====================================================================
  function approxWords(fr) {
    return countWords(fr.replace(/^\?/, '').replace('~FRIEND~', 'son ami Xx'));
  }

  // The first mention of the friend becomes "son ami Hugo" / "his friend Hugo";
  // later mentions are just the name.
  function friendPass(chosen, ctx) {
    if (!ctx) return chosen;
    var seen = false;
    return chosen.map(function (it) {
      if (it.fr.indexOf('~FRIEND~') === -1) return it;
      if (!seen) {
        seen = true;
        return S(it.fr.replace(/~FRIEND~/g, ctx.FG('son ami ', 'son amie ') + ctx.F),
          it.en.replace(/~FRIEND~/g, ctx.his + ' friend ' + ctx.F));
      }
      return S(it.fr.replace(/~FRIEND~/g, ctx.F), it.en.replace(/~FRIEND~/g, ctx.F));
    });
  }

  // Joins the chosen sentences (in order) into the French text and its English twin.
  function render(chosen) {
    var fr = [], en = [];
    chosen.forEach(function (it) {
      fr.push(cap(it.fr.replace(/^\?/, '').trim()));
      en.push(cap(it.en.replace(/^\?/, '').trim()));
    });
    return {
      fr: fr.join(' ').replace(/\s{2,}/g, ' '),
      en: en.join(' ').replace(/\s{2,}/g, ' ')
    };
  }

  // Returns {fr, en, words, ok}. `ok` = inside the ±7% window.
  function fitOnce(spec, target) {
    var lo = Math.round(target * 0.93), hi = Math.round(target * 1.07);
    var items = [];       // {s, opt, on, w}
    spec.blocks.forEach(function (b) {
      b.forEach(function (s) { items.push({ s: s, opt: s.fr.charAt(0) === '?', on: s.fr.charAt(0) !== '?', w: approxWords(s.fr) }); });
    });
    var total = 0;
    items.forEach(function (it) { if (it.on) total += it.w; });
    if (total > hi) return { ok: false, words: total, fr: '', en: '' };
    var opts = shuffle(items.filter(function (it) { return it.opt; }));
    for (var i = 0; i < opts.length && total < target; i++) {
      if (total + opts[i].w <= hi) { opts[i].on = true; total += opts[i].w; }
    }
    var chosen = friendPass(items.filter(function (it) { return it.on; }).map(function (it) { return it.s; }), spec.ctx);
    var text = render(chosen);
    var words = countWords(text.fr);
    return { ok: words >= lo && words <= hi, words: words, fr: text.fr, en: text.en };
  }

  var BUILDERS = { story: storyBuilder, presentation: presentationBuilder, facts: factsBuilder };
  var GENRES = ['story', 'presentation', 'facts'];
  var TAGS_EN = { 'Histoire': 'Story', 'Présentation': 'Introduction', 'Faits': 'Facts' };

  // generate({length: 100|200|300, genre: 'story'|'presentation'|'facts'|'any'})
  // -> {tag, tagEn, title, titleEn, text (French), textEn (English), words, genre, target}
  function generate(opts) {
    opts = opts || {};
    var target = opts.length === 200 ? 200 : opts.length === 300 ? 300 : 100;
    var genre = BUILDERS[opts.genre] ? opts.genre : pick(GENRES);
    var best = null;
    for (var tries = 0; tries < 400; tries++) {
      var spec = BUILDERS[genre](target);
      var res = fitOnce(spec, target);
      if (res.fr && (!best || Math.abs(res.words - target) < Math.abs(best.words - target))) {
        best = { tag: spec.tag, tagEn: TAGS_EN[spec.tag], title: spec.title, titleEn: spec.titleEn,
          text: res.fr, textEn: res.en, words: res.words, genre: genre, target: target };
      }
      if (res.ok) break;
    }
    return best;
  }

  return { generate: generate, setRandom: setRandom, countWords: countWords, GENRES: GENRES };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = ParaGen;
