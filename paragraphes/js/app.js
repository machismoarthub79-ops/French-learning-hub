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
          (en ? '' : '<button type="button" class="para-audio-btn" id="playSelBtn" disabled title="Sélectionne une partie du texte">' + Voice.SPEAKER_SVG + '<span>Sélection</span></button>') +
          '<button type="button" class="para-audio-btn para-stop" id="stopBtn" disabled aria-label="Arrêter l\'audio" title="Arrêter">' +
            '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg><span>Stop</span></button>' +
        '</div>' +
        '<h2 class="para-title">' + esc(en ? r.titleEn : r.title) + '</h2>' +
        '<p class="para-text" lang="' + lang + '">' + esc(en ? r.textEn : r.text) + '</p>' +
      '</div>';
  }

  var playing = false;
  var selText = '';

  function syncAudioButtons() {
    var stop = document.getElementById('stopBtn');
    var sel = document.getElementById('playSelBtn');
    if (stop) stop.disabled = !playing;
    if (sel) sel.disabled = !selText;
  }

  // Text the reader has highlighted, only if it lies inside the French paragraph.
  function readSelection() {
    var s = window.getSelection();
    var box = document.querySelector('.para-text');
    if (!s || s.isCollapsed || !box || !box.contains(s.anchorNode) || !box.contains(s.focusNode)) return '';
    return s.toString().replace(/\s+/g, ' ').trim();
  }

  function show() {
    Voice.stop();
    current = ParaGen.generate({ length: length, genre: genre });
    lang = 'fr';
    selText = '';
    paint();
    syncAudioButtons();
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
        Voice.stop();
        lang = lang === 'fr' ? 'en' : 'fr';
        selText = '';
        paint();
        syncAudioButtons();
      }
      var selBtn = e.target.closest('#playSelBtn');
      if (selBtn && selText) Voice.speak(selText, selBtn);
      if (e.target.closest('#stopBtn')) Voice.stop();
    });
    // Keep the highlight when the audio buttons are pressed.
    document.getElementById('paragraph').addEventListener('mousedown', function (e) {
      if (e.target.closest('.para-audio-btn')) e.preventDefault();
    });
    document.addEventListener('selectionchange', function () {
      var t = readSelection();
      // Pressing a button can collapse the selection; keep the last text while audio starts.
      if (t || !document.activeElement || !document.activeElement.classList.contains('para-audio-btn')) selText = t;
      syncAudioButtons();
    });
    Voice.onPlayState(function (p) { playing = p; syncAudioButtons(); });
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
