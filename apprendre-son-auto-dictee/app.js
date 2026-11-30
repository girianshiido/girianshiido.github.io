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
function stop() {
    if (currentAudio) {
        currentAudio.pause();
        currentAudio.removeAttribute('src');
        currentAudio = null;
    }
    if (audioURL) {
        URL.revokeObjectURL(audioURL);
        audioURL = null;
    }
    document.querySelectorAll('.reading').forEach((e)=>e.classList.remove('reading'));
}
function playClip(data, clip, el) {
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
    player.playbackRate = Number($('#speed').value);
    player.onplaying = ()=>{
        if (currentAudio === player) el?.classList.add('reading');
    };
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
    full.disabled = true;
    full.onclick = null;
    $('#voice-status').textContent = 'Chargement de la voix…';
    try {
        const readIndex = async (fresh = false)=>{
            const r = await fetch('assets/voix/index.json' + (fresh ? '?actualiser=1' : ''), {
                cache: fresh ? 'no-store' : 'default'
            });
            if (!r.ok) throw Error();
            return await r.json();
        };
        let index = await readIndex();
        if (!index.dictations[id]) index = await readIndex(true);
        const pack = index.dictations[id];
        const [speech, letters] = await Promise.all([
            packBytes(pack),
            packBytes(index.letters)
        ]);
        if (session !== voiceSession) return;
        full.onclick = ()=>playClip(speech, pack.clips.full);
        full.disabled = false;
        for (const button of parts){
            button.onclick = ()=>playClip(speech, pack.clips['part-' + button.dataset.sentence], button.parentElement);
            button.disabled = false;
        }
        const picker = $('#voice-word');
        const wordButton = $('#listen-word');
        const letterButtons = $('#voice-letters');
        for (const key of Object.keys(pack.clips).filter((key)=>key.startsWith('word-'))){
            picker.add(new Option(key.slice(5), key.slice(5)));
        }
        picker.disabled = false;
        picker.onchange = ()=>{
            stop();
            wordButton.disabled = !picker.value;
            letterButtons.textContent = '';
            for (const letter of picker.value){
                const clip = index.letters.clips[letter];
                if (!clip) continue;
                const b = document.createElement('button');
                b.type = 'button';
                b.textContent = letter;
                b.setAttribute('aria-label', 'Écouter ' + (letter === '’' ? 'l’apostrophe' : letter === '-' ? 'le trait d’union' : letter));
                b.onclick = ()=>playClip(letters, clip);
                letterButtons.append(b);
            }
        };
        wordButton.onclick = ()=>{
            if (picker.value) playClip(speech, pack.clips['word-' + picker.value]);
        };
        $('#voice-status').textContent = '';
    } catch  {
        if (session !== voiceSession) return;
        $('#voice-status').textContent = 'Voix indisponible. Rouvre le jeu avec Internet pour la télécharger.';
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
function render() {
    stop();
    voiceSession++;
    $('#voice-status').textContent = '';
    renderIllustration();
    $('.audio').hidden = mode !== 'learn';
    $('#feedback').textContent = '';
    $('#title').textContent = current.title;
    $('#step').textContent = mode === 'learn' ? 'JE LIS, J’ÉCOUTE, JE MÉMORISE' : mode === 'order' ? 'LE PUZZLE DES MOTS' : 'À MOI DE JOUER';
    document.querySelectorAll('[data-mode]').forEach((b)=>{
        b.classList.toggle('active', b.dataset.mode === mode);
        b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
    });
    stars();
    const g = $('#game');
    if (mode === 'learn') {
        g.innerHTML = `<p class="hint">Lis chaque phrase. Écoute-la, puis essaie de la dire sans regarder.</p><div id="sentences">${current.sentences.map((s, i)=>`<section class="sentence"><span class="text ${hidden ? 'hidden' : ''}">${escapeHTML(s)}</span><button data-sentence="${i}" disabled>🔊 ${current.includeTitle && i === 0 ? "Écouter le titre" : "Écouter cette phrase"}</button></section>`).join('')}</div><details class="voice-workshop" ${hidden ? 'hidden' : ''}><summary>Écouter les mots et les lettres</summary><div class="voice-choice"><select id="voice-word" aria-label="Choisir un mot" disabled><option value="">Choisir un mot…</option></select><button id="listen-word" disabled>▶ Écouter le mot</button></div><div id="voice-letters" aria-label="Lettres à écouter"></div></details><div class="actions"><button id="hide">${hidden ? '👀 Montrer' : '🙈 Cacher'} le texte</button><button id="learned" class="primary">Je connais ma dictée ★</button></div>`;
        void prepareVoices(current.id);
        $('#hide').onclick = ()=>{
            hidden = !hidden;
            render();
        };
        $('#learned').onclick = ()=>{
            award();
            $('#feedback').innerHTML = '<span class="success">★ Première étape réussie !</span><br>Essaie maintenant le puzzle des mots.';
        };
    }
    if (mode === 'order') {
        g.innerHTML = `<p class="hint">Touche les mots de la réserve : ils s’ajoutent dans ton texte. Pour corriger, touche un mot de ta réponse.</p><div class="progress-row"><span id="count"></span><span>Ton texte prend forme ✨</span></div><progress id="progress" max="1" value="0"></progress><div class="puzzle-layout"><section class="composition"><h3>Ma dictée</h3><div id="answer" aria-label="Ma réponse"></div><div id="editbar" class="editbar"></div></section><section class="reserve"><h3>Les mots à placer <span id="remaining"></span></h3><div class="bank" id="bank"></div></section></div><div class="actions"><button id="check" class="primary">✓ Vérifier mon texte</button><button id="undo">↶ Dernier mot</button><button id="reset">↻ Recommencer</button></div>`;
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
            resetOrder();
            drawWords();
        };
    }
    if (mode === 'write') {
        g.innerHTML = `<p class="hint">Commence par le titre, puis écris une phrase à la fois. Tout sera vérifié ensemble.</p><div class="writing-pages">${current.sentences.map((s, i)=>`<section class="writing-card"><div class="writing-heading"><label for="draft-${i}"><span class="number">${current.includeTitle && i === 0 ? "T" : current.includeTitle ? i : i + 1}</span> ${current.includeTitle && i === 0 ? "Le titre" : "Phrase " + (current.includeTitle ? i : i + 1)}</label></div><textarea id="draft-${i}" data-part="${i}" rows="${current.includeTitle && i === 0 ? 1 : 3}" placeholder="${current.includeTitle && i === 0 ? "Le titre…" : "Écris la phrase ici…"}" spellcheck="false" autocorrect="off" autocapitalize="off" autocomplete="off"></textarea>${i < current.sentences.length - 1 ? `<button class="next-sentence" data-next="${i + 1}">Phrase suivante ↓</button>` : ''}</section>`).join('')}</div><div class="actions"><button id="correct" class="primary">✓ Vérifier ma dictée</button><button id="clear">Recommencer</button></div>`;
        const parts = draft.split('\n');
        g.querySelectorAll('[data-part]').forEach((t, i)=>{
            t.value = parts[i] || '';
            t.oninput = ()=>{
                draft = Array.from(g.querySelectorAll('[data-part]')).map((t)=>t.value.replace(/\n/g, ' ')).join('\n');
                $('#feedback').textContent = '';
            };
        });
        g.querySelectorAll('[data-next]').forEach((b)=>b.onclick = ()=>$('#draft-' + b.dataset.next).focus());
        $('#correct').onclick = checkWriting;
        $('#clear').onclick = ()=>{
            if (draft.trim() && !confirm('Effacer ta dictée pour recommencer ?')) return;
            draft = '';
            render();
        };
    }
}
function drawWords() {
    const answer = $('#answer');
    answer.innerHTML = selected.length ? '' : '<span class="empty-answer">Ta dictée commence ici…<br><small>Choisis ton premier mot dans la réserve ↓</small></span>';
    const titleWords = current.title.trim().split(/\s+/);
    const titleComplete = !!current.includeTitle && selected.length >= titleWords.length && titleWords.every((w, i)=>words[selected[i]] === w);
    selected.forEach((n, i)=>{
        if (i === cursor) answer.insertAdjacentHTML('beforeend', '<span class="caret" aria-hidden="true"></span>');
        answer.insertAdjacentHTML('beforeend', `<button class="word placed ${i === activeWord ? 'chosen' : ''}" data-position="${i}" aria-pressed="${i === activeWord}">${escapeHTML(words[n])}</button>`);
        if (titleComplete && i === titleWords.length - 1) answer.insertAdjacentHTML('beforeend', '<span class="title-break" aria-hidden="true"></span>');
    });
    if (selected.length && cursor === selected.length) answer.insertAdjacentHTML('beforeend', '<span class="caret" aria-hidden="true"></span>');
    answer.querySelectorAll('[data-position]').forEach((b)=>b.onclick = ()=>{
            activeWord = Number(b.dataset.position);
            cursor = activeWord + 1;
            drawWords();
        });
    $('#bank').innerHTML = bank.map((n)=>`<button class="word" data-id="${n}" aria-label="Ajouter ${escapeHTML(words[n])}">${escapeHTML(words[n])}<span class="add-mark" aria-hidden="true">+</span></button>`).join('') || '<p class="bank-empty">Tous les mots sont placés. À toi de vérifier !</p>';
    $('#bank').querySelectorAll('button').forEach((b)=>b.onclick = ()=>{
            const n = Number(b.dataset.id);
            bank.splice(bank.indexOf(n), 1);
            selected.splice(cursor, 0, n);
            cursor++;
            activeWord = -1;
            drawWords();
        });
    $('#editbar').innerHTML = activeWord < 0 ? '<span class="hint">Le trait violet indique où arrive le prochain mot.</span>' : `<span class="edit-label">${escapeHTML(words[selected[activeWord]])}</span><button id="left" aria-label="Déplacer le mot à gauche" ${activeWord === 0 ? 'disabled' : ''}>←</button><button id="right" aria-label="Déplacer le mot à droite" ${activeWord === selected.length - 1 ? 'disabled' : ''}>→</button><button id="remove">Retirer</button><button id="end">Ajouter à la fin</button><small>Le prochain mot sera inséré juste après le mot sélectionné.</small>`;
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
        ])$('#' + id).onclick = ()=>{
            const next = activeWord + delta;
            [selected[activeWord], selected[next]] = [
                selected[next],
                selected[activeWord]
            ];
            activeWord = next;
            cursor = next + 1;
            drawWords();
        };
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
    $('#progress').value = selected.length / words.length;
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
        const exists = dictations.some((d)=>d.id === previousId);
        $('#dictation').innerHTML = dictations.map((d)=>`<option value="${escapeHTML(d.id)}">${escapeHTML(d.label)}</option>`).join('');
        if (previousId && exists) $('#dictation').value = previousId;
        if (!current || !exists) {
            current = dictations[0];
            draft = '';
            hidden = false;
            resetOrder();
            if (previousId) render();
        }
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
        $('#stop').onclick = stop;
        window.addEventListener('pagehide', stop);
        document.addEventListener('visibilitychange', ()=>{
            if (document.visibilityState === 'visible' && Date.now() - lastCatalogCheck > 60000) void refreshDictations();
        });
        window.addEventListener('online', ()=>{
            void refreshDictations();
        });
        resetOrder();
        render();
    } catch  {
        $('#game').textContent = 'Impossible de charger la dictée. Recharge la page pour réessayer.';
    }
}
init();
