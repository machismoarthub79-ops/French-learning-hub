// UI for the Paragraphes tab: pick a length (100/200/300 words) and a kind of
// text, then show exactly one freshly generated paragraph. "Mélanger" builds a
// new one (ParaGen assembles it on the fly — nothing is stored or replayed).
(function () {
  var length = 100;
  var genre = 'any';
  var TAG_CLASS = { 'Histoire': 'ER', 'Présentation': 'IR', 'Faits': 'OIR' };

  function show() {
    var r = ParaGen.generate({ length: length, genre: genre });
    var esc = Voice.escapeHtml;
    document.getElementById('paragraph').innerHTML =
      '<div class="para-card">' +
        '<div class="para-meta">' +
          '<span class="stamp ' + (TAG_CLASS[r.tag] || 'ER') + ' para-tag">' + esc(r.tag) + '</span>' +
          '<span class="para-count">' + r.words + ' mots</span>' +
          Voice.button('speak-btn', r.text) +
        '</div>' +
        '<h2 class="para-title">' + esc(r.title) + '</h2>' +
        '<p class="para-text">' + esc(r.text) + '</p>' +
      '</div>';
    document.getElementById('subtitle').textContent = length + ' mots · ' + r.tag + ' · un texte neuf à chaque fois';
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
