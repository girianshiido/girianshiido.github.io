const $ = (s)=>document.querySelector(s);
const escapeHTML = (s)=>s.replace(/[&<>"']/g, (c)=>({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[c]);
const normalize = (s)=>s.normalize('NFC').replace(/[’‘ʼ]/g, "'").replace(/\s+/g, ' ').trim();
const tokens = (s)=>normalize(s).match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*|[^\s\p{L}\p{N}]/gu) || [];
let dictations = [], current, mode = 'learn', selected = [], bank = [], words = [], draft = '', hidden = false;
let cursor = 0, activeWord = -1;
let achievements = {};
try {
    achievements = JSON.parse(localStorage.getItem('autodictee-stars') || '{}');
} catch  {}
function award() {
    const a = achievements[current.id] || [];
    if (!a.includes(mode)) a.push(mode);
    achievements[current.id] = a;
    try {
        localStorage.setItem('autodictee-stars', JSON.stringify(achievements));
    } catch  {}
    stars();
}
function stars() {
    $('#stars').textContent = [
        'learn',
        'order',
        'write'
    ].map((m)=>(achievements[current.id] || []).includes(m) ? '★' : '☆').join(' ');
    $('#stars').setAttribute('aria-label', `${(achievements[current.id] || []).length} étoiles sur 3`);
}
const audioCache = new Map();
let currentAudio = null, audioURL = null;
let voiceSession = 0;
let readingFrame = 0;
function stop() {
    cancelAnimationFrame(readingFrame);
    if (currentAudio) {
        currentAudio.pause();
        currentAudio.removeAttribute('src');
        currentAudio = null;
    }
    if (audioURL) {
        URL.revokeObjectURL(audioURL);
        audioURL = null;
    }
    $('#stop').disabled = true;
    document.querySelectorAll('.reading').forEach((e)=>e.classList.remove('reading'));
}
function followReading(player, cues) {
    const sentences = Array.from(document.querySelectorAll('.sentence'));
    let active = -1;
    const sync = ()=>{
        if (currentAudio !== player) return;
        const time = player.currentTime;
        const next = cues.findIndex(([start, end])=>time >= start && time < end);
        if (next !== active) {
            sentences[active]?.classList.remove('reading');
            active = next;
            const sentence = sentences[active];
            sentence?.classList.add('reading');
            sentence?.scrollIntoView({
                block: 'nearest'
            });
        }
        readingFrame = requestAnimationFrame(sync);
    };
    return sync;
}
function playClip(data, clip, highlight) {
    stop();
    if (mode !== 'learn') return;
    $('#voice-status').textContent = '';
    audioURL = URL.createObjectURL(new Blob([
        data.slice(...clip)
    ], {
        type: 'audio/mpeg'
    }));
    const player = new Audio(audioURL);
    currentAudio = player;
    $('#stop').disabled = false;
    if (Array.isArray(highlight)) {
        const sync = followReading(player, highlight);
        player.onplaying = ()=>{
            if (currentAudio !== player) return;
            cancelAnimationFrame(readingFrame);
            sync();
        };
    } else {
        player.onplaying = ()=>{
            if (currentAudio === player) highlight?.classList.add('reading');
        };
    }
    player.onended = ()=>{
        if (currentAudio === player) stop();
    };
    const onError = ()=>{
        if (currentAudio === player) {
            stop();
            $('#voice-status').textContent = 'La lecture a échoué. Réessaie.';
        }
    };
    player.onerror = onError;
    void player.play().catch(onError);
}
function packBytes(pack) {
    let data = audioCache.get(pack.file);
    if (!data) {
        data = fetch(pack.file).then((r)=>{
            if (!r.ok) throw Error('Audio indisponible');
            return r.arrayBuffer();
        }).catch((error)=>{
            audioCache.delete(pack.file);
            throw error;
        });
        audioCache.set(pack.file, data);
    }
    return data;
}
async function prepareVoices(id) {
    const session = ++voiceSession;
    const full = $('#listen');
    const parts = Array.from(document.querySelectorAll('[data-sentence]'));
    const picker = $('#voice-word');
    const wordButton = $('#listen-word');
    const letterButtons = $('#voice-letters');
    const chosenWord = picker.value;
    const slow = $('#speed').value === 'slow';
    for (const button of [
        full,
        ...parts,
        wordButton,
        picker
    ])button.disabled = true;
    letterButtons.replaceChildren();
    $('#voice-status').textContent = 'Chargement de la voix…';
    try {
        const readIndex = async (fresh = false)=>{
            const response = await fetch('assets/voix/index.json' + (fresh ? '?actualiser=1' : ''), {
                cache: fresh ? 'no-store' : 'default'
            });
            if (!response.ok) throw Error();
            return response.json();
        };
        const speechPack = (index)=>(slow ? index.slow : index)?.dictations[id];
        let index = await readIndex();
        if (!speechPack(index) || !index.dictations[id]) index = await readIndex(true);
        const pack = speechPack(index);
        const wordPack = index.dictations[id];
        if (!pack || !wordPack) throw Error();
        const letterPack = index.letters;
        const [speech, words, letters] = await Promise.all([
            packBytes(pack),
            packBytes(wordPack),
            packBytes(letterPack)
        ]);
        if (session !== voiceSession) return;
        full.onclick = ()=>playClip(speech, pack.clips.full, pack.cueTimes);
        full.disabled = false;
        for (const button of parts){
            button.onclick = ()=>playClip(speech, pack.clips['part-' + button.dataset.sentence], button.parentElement);
            button.disabled = false;
        }
        picker.options.length = 1;
        for (const key of Object.keys(wordPack.clips)){
            if (key.startsWith('word-')) picker.add(new Option(key.slice(5)));
        }
        picker.value = wordPack.clips['word-' + chosenWord] ? chosenWord : '';
        picker.disabled = false;
        const showLetters = ()=>{
            wordButton.disabled = !picker.value;
            letterButtons.replaceChildren();
            for (const letter of picker.value){
                const clip = letterPack.clips[letter];
                if (!clip) continue;
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = letter;
                button.setAttribute('aria-label', 'Écouter ' + (letter === '’' ? 'l’apostrophe' : letter === '-' ? 'le trait d’union' : letter));
                button.onclick = ()=>playClip(letters, clip);
                letterButtons.append(button);
            }
        };
        picker.onchange = ()=>{
            stop();
            showLetters();
        };
        wordButton.onclick = ()=>{
            if (picker.value) playClip(words, wordPack.clips['word-' + picker.value]);
        };
        showLetters();
        $('#voice-status').textContent = '';
    } catch  {
        if (session === voiceSession) $('#voice-status').textContent = 'Voix indisponible. Rouvre le jeu avec Internet pour la télécharger.';
    }
}
function shuffle(a) {
    for(let i = a.length - 1; i > 0; i--){
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [
            a[j],
            a[i]
        ];
    }
    return a;
}
function resetOrder() {
    words = current.sentences.join(' ').split(' ');
    selected = [];
    cursor = 0;
    activeWord = -1;
    bank = shuffle(words.map((_, i)=>i));
}
const illustrations = new Map([
    [
        'autodictee-4',
        {
            src: 'assets/le-vote.webp',
            alt: 'Une élève dépose son bulletin dans une urne pour élire les délégués de classe.'
        }
    ],
    [
        'autodictee-7',
        {
            src: 'assets/le-petit-prince.webp',
            alt: 'Assis sur sa petite planète près de sa rose, le Petit Prince regarde les étoiles.'
        }
    ]
]);
function renderIllustration() {
    const illustration = illustrations.get(current.id);
    $('.dictation-art').hidden = !illustration;
    if (!illustration) return;
    const image = $('#dictation-art');
    image.src = illustration.src;
    image.alt = illustration.alt;
}
function updateTextVisibility() {
    const button = $('#hide');
    button.textContent = hidden ? 'Montrer le texte' : 'Cacher le texte';
    button.setAttribute('aria-pressed', String(hidden));
    $('.voice-workshop').hidden = hidden;
    document.querySelectorAll('.sentence').forEach((sentence)=>sentence.classList.toggle('masked', hidden));
}
function renderLearn(game) {
    game.innerHTML = `
  <div id="sentences">${current.sentences.map((sentence, i)=>{
        const title = current.includeTitle && i === 0;
        return `<section class="sentence${title ? ' is-title' : ''}">
    <span class="sentence-text">${escapeHTML(sentence)}</span>
    <button type="button" data-sentence="${i}" disabled>▶︎ ${title ? 'Écouter le titre' : 'Écouter la phrase'}</button>
   </section>`;
    }).join('')}</div>
  <details class="voice-workshop">
   <summary>Écouter les mots et les lettres</summary>
   <div class="voice-choice">
    <select id="voice-word" aria-label="Choisir un mot" disabled><option value="">Choisir un mot…</option></select>
    <button id="listen-word" type="button" disabled>▶︎ Écouter le mot</button>
   </div>
   <div id="voice-letters" aria-label="Lettres à écouter"></div>
  </details>
  <div class="actions"><button id="learned" class="primary" type="button">Je connais ma dictée ★</button></div>`;
    updateTextVisibility();
    void prepareVoices(current.id);
    $('#learned').onclick = ()=>{
        award();
        $('#feedback').innerHTML = '<span class="success">★ Première étape réussie !</span><br>Essaie maintenant le puzzle des mots.';
    };
}
function renderOrder(game) {
    game.innerHTML = `
  <div class="puzzle-layout">
   <section class="composition">
    <div class="puzzle-heading"><h3>Ma réponse</h3><span id="count"></span></div>
    <progress id="progress" max="${words.length}" value="0" aria-label="Mots placés"></progress>
    <div id="answer" aria-label="Ma réponse"></div>
    <div id="editbar" class="editbar" hidden></div>
   </section>
   <section class="reserve">
    <div class="puzzle-heading"><h3>Les mots à placer</h3><span id="remaining"></span></div>
    <div class="bank" id="bank"></div>
   </section>
  </div>
  <div class="actions">
   <button id="check" class="primary" type="button">✓ Vérifier mon texte</button>
   <button id="undo" type="button">Retirer le dernier mot</button>
   <button id="reset" type="button">Recommencer</button>
  </div>`;
    drawWords();
    $('#check').onclick = checkOrder;
    $('#undo').onclick = ()=>{
        const id = selected.pop();
        if (id !== undefined) bank.push(id);
        cursor = selected.length;
        activeWord = -1;
        drawWords();
    };
    $('#reset').onclick = ()=>{
        if (selected.length && !confirm('Retirer tous les mots pour recommencer ?')) return;
        resetOrder();
        drawWords();
    };
}
function renderWriting(game) {
    game.innerHTML = `
  <div class="writing-pages">${current.sentences.map((_, i)=>{
        const title = current.includeTitle && i === 0;
        const number = current.includeTitle ? i : i + 1;
        return `<section class="writing-card">
    <div class="writing-heading"><label for="draft-${i}"><span class="number" aria-hidden="true">${title ? 'T' : number}</span> ${title ? 'Le titre' : 'Phrase ' + number}</label></div>
    <textarea id="draft-${i}" data-part="${i}" rows="${title ? 1 : 3}" placeholder="${title ? 'Le titre…' : 'Écris la phrase ici…'}" spellcheck="false" autocorrect="off" autocapitalize="off" autocomplete="off"></textarea>
    ${i < current.sentences.length - 1 ? `<button class="next-sentence" type="button" data-next="${i + 1}">Phrase suivante ↓</button>` : ''}
   </section>`;
    }).join('')}</div>
  <div class="actions">
   <button id="correct" class="primary" type="button">✓ Vérifier ma dictée</button>
   <button id="clear" type="button">Recommencer</button>
  </div>`;
    const parts = draft.split('\n');
    const fields = Array.from(game.querySelectorAll('[data-part]'));
    fields.forEach((field, i)=>{
        field.value = parts[i] || '';
        field.oninput = ()=>{
            draft = fields.map((input)=>input.value.replace(/\n/g, ' ')).join('\n');
            $('#feedback').textContent = '';
        };
    });
    game.querySelectorAll('[data-next]').forEach((button)=>{
        button.onclick = ()=>$('#draft-' + button.dataset.next).focus();
    });
    $('#correct').onclick = checkWriting;
    $('#clear').onclick = ()=>{
        if (draft.trim() && !confirm('Effacer ta dictée pour recommencer ?')) return;
        draft = '';
        render();
    };
}
function render() {
    stop();
    voiceSession++;
    $('#voice-status').textContent = '';
    $('#feedback').textContent = '';
    $('.audio').hidden = mode !== 'learn';
    $('article').dataset.mode = mode;
    $('#title').textContent = current.title;
    $('#step').textContent = ({
        learn: 'Lis et écoute la dictée. Puis essaie de la réciter sans regarder.',
        order: 'Touche les mots dans l’ordre. Pour corriger, touche un mot déjà placé.',
        write: current.includeTitle ? 'Écris le titre et les phrases de mémoire.' : 'Écris les phrases de mémoire.'
    })[mode];
    document.querySelectorAll('[data-mode]').forEach((button)=>{
        const active = button.dataset.mode === mode;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
    });
    renderIllustration();
    stars();
    const game = $('#game');
    if (mode === 'learn') renderLearn(game);
    if (mode === 'order') renderOrder(game);
    if (mode === 'write') renderWriting(game);
}
function drawWords() {
    const answer = $('#answer');
    answer.innerHTML = selected.length ? '' : '<p class="empty-answer">Choisis le premier mot dans la réserve.</p>';
    const titleWords = current.title.trim().split(/\s+/);
    const titleComplete = current.includeTitle && selected.length >= titleWords.length && titleWords.every((word, i)=>words[selected[i]] === word);
    const caret = '<span class="caret" aria-hidden="true"></span>';
    selected.forEach((index, i)=>{
        if (i === cursor) answer.insertAdjacentHTML('beforeend', caret);
        const active = i === activeWord;
        answer.insertAdjacentHTML('beforeend', `<button type="button" class="word placed ${active ? 'chosen' : ''}" data-position="${i}" aria-pressed="${active}">${escapeHTML(words[index])}</button>`);
        if (titleComplete && i === titleWords.length - 1) answer.insertAdjacentHTML('beforeend', '<span class="title-break" aria-hidden="true"></span>');
    });
    if (selected.length && cursor === selected.length) answer.insertAdjacentHTML('beforeend', caret);
    answer.querySelectorAll('[data-position]').forEach((button)=>{
        button.onclick = (event)=>{
            activeWord = Number(button.dataset.position);
            cursor = activeWord + 1;
            drawWords();
            if (!event.detail) $('#answer .chosen').focus();
        };
    });
    $('#bank').innerHTML = bank.map((index)=>`<button type="button" class="word" data-id="${index}" aria-label="Ajouter ${escapeHTML(words[index])}">${escapeHTML(words[index])}</button>`).join('') || '<p class="bank-empty">Tous les mots sont placés. Vérifie ton texte !</p>';
    $('#bank').querySelectorAll('button').forEach((button)=>{
        button.onclick = (event)=>{
            const index = Number(button.dataset.id);
            const bankPosition = bank.indexOf(index);
            bank.splice(bankPosition, 1);
            selected.splice(cursor, 0, index);
            cursor++;
            activeWord = -1;
            drawWords();
            const marker = $('#answer .caret').getBoundingClientRect();
            const bounds = answer.getBoundingClientRect();
            if (marker.bottom > bounds.bottom) answer.scrollTop += marker.bottom - bounds.bottom + 8;
            if (!event.detail) {
                const next = bank[Math.min(bankPosition, bank.length - 1)];
                $(next === undefined ? '#check' : `#bank [data-id="${next}"]`).focus();
            }
        };
    });
    const editBar = $('#editbar');
    editBar.hidden = activeWord < 0;
    editBar.innerHTML = activeWord < 0 ? '' : `
  <span class="edit-label">${escapeHTML(words[selected[activeWord]])}</span>
  <button id="left" type="button" aria-label="Déplacer le mot à gauche" ${activeWord === 0 ? 'disabled' : ''}>←</button>
  <button id="right" type="button" aria-label="Déplacer le mot à droite" ${activeWord === selected.length - 1 ? 'disabled' : ''}>→</button>
  <button id="remove" type="button">Retirer</button>
  <button id="end" type="button">Revenir à la fin</button>`;
    if (activeWord >= 0) {
        for (const [id, delta] of [
            [
                'left',
                -1
            ],
            [
                'right',
                1
            ]
        ]){
            $('#' + id).onclick = (event)=>{
                const next = activeWord + delta;
                [selected[activeWord], selected[next]] = [
                    selected[next],
                    selected[activeWord]
                ];
                activeWord = next;
                cursor = next + 1;
                drawWords();
                if (!event.detail) {
                    const moved = $('#' + id);
                    (moved.disabled ? $('#answer .chosen') : moved).focus();
                }
            };
        }
        $('#remove').onclick = ()=>{
            bank.push(selected.splice(activeWord, 1)[0]);
            cursor = activeWord;
            activeWord = -1;
            drawWords();
        };
        $('#end').onclick = ()=>{
            activeWord = -1;
            cursor = selected.length;
            drawWords();
        };
    }
    $('#count').textContent = `${selected.length} / ${words.length} mots`;
    $('#remaining').textContent = String(bank.length);
    $('#progress').value = selected.length;
    $('#undo').disabled = !selected.length;
    $('#feedback').textContent = '';
}
function checkOrder() {
    const correct = selected.length === words.length && selected.every((n, i)=>words[n] === words[i]);
    $('#answer').querySelectorAll('button').forEach((b, i)=>b.classList.add(words[selected[i]] === words[i] ? 'good' : 'bad'));
    if (correct) {
        award();
        $('#feedback').innerHTML = '<span class="success">★★ Bravo ! Tous les mots sont à leur place.</span><br>Prêt à écrire la dictée de mémoire ?';
    } else $('#feedback').textContent = selected.length < words.length ? 'Il reste des mots dans la réserve. Continue !' : 'Touche un mot encadré en rouge : déplace-le avec les flèches, retire-le ou insère un mot après lui.';
}
function diff(a, b) {
    const d = Array.from({
        length: a.length + 1
    }, ()=>Array(b.length + 1).fill(0));
    for(let i = 0; i <= a.length; i++)d[i][0] = i;
    for(let j = 0; j <= b.length; j++)d[0][j] = j;
    for(let i = 1; i <= a.length; i++)for(let j = 1; j <= b.length; j++)d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + Number(a[i - 1] !== b[j - 1]));
    let i = a.length, j = b.length;
    const out = [];
    while(i || j){
        if (i && j && d[i][j] === d[i - 1][j - 1] + Number(a[i - 1] !== b[j - 1])) {
            out.push(a[i - 1] === b[j - 1] ? escapeHTML(a[i - 1]) : `<del>${escapeHTML(a[i - 1])}</del> <ins>${escapeHTML(b[j - 1])}</ins>`);
            i--;
            j--;
        } else if (j && d[i][j] === d[i][j - 1] + 1) {
            out.push(`<ins>${escapeHTML(b[--j])}</ins>`);
        } else out.push(`<del>${escapeHTML(a[--i])}</del>`);
    }
    return {
        distance: d[a.length][b.length],
        html: out.reverse().join(' ')
    };
}
function checkWriting() {
    if (!draft.trim()) {
        $('#feedback').textContent = 'Écris ta dictée avant de vérifier.';
        return;
    }
    const result = diff(tokens(draft), tokens(current.sentences.join(' ')));
    if (!result.distance) {
        award();
        $('#feedback').innerHTML = '<span class="success">★★★ Magnifique ! Ta dictée est parfaite.</span>';
    } else $('#feedback').innerHTML = `<strong>Encore un petit effort : ${result.distance} élément${result.distance > 1 ? 's' : ''} à revoir.</strong><p>En rouge barré : à retirer ou à corriger. En vert : ce qu’il faut écrire.</p><div class="diff">${result.html}</div><details><summary>Voir le texte de référence</summary><p>${escapeHTML(current.sentences.join(' '))}</p></details>`;
}
let lastCatalogCheck = 0;
let catalogLoading = false;
async function refreshDictations(manual = false) {
    if (catalogLoading) return;
    catalogLoading = true;
    try {
        const r = await fetch('./dictations.json', {
            cache: 'no-store'
        });
        if (!r.ok) throw Error();
        const raw = await r.json();
        if (!Array.isArray(raw) || !raw.length || !raw.every((d)=>typeof d.id === 'string' && typeof d.title === 'string' && typeof d.label === 'string' && Array.isArray(d.sentences) && d.sentences.every((s)=>typeof s === 'string'))) throw Error();
        const previousCount = dictations.length, previousId = current?.id;
        dictations = raw.map((d)=>({
                ...d,
                sentences: d.includeTitle ? [
                    d.title,
                    ...d.sentences
                ] : d.sentences
            }));
        const selectionStillExists = dictations.some((d)=>d.id === previousId);
        const picker = $('#dictation');
        picker.innerHTML = dictations.map((d)=>`<option value="${escapeHTML(d.id)}">${escapeHTML(d.label)}</option>`).join('');
        if (!selectionStillExists) {
            current = dictations[dictations.length - 1];
            draft = '';
            hidden = false;
            resetOrder();
            if (previousId) render();
        }
        picker.value = current.id;
        lastCatalogCheck = Date.now();
        const cached = r.headers.get('X-Autodictee-Offline') === '1';
        if (manual || previousCount && dictations.length > previousCount) $('#catalog-status').textContent = cached ? 'Hors connexion : les dictées enregistrées restent disponibles.' : dictations.length > previousCount && previousCount ? `${dictations.length - previousCount} nouvelle(s) dictée(s) disponible(s) dans le menu.` : 'La liste des dictées est à jour.';
    } catch (error) {
        if (!dictations.length) throw error;
        if (manual) $('#catalog-status').textContent = 'Actualisation impossible. Les dictées déjà chargées restent disponibles.';
    } finally{
        catalogLoading = false;
    }
}
async function init() {
    try {
        await refreshDictations();
        $('#dictation').onchange = ()=>{
            current = dictations.find((d)=>d.id === $('#dictation').value);
            draft = '';
            hidden = false;
            resetOrder();
            render();
        };
        const leaveDictationDialog = $('#leave-dictation');
        const abandonDictation = $('#abandon-dictation');
        $('#continue-dictation').onclick = ()=>leaveDictationDialog.close();
        document.querySelectorAll('[data-mode]').forEach((button)=>{
            button.onclick = ()=>{
                const nextMode = button.dataset.mode;
                if (nextMode === mode) return;
                const hasProgress = mode === 'order' ? selected.length > 0 : mode === 'write' && Boolean(draft.trim());
                if (hasProgress) {
                    $('#leave-dictation-message').textContent = mode === 'order' ? 'Si tu quittes cet exercice, tu devras replacer tous les mots depuis le début.' : 'Si tu quittes cet exercice, tu devras réécrire ta dictée depuis le début.';
                    abandonDictation.onclick = ()=>{
                        leaveDictationDialog.close();
                        if (mode === 'order') resetOrder();
                        else draft = '';
                        mode = nextMode;
                        render();
                    };
                    leaveDictationDialog.showModal();
                    return;
                }
                mode = nextMode;
                render();
            };
        });
        $('#hide').onclick = ()=>{
            hidden = !hidden;
            updateTextVisibility();
        };
        $('#speed').value = 'slow';
        $('#speed').onchange = ()=>{
            stop();
            void prepareVoices(current.id);
        };
        $('#stop').onclick = stop;
        window.addEventListener('pagehide', stop);
        document.addEventListener('visibilitychange', ()=>{
            if (document.visibilityState === 'visible' && Date.now() - lastCatalogCheck > 60000) void refreshDictations();
        });
        window.addEventListener('online', ()=>{
            void refreshDictations();
        });
        render();
    } catch  {
        $('#game').textContent = 'Impossible de charger la dictée. Recharge la page pour réessayer.';
    }
}
init();
