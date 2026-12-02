// UI for the Paragraphes tab: pick a length (100/200/300 words) and a kind of
// text, then show exactly one freshly generated paragraph. "Mélanger" builds a
// new one (ParaGen assembles it on the fly — nothing is stored or replayed).
// The "FR ⇄ EN" button flips the same paragraph to its English twin (written
// alongside the French by the generator, so it is exact, offline and unlimited).
(function () {
  var length = 100;
  var genre = 'any';
  var lang = 'fr';       // which language is showing: 'fr' or 'en'
  var current = null;    // the paragraph on screen
  var TAG_CLASS = { 'Histoire': 'ER', 'Présentation': 'IR', 'Faits': 'OIR' };

  function paint() {
    var r = current, en = lang === 'en';
    var esc = Voice.escapeHtml;
    document.getElementById('paragraph').innerHTML =
      '<div class="para-card">' +
        '<div class="para-meta">' +
          '<span class="stamp ' + (TAG_CLASS[r.tag] || 'ER') + ' para-tag">' + esc(en ? r.tagEn : r.tag) + '</span>' +
          '<span class="para-count">' + (en ? ParaGen.countWords(r.textEn) + ' words' : r.words + ' mots') + '</span>' +
          '<button type="button" class="para-translate" id="translateBtn" aria-label="' + (en ? 'Voir en français' : 'Translate to English') + '">' +
            (en ? 'EN → FR' : 'FR → EN') + '</button>' +
          (en ? '' : Voice.button('speak-btn', r.text)) +
        '</div>' +
        '<h2 class="para-title">' + esc(en ? r.titleEn : r.title) + '</h2>' +
        '<p class="para-text" lang="' + lang + '">' + esc(en ? r.textEn : r.text) + '</p>' +
      '</div>';
  }

  function show() {
    current = ParaGen.generate({ length: length, genre: genre });
    lang = 'fr';
    paint();
    document.getElementById('subtitle').textContent = length + ' mots · ' + current.tag + ' · un texte neuf à chaque fois';
    document.querySelectorAll('[data-len]').forEach(function (b) {
      b.classList.toggle('active', +b.getAttribute('data-len') === length);
    });
    document.querySelectorAll('[data-genre]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-genre') === genre);
    });
  }

  function init() {
    Voice.initWarning('voiceWarning');
    Voice.bindContainer(document.getElementById('paragraph'));
    document.getElementById('paragraph').addEventListener('click', function (e) {
      if (e.target.closest('#translateBtn')) {
        lang = lang === 'fr' ? 'en' : 'fr';
        paint();
      }
    });
    document.getElementById('shuffleBtn').addEventListener('click', show);
    document.querySelectorAll('[data-len]').forEach(function (b) {
      b.addEventListener('click', function () { length = +b.getAttribute('data-len'); show(); });
    });
    document.querySelectorAll('[data-genre]').forEach(function (b) {
      b.addEventListener('click', function () { genre = b.getAttribute('data-genre'); show(); });
    });
    show();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
