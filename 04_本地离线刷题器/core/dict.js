window.Nexus = window.Nexus || {};

Nexus.Dict = (function () {
  const DICT = window.CET4_DICT || {};
  let currentWord = '';
  let currentSource = '';
  let currentMean = '';
  let currentFreq = 0;

  function lookup(raw) {
    if (!raw) return null;
    const w = raw.toLowerCase().replace(/[^a-z-]/g, '');
    if (!w || w.length < 2) return null;
    if (DICT[w]) return { word: w, ...DICT[w] };

    // Simple English lemmatizer
    const candidates = [];
    if (w.endsWith('ies') && w.length > 4) candidates.push(w.slice(0, -3) + 'y');
    if (w.endsWith('es') && w.length > 3) candidates.push(w.slice(0, -2), w.slice(0, -1));
    if (w.endsWith('s') && w.length > 3) candidates.push(w.slice(0, -1));
    if (w.endsWith('ied') && w.length > 4) candidates.push(w.slice(0, -3) + 'y');
    if (w.endsWith('ed') && w.length > 3) candidates.push(w.slice(0, -2), w.slice(0, -1));
    if (w.endsWith('ing') && w.length > 4) candidates.push(w.slice(0, -3), w.slice(0, -3) + 'e');
    if (w.endsWith('ly') && w.length > 4) candidates.push(w.slice(0, -2));

    for (const c of candidates) {
      if (DICT[c]) return { word: c, ...DICT[c] };
    }
    return { word: w, m: '（词库未收录该词组/专有名词，可直接加入生词本）', n: 0 };
  }

  function showForSelection(rect, text, sourceLabel) {
    const clean = text.trim();
    if (!clean || clean.length > 45) return close();
    const res = lookup(clean);
    currentWord = clean;
    currentSource = sourceLabel || '真题阅读';
    currentMean = res ? res.m : '';
    currentFreq = res ? res.n : 0;

    document.getElementById('dp-word').textContent = clean;
    document.getElementById('dp-freq').textContent = currentFreq ? `考频 ${currentFreq}` : '词组/生词';
    document.getElementById('dp-mean').textContent = currentMean;

    const pop = document.getElementById('dict-popover');
    pop.style.left = `${Math.min(window.innerWidth - 300, Math.max(12, rect.left))}px`;
    pop.style.top = `${Math.max(12, rect.top - 110)}px`;
    pop.style.display = 'block';
  }

  function close() {
    const pop = document.getElementById('dict-popover');
    if (pop) pop.style.display = 'none';
  }

  function speak(text) {
    if (!window.speechSynthesis || !text) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = 0.95;
    window.speechSynthesis.speak(u);
  }

  function speakCurrent() {
    speak(currentWord);
  }

  function highlight(cls) {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return close();
    const span = document.createElement('span');
    span.className = cls;
    try {
      sel.getRangeAt(0).surroundContents(span);
    } catch {
      App.toast('请在同一段落内划词高亮');
    }
    sel.removeAllRanges();
    close();
  }

  function addWordDirect({ word, mean, freq, source } = {}) {
    if (!word) return false;
    const w = String(word).trim();
    if (!w) return false;
    const st = Nexus.State.get();
    const exists = st.vocab.some(v => v.word.toLowerCase() === w.toLowerCase());
    if (!exists) {
      const res = mean ? null : lookup(w);
      st.vocab.unshift({
        word: w,
        mean: mean || (res ? res.m : ''),
        freq: freq ?? (res ? res.n : 0),
        source: source || '高频词营',
        interval: 0,
        ease: 2.5,
        due: Nexus.State.today(),
        time: Nexus.State.today()
      });
      Nexus.State.save();
      App.toast(`已加入生词本：${w}`);
      return true;
    }
    App.toast(`生词本已有：${w}`);
    return false;
  }

  function addVocab() {
    if (!currentWord) return;
    addWordDirect({ word: currentWord, mean: currentMean, freq: currentFreq, source: currentSource });
    close();
  }

  return { lookup, showForSelection, close, speak, speakCurrent, highlight, addVocab, addWordDirect };
})();
