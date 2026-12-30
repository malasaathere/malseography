// Fills each place on the journey with Maleesha's real content from data.js,
// and opens a gallery for each kind of work from the Projects place.
// Short first; the detail opens when someone asks for it.
(function () {
    const D = window.PORTFOLIO_DATA || (typeof PORTFOLIO_DATA !== 'undefined' ? PORTFOLIO_DATA : null);
    if (!D) return;
    const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const more = (label, html) => `<details class="place-more"><summary>${esc(label)}</summary><div class="more-body">${html}</div></details>`;
    const head = (id, kicker, title, text) =>
        `<p class="place-kicker">${esc(kicker)}</p><h2 class="place-title" id="${id}-title">${title}</h2>${text ? `<p class="place-text">${text}</p>` : ''}`;
    const list = items => `<ul class="place-list">${items.join('')}</ul>`;
    // a work's link: a Drive folder holds the whole set, a Drive file the piece itself, anything else is the project
    const linkWords = url => /^https?:\/\/drive\.google\.com\//.test(url) ? (/\/folders\//.test(url) ? 'See the full set on Drive' : 'See it on Drive') : 'Open the project';
    const ext = url => /^https?:/.test(url) ? ' target="_blank" rel="noopener"' : '';
    const pad = n => String(n).padStart(2, '0');

    // ---------- the works published from the studio (works.js) take the place of the ones in data.js ----------
    const pub = window.PUBLISHED_WORKS;
    if (pub) {
        D.galleries = pub.galleries.map(g => ({ ...g, items: g.items.filter(Boolean) }));   // empty tiles are the studio's own; visitors only see works
        D.showcase = { ...D.showcase, carousel: pub.orbit.map(id => {
            const g = D.galleries.find(x => x.items.some(w => w.id === id)), w = g?.items.find(x => x.id === id);
            return w ? { id, image: w.cover?.file || w.image, label: w.title, type: w.orbitType || g.title, year: w.year || '', gallery: g.id, caseStudy: w.caseStudy } : null;
        }).filter(Boolean) };
    }

    // ---------- the galleries: one per kind of work, plus the case studies ----------
    const cats = Object.fromEntries((D.portfolioCategories || []).map(c => [c.id, c]));
    const galleries = (D.galleries || []).map(g => ({ ...g, cat: cats[g.id] || {} }));
    // case studies stay in data.js; the works that have one still open it in their gallery view
    const caseGallery = ({
        id: 'cases', title: 'Case studies', 
        cat: { description: 'The thinking behind the work: the problem, what it needed, how I approached it and what came out of it.' },
        items: (D.projects || []).map(p => ({ title: p.title, type: (p.tags || []).join(' · '), year: '', image: p.image, caseStudy: p.id }))
    });
    const byId = Object.fromEntries(galleries.concat(caseGallery).map(g => [g.id, g]));
    // the works that orbit him: every kind in Projects, and only photographs in Photography
    // a category's works for its own scene: every work with a picture (one labelled placeholder while there is none, so the scene is never empty)
    const worksOf = (id, empty) => {
        const g = byId[id] || { items: [] };
        const w = g.items.filter(i => i.title && (i.image || i.cover || i.thumb)).map(i => ({ id: i.id, image: (id === 'photography' ? i.thumb : i.cover)?.file || i.image, label: i.title, type: i.type || g.title, year: i.year || '', gallery: id, caseStudy: i.caseStudy, video: i.video }));
        if (!w.length) w.push({ image: '', label: empty, type: 'Placeholder', year: '', gallery: id, placeholder: true });
        return w;
    };
    const photos = worksOf('photography', 'A new photograph lands here');
    window.JOURNEY_WORKS = { projects: (D.showcase?.carousel || []).filter(w => w.image && byId[w.gallery] && w.gallery !== 'cases'), photography: photos,
        uiux: worksOf('uiux', 'A new interface lands here'), graphic: worksOf('graphic', 'A new design lands here'), video: worksOf('video', 'A new film lands here') };
    // categories with their own scene inside chapter five (the rest open their gallery until their picture arrives)
    const SUBS = {
        uiux: { kicker: 'UI/UX Design', title: 'Shaped around <em>people.</em>', text: 'Interfaces, flows and prototypes, arranged until they feel simple to use.' },
        graphic: { kicker: 'Graphic Design', title: 'Colour with <em>a purpose.</em>', text: 'Identities, campaigns and visuals for brands and events.' },
        video: { kicker: 'Video Editing', title: 'Stories <em>in motion.</em>', text: 'Films and edits, cut for feeling and pace.' },
        photography: { kicker: 'Photography', title: 'Through my <em>lens.</em>', text: 'Portraits, events and quiet moments, found in natural light.' }
    };
    window.JOURNEY_SUBS = Object.keys(SUBS);
    const count = g => g.items.filter(i => i.title).length;

    const fill = {
        story: () => head('story', 'Chapter one', 'The story <em>so far.</em>',
            'I study IT at the University of Kelaniya, and I work where design, motion and well-built software meet.') +
            more('Read my story', `<p>${esc(D.about.intro)}</p>` + list(D.about.lenses.map(l => `<li><h3>${esc(l.title)}</h3><p>${esc(l.description)}</p></li>`))),

        expertise: () => head('expertise', 'Chapter two', 'What I <em>make.</em>', 'Four crafts, one eye for detail.') +
            D.skills.map(s => more(s.title, `<p>${esc(s.description)}</p><p class="tags">${s.focus.map(esc).join(' · ')}</p>`)).join('') +
            more('Tools I use', `<p class="tags">${D.tools.map(t => esc(t.name)).join(' · ')}</p>`),

        interests: () => head('interests', 'Chapter three', 'Where my <em>curiosity</em> goes.', 'Beyond the visuals, I love how systems work, and how to keep them safe.') +
            D.interests.map(s => more(s.title, `<p>${esc(s.description)}</p><p class="tags">${s.focus.map(esc).join(' · ')}</p>`)).join(''),

        experience: () => head('experience', 'Chapter four', 'The path <em>so far.</em>', '') +
            list(D.timeline.map(e => `<li class="tl"><span class="tl-year">${esc(e.year)}</span>${more(e.title, `<p class="tl-org">${esc(e.institution)}</p><p>${esc(e.description)}</p>`)}</li>`)),

        projects: () => head('projects', 'Chapter five', 'Works in <em>orbit.</em>', 'Interfaces, brand visuals, films and photographs. Choose a world to step inside.') +
            `<ul class="doors">${galleries.map((g, i) => `<li><button type="button" class="door" data-gallery="${esc(g.id)}">
                <span class="door-n">${pad(i + 1)}</span><span class="door-t">${esc(g.title)}</span><span class="door-c">${count(g)} ${count(g) === 1 ? 'work' : 'works'}</span></button></li>`).join('')}</ul>`,

        recent: () => head('recent', 'Chapter six', 'Fresh from the <em>workshop.</em>', 'What I have been building lately.') +
            list(D.repos.map(r => `<li><a class="place-link" href="${esc(r.url)}"${ext(r.url)}>${esc(r.title)}</a>${more('About it', `<p>${esc(r.description)}</p>`)}</li>`)) +
            `<p><a class="place-link" href="${esc(D.githubProfileUrl)}"${ext(D.githubProfileUrl)}>All of my code on GitHub</a></p>`,

        contact: () => head('contact', 'The last chapter', 'Let\u2019s make something <em>new.</em>', 'Tell me about your idea, big or small.') +
            `<p class="mail"><a href="mailto:${esc(D.personal.email)}">${esc(D.personal.email)}</a></p>` +
            `<p class="mail"><a href="mailto:${esc(D.personal.secondaryEmail)}">${esc(D.personal.secondaryEmail)}</a></p>` +
            `<p class="socials">${D.personal.socials.map(s => `<a href="${esc(s.url)}"${ext(s.url)}>${esc(s.name)}</a>`).join('')}</p>` +
            `<p class="copyright">\u00a9 ${new Date().getFullYear()} Malseography. All rights reserved. Please don\u2019t use or copy any work without permission.</p>`
    };
    document.querySelectorAll('[data-fill]').forEach(el => { const f = fill[el.dataset.fill]; if (f) el.innerHTML = f(); });
    // words long enough to scroll get a soft fade at their edges and a quiet veil behind them
    const scrolly = () => document.querySelectorAll('.place-copy').forEach(b => b.classList.toggle('is-scrolly', b.scrollHeight > b.clientHeight + 60 && getComputedStyle(b).overflowY !== 'visible'));
    document.addEventListener('toggle', () => requestAnimationFrame(scrolly), true);
    window.addEventListener('resize', scrolly); setTimeout(scrolly, 300);
    // a computer (fine pointer, wide window) gets the smoother desktop drop-downs; phones and tablets keep theirs
    const desk = matchMedia('(min-width: 701px) and (hover: hover) and (pointer: fine)').matches;
    // a longer list of interests reads as a compact list: opening one closes the one that was open
    document.querySelectorAll('[data-fill="interests"]').forEach(box => box.addEventListener('toggle', e => {
        if (desk) return;
        if (e.target.open) box.querySelectorAll('details[open]').forEach(d => { if (d !== e.target) d.open = false; });
    }, true));

    // portrait phones (Maleesa, Dec 27): one drop-down open at a time; once one opens, the chapter's words may use the
    // whole screen under the top bar, with the opened row brought into view; leaving the chapter closes them again
    const tall = matchMedia('(max-width: 700px) and (orientation: portrait)');
    const expand = box => box.classList.toggle('is-expanded', tall.matches && !!box.querySelector('details[open]'));
    document.querySelectorAll('main .stage:not(#world):not(#contact):not(#projects) .place-copy').forEach(box => box.addEventListener('toggle', e => {
        if (desk || !tall.matches || !(e.target instanceof HTMLDetailsElement)) return;
        if (e.target.open) box.querySelectorAll('details[open]').forEach(d => { if (d !== e.target) d.open = false; });
        expand(box); glide(box);
        if (e.target.open) setTimeout(() => {   // after the box has risen: the opened row near the top of the words
            const r = e.target.getBoundingClientRect(), b = box.getBoundingClientRect();
            box.scrollTo({ top: box.scrollTop + r.top - b.top - 40, behavior: 'smooth' });
        }, 560);
    }, true));
    // the words glide to their new places instead of jumping (where each line was a moment ago, eased to where it is now)
    const was = new WeakMap();
    const mark = box => was.set(box, [...box.children].map(c => c.getBoundingClientRect().top));
    document.addEventListener('click', e => { const box = e.target.closest?.('summary') && e.target.closest('.place-copy'); if (box && tall.matches) mark(box); }, true);
    function glide(box) {
        const before = was.get(box); was.delete(box); if (!before || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        [...box.children].forEach((c, k) => { const dy = (before[k] ?? 0) - c.getBoundingClientRect().top;
            if (Math.abs(dy) > 1) c.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 600, easing: 'cubic-bezier(.3, .7, .2, 1)' }); });
    }
    // desktop only (Maleesa, Dec 28; phones keep the version above exactly as it was): one drop-down open at a time in each chapter. Butter-smooth: only opacity and
    // position are ever animated (never height, which re-lays the page out on every frame). The open one fades away,
    // then every line glides from where it was to where it now belongs while the new text fades in.
    // computers (Dec 28): each chapter's words keep their top edge where it is when a drop-down opens or closes, so the
    // title and everything above the drop-down never move; only the lines below it make room (the box was centred on
    // its own height, so every open or close slid the whole column up or down through the edge fade)
    const anchor = () => { if (!desk) return;
        document.querySelectorAll('main .stage:not(#forest):not(#contact):not(#projects):not([data-side="center"]) .place-copy').forEach(b => {
            if (b.querySelector('details[open]')) return;
            b.classList.remove('is-anchored'); b.style.setProperty('--h0', b.offsetHeight + 'px'); b.classList.add('is-anchored'); }); };
    setTimeout(anchor, 300); document.fonts?.ready.then(anchor); window.addEventListener('resize', anchor);
    // portrait phones (Maleesa, Dec 28): the opening chapter's words stay exactly where they are when "More about this
    // world" opens; the box is held by its closed height, so the paragraph simply appears below the line, nothing moves
    const hold = () => { if (desk || !tall.matches) return;
        document.querySelectorAll('#world .place-copy').forEach(b => { if (b.querySelector('details[open]')) return;
            b.style.setProperty('--h0', b.offsetHeight + 'px'); }); };
    window.addEventListener('resize', hold); setTimeout(hold, 400); document.fonts?.ready.then(hold);
    // computers (Maleesa, Dec 28): the chapter's dark veil shows only while one of its drop-downs is open
    document.addEventListener('toggle', e => { if (!desk || !(e.target instanceof HTMLDetailsElement)) return;
        const sc = e.target.closest('.stage-copy'); if (sc) sc.classList.toggle('has-open', !!sc.querySelector('details[open]')); }, true);
    const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
    const EASE = 'cubic-bezier(.22, 1, .36, 1)';   // the same long, soft ease-out as the words' entrance
    const body = d => [...d.children].filter(c => c.tagName !== 'SUMMARY');
    const wasD = new WeakMap();
    const markD = box => wasD.set(box, { tops: [...box.querySelectorAll(':scope > *, :scope > * > *, details > summary')].map(c => [c, c.getBoundingClientRect().top]) });
    function glideD(box) {
        const before = wasD.get(box); wasD.delete(box); if (!before || calm()) return;
        before.tops.forEach(([c, top]) => { if (!c.isConnected || c.closest('details:not([open]) > :not(summary)')) return;
            const dy = top - c.getBoundingClientRect().top;
            if (Math.abs(dy) > 0.5 && !c.parentElement.closest('[data-gliding]')) { c.dataset.gliding = '1';
                const a = c.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: 760, easing: EASE });
                a.onfinish = a.oncancel = () => delete c.dataset.gliding; } });
    }
    const fadeOut = (d, ms) => Promise.all(body(d).map(c => c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'cubic-bezier(.4, 0, .6, 1)', fill: 'forwards' }).finished.catch(() => {})));
    const settle = d => body(d).forEach(c => c.getAnimations().forEach(a => a.cancel()));
    let busy = false;
    document.addEventListener('click', async e => { if (!desk) return;
        const sm = e.target.closest?.('.place-copy details > summary'); if (!sm) return;
        const d = sm.parentElement, box = sm.closest('.place-copy');
        e.preventDefault(); if (busy) return; busy = true;
        const others = [...box.querySelectorAll('details[open]')].filter(x => x !== d && !x.contains(d) && !d.contains(x));
        const closing = d.open ? [d, ...others] : others;
        if (!calm() && closing.length) { closing.forEach(x => fadeOut(x, 240)); await new Promise(r => setTimeout(r, 240)); }
        markD(box);
        closing.forEach(x => { x.open = false; settle(x); });
        if (!closing.includes(d)) d.open = true;
        busy = false;
    }, true);
    document.querySelectorAll('.place-copy').forEach(box => box.addEventListener('toggle', e => {
        if (!desk || !(e.target instanceof HTMLDetailsElement)) return;
        const d = e.target, phone = box.closest('main') && !box.closest('#world, #contact, #projects') && tall.matches;
        if (phone) expand(box);
        glideD(box);
        if (!d.open) return;
        if (!calm()) body(d).forEach(c => c.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 700, delay: 200, easing: EASE, fill: 'backwards' }));
        if (phone) setTimeout(() => {   // the opened row near the top of the words
            const r = d.getBoundingClientRect(), b = box.getBoundingClientRect();
            box.scrollTo({ top: box.scrollTop + r.top - b.top - 40, behavior: 'smooth' });
        }, 640);
    }, true));
    const shut = () => { if (!tall.matches) return;
        document.querySelectorAll('.place-copy.is-expanded').forEach(box => {
            const st = box.closest('[data-stage]').getBoundingClientRect();
            if (st.top > innerHeight * 0.5 || st.bottom < innerHeight * 0.5) {
                box.querySelectorAll('details[open]').forEach(d => d.open = false); box.scrollTop = 0; expand(box); }
        }); };
    window.addEventListener('scroll', shut, { passive: true });

    // arriving in a chapter: its words ease in, one line after another (once each time you come to it)
    let hereStage = null;
    const arrive = () => {
        const mid = innerHeight * 0.5;
        // on a computer: the chapter whose words are starting to show, so the easing runs while you can see it
        const st = [...document.querySelectorAll('main [data-stage]')].find(s => { const r = s.getBoundingClientRect(), t = -r.top / r.height;
            return desk ? t >= 0.015 && t < 0.8 : r.top <= mid && r.bottom > mid; });
        if (st === hereStage) return;
        if (hereStage) hereStage.classList.remove('is-arriving');
        hereStage = st || null;
        if (st && st.id !== 'forest') { void st.offsetWidth; st.classList.add('is-arriving'); }
    };
    window.addEventListener('scroll', arrive, { passive: true }); setTimeout(arrive, 400);

    // phones: each place shows only its short line; the detail opens in a sheet, so the text never sits on him
    document.querySelectorAll('.place-copy').forEach(el => {
        if (el.closest('#contact') || el.closest('#projects') || el.closest('#sub')) return;
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'sheet-toggle';
        btn.setAttribute('aria-expanded', 'false');
        btn.textContent = 'Open the details';
        btn.addEventListener('click', () => {
            const open = el.classList.toggle('is-open');
            btn.setAttribute('aria-expanded', String(open));
            btn.textContent = open ? 'Close the details' : 'Open the details';
        });
        const title = el.querySelector('.place-text') || el.querySelector('.place-title');
        title.after(btn);
    });

    // ---------- the work in focus on each orbit ----------
    Object.entries(window.JOURNEY_WORKS).forEach(([key, works]) => {
        const stageCopy = document.querySelector(SUBS[key] ? '#sub .stage-copy' : '#' + key + ' .stage-copy');
        if (!stageCopy || !works.length) return;
        const cap = document.createElement('div');
        cap.className = 'work-caption'; cap.dataset.key = key;
        cap.setAttribute('aria-live', 'polite');
        cap.innerHTML = `<p class="wc-n"><span class="wc-i">01</span> / ${pad(works.length)}</p>
            <ol class="wc-ticks" aria-hidden="true">${works.map(() => '<li></li>').join('')}</ol>
            <p class="wc-type"></p><p class="wc-title"></p><button type="button" class="wc-open">View this work</button>
            <p class="wc-hint" aria-hidden="true">Drag, swipe or use the arrow keys</p>`;
        stageCopy.appendChild(cap);
        const ticks = [...cap.querySelectorAll('.wc-ticks li')];
        const show = i => {
            const w = works[i]; if (!w) return;
            cap.dataset.i = i;
            cap.classList.toggle('is-placeholder', !!w.placeholder);
            cap.querySelector('.wc-i').textContent = pad(i + 1);
            cap.querySelector('.wc-type').textContent = [w.type, w.year].filter(Boolean).join(' · ');
            cap.querySelector('.wc-title').textContent = w.label;
            cap.querySelector('.wc-open').textContent = w.placeholder ? 'See the gallery' : 'View this work';
            ticks.forEach((t, k) => t.classList.toggle('is-on', k === i));
            cap.classList.remove('is-new'); void cap.offsetWidth; cap.classList.add('is-new');
        };
        show(0);
        window.addEventListener('workfocus', e => { if ((e.detail.key || 'projects') === key) show(e.detail.i); });
        cap.querySelector('.wc-open').addEventListener('click', () => openWork(key, +cap.dataset.i || 0));
    });
    // a work opens out of the ring into its gallery's large view, and goes back to its place on close
    let fromOrbit = null;
    function openWork(key, i) {
        const w = window.JOURNEY_WORKS[key]?.[i]; if (!w) return;
        const g = byId[w.gallery] || galleries[0];
        if (w.placeholder) { fromOrbit = null; return openGallery(g.id); }
        let k = g.items.filter(x => x.title).findIndex(it => w.id ? it.id === w.id : it.image === w.image || it.title === w.label);
        const from = window.__orbit?.rectOf(key, i);
        openGallery(g.id, k >= 0 ? k : null);
        const img = dlg.querySelector('.v-media img');
        if (!from || !img || matchMedia('(prefers-reduced-motion: reduce)').matches) { fromOrbit = null; return; }
        fromOrbit = { key, i };
        flip(w.image, from, img, true);
    }
    function flip(src, from, target, opening) {
        const to = target.getBoundingClientRect();
        if (!to.width || !from) return;
        const ghost = document.createElement('img');
        ghost.src = src; ghost.className = 'flip-ghost'; ghost.alt = '';
        const a = opening ? from : to, b = opening ? to : from;
        Object.assign(ghost.style, { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px' });
        (opening ? dlg : document.body).appendChild(ghost);
        if (opening) target.style.opacity = '0';
        const sx = a.width / b.width, sy = a.height / b.height;
        const anim = ghost.animate([
            { transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${sx}, ${sy})`, borderRadius: '10px', opacity: opening ? 0.9 : 1 },
            { transform: 'none', borderRadius: '16px', opacity: opening ? 1 : 0.0 }
        ], { duration: opening ? 650 : 560, easing: 'cubic-bezier(.2,.7,.2,1)' });
        anim.onfinish = () => { if (opening) target.style.opacity = ''; ghost.remove(); };
    }
    window.addEventListener('workopen', e => openWork(e.detail.key || 'projects', e.detail.i));
    // pointing at a door brings its works forward on the ring
    document.addEventListener('pointerover', e => { const d = e.target.closest?.('.door'); if (d) window.dispatchEvent(new CustomEvent('orbithighlight', { detail: { id: d.dataset.gallery } })); });
    document.addEventListener('pointerout', e => { const d = e.target.closest?.('.door'); if (d && !d.contains(e.relatedTarget)) window.dispatchEvent(new CustomEvent('orbithighlight', { detail: null })); });
    document.addEventListener('focusin', e => { const d = e.target.closest?.('.door'); window.dispatchEvent(new CustomEvent('orbithighlight', { detail: d ? { id: d.dataset.gallery } : null })); });

    // ---------- the gallery: a room for each kind of work ----------
    const dlg = document.createElement('dialog');
    dlg.className = 'gallery';
    dlg.setAttribute('aria-labelledby', 'gal-title');
    document.body.appendChild(dlg);
    let cur = null, view = null, opener = null;

    const tile = it => {
        const meta = [it.type, it.year].filter(Boolean).join(' · ');
        const still = it.thumb?.file || it.image;
        const media = still
            ? `<img src="${esc(still)}" alt="" loading="lazy">`
            : `<span class="tile-blank"><em>${esc(it.title)}</em><small>Image to come</small></span>`;
        return `<li><button type="button" class="tile" data-i="${cur.items.filter(x => x.title).indexOf(it)}">${media}${it.video ? '<span class="tile-play" aria-hidden="true"></span>' : ''}
            <span class="tile-cap"><span class="tile-t">${esc(it.title)}</span>${meta ? `<span class="tile-m">${esc(meta)}</span>` : ''}</span></button></li>`;
    };
    const placeholder = () => `<li class="ph" aria-label="Placeholder for a future work"><span class="ph-in"><i aria-hidden="true"></i><em>A new piece lands here</em><small>Placeholder</small></span></li>`;

    // inside a category's scene, closing a gallery goes back to that scene, so say so
    const closeBtn = () => document.documentElement.classList.contains('in-sub')
        ? `<button type="button" class="g-close is-back"><span class="back-ar" aria-hidden="true"><svg viewBox="0 0 16 16" width="14" height="14"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span>Back to the scene</span></button>`
        : `<button type="button" class="g-close" aria-label="Close the gallery">Close</button>`;
    function renderGrid() {
        const g = cur, c = g.cat;
        const tabs = galleries.map(x => `<button type="button" class="gtab${x.id === g.id ? ' is-on' : ''}" data-gallery="${esc(x.id)}"${x.id === g.id ? ' aria-current="true"' : ''}>${esc(x.title)}</button>`).join('');
        dlg.innerHTML = `<div class="g-shell">
            <header class="g-head">
                <nav class="g-tabs" aria-label="Galleries">${tabs}</nav>
                ${closeBtn()}
            </header>
            <div class="g-intro">
                <p class="place-kicker">${pad(galleries.indexOf(g) + 1)} / ${pad(galleries.length)} · Gallery</p>
                <h2 class="g-title" id="gal-title">${esc(g.title)}</h2>
                ${c.description ? `<p class="g-text">${esc(c.description)}</p>` : ''}
                ${c.link ? `<p><a class="place-link" href="${esc(c.link)}"${ext(c.link)}>${esc(c.linkLabel || 'See more')}</a></p>` : ''}
            </div>
            <ul class="g-grid${g.id === 'photography' ? ' is-tall' : ''}">${g.items.filter(x => x.title).map(tile).join('') || placeholder()}</ul>
        </div>`;
        view = null;
    }

    // the parts of a work's story, with headings that suit a photograph (the studio shows the same ones)
    const STORY = [['problem', 'The problem', 'The moment'], ['requirements', 'What it needed', 'The light'], ['approach', 'How I approached it', 'The frame'], ['outcome', 'What came out of it', 'The result']];
    const embed = url => {
        let m;
        if ((m = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{6,})/))) return `https://www.youtube-nocookie.com/embed/${m[1]}`;
        if ((m = url.match(/vimeo\.com\/(\d+)/))) return `https://player.vimeo.com/video/${m[1]}`;
        if ((m = url.match(/drive\.google\.com\/file\/d\/([\w-]+)/))) return `https://drive.google.com/file/d/${m[1]}/preview`;
        return null;
    };
    function media(it) {
        if (it.video) {
            const e = embed(it.video);
            if (e) return `<iframe src="${esc(e)}" title="${esc(it.title)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>`;
            return `<video src="${esc(it.video)}" ${it.poster || it.image ? `poster="${esc(it.poster || it.image)}"` : ''} controls playsinline preload="metadata"></video>`;
        }
        const still = it.image || it.thumb?.file || it.cover?.file;
        if (still) return `<img src="${esc(still)}" alt="${esc(it.title)}">`;
        return `<span class="tile-blank is-big"><em>${esc(it.title)}</em><small>Image to come</small></span>`;
    }
    function renderView(i) {
        const g = cur, items = g.items.filter(x => x.title), it = items[i];
        if (!it) return renderGrid();
        view = i;
        const p = it.caseStudy != null ? (D.projects || []).find(x => x.id === it.caseStudy) : null;
        const meta = [it.type, it.year].filter(Boolean).join(' · ');
        const note = g.id === 'video' && !it.video ? `<p class="v-note">The film itself will play here soon.${g.cat.link ? ` Until then, <a class="place-link" href="${esc(g.cat.link)}"${ext(g.cat.link)}>watch it on Drive</a>.` : ''}</p>` : '';
        // a published work tells only its own story; the case studies in data.js are for works listed there
        const told = it.story || (!pub && p?.details) || {};
        const study = STORY.map(([k, h, hPhoto]) => told[k] ? `<section><h3>${g.id === 'photography' ? hPhoto : h}</h3><p>${esc(told[k])}</p></section>` : '').join('');
        const desc = it.description || (!pub && p ? p.description : '');
        dlg.querySelector('.g-shell').innerHTML = `
            <header class="g-head">
                <button type="button" class="g-back">All ${esc(g.title)}</button>
                ${closeBtn()}
            </header>
            <article class="v${study ? ' has-study' : ''}" aria-labelledby="v-title">
                <figure class="v-media">${media(it)}</figure>
                <div class="v-info">
                    <p class="place-kicker">${pad(i + 1)} / ${pad(items.length)}${meta ? ` · ${esc(meta)}` : ''}</p>
                    <h2 class="g-title" id="v-title">${esc(it.title)}</h2>
                    ${desc ? `<p class="g-text">${esc(desc)}</p>` : ''}
                    ${note}
                    ${it.url ? `<p><a class="place-link" href="${esc(it.url)}"${ext(it.url)}>${linkWords(it.url)}</a></p>` : ''}
                    <div class="v-nav">
                        <button type="button" class="v-prev" ${i === 0 ? 'disabled' : ''}>Previous</button>
                        <button type="button" class="v-next" ${i === items.length - 1 ? 'disabled' : ''}>Next</button>
                    </div>
                </div>
                ${study ? `<div class="v-study">${study}</div>` : ''}
            </article>`;
        dlg.querySelector('.g-back').focus();
    }

    function openGallery(id, i = null) {
        cur = byId[id] || galleries[0];
        if (!dlg.open) { opener = document.activeElement; dlg.showModal(); document.documentElement.classList.add('gallery-open'); }
        renderGrid();
        if (i != null) renderView(i); else dlg.querySelector('.g-close').focus();
    }
    dlg.addEventListener('click', e => {
        const t = e.target.closest('button');
        if (e.target === dlg) return dlg.close();
        if (!t) return;
        if (t.matches('.g-back, .v-prev, .v-next')) fromOrbit = null;
        if (t.matches('.g-close')) dlg.close();
        else if (t.matches('.gtab')) { fromOrbit = null; cur = byId[t.dataset.gallery]; renderGrid(); dlg.querySelector('.gtab.is-on').focus(); }
        else if (t.matches('.tile')) renderView(+t.dataset.i);
        else if (t.matches('.g-back')) { const v = view; renderGrid(); dlg.querySelector(`.tile[data-i="${v}"]`)?.focus(); }
        else if (t.matches('.v-prev')) renderView(view - 1);
        else if (t.matches('.v-next')) renderView(view + 1);
    });
    dlg.addEventListener('keydown', e => {
        if (view == null) return;
        if (e.key === 'ArrowLeft' && view > 0) renderView(view - 1);
        if (e.key === 'ArrowRight' && view < cur.items.filter(x => x.title).length - 1) renderView(view + 1);
    });
    dlg.addEventListener('close', () => {
        if (fromOrbit != null) {
            const img = dlg.querySelector('.v-media img'), back = window.__orbit?.rectOf(fromOrbit.key, fromOrbit.i);
            if (img && back) {
                const r = img.getBoundingClientRect();
                flip(img.src, back, { getBoundingClientRect: () => r }, false);
            }
            fromOrbit = null;
        }
        dlg.innerHTML = '';   // stops any film that is playing
        document.documentElement.classList.remove('gallery-open');
        opener?.focus?.();
    });
    document.addEventListener('click', e => {
        const d = e.target.closest('.door, .door-link');
        if (!d) return;
        if (d.classList.contains('door') && SUBS[d.dataset.gallery] && window.__sub) window.__sub.open(d.dataset.gallery, d);
        else openGallery(d.dataset.gallery);
    });
    // a category's scene: its words, a way back, and its own gallery
    const subCopy = document.querySelector('#sub [data-sub]');
    window.addEventListener('subopen', e => {
        const k = e.detail.key, c = SUBS[k], g = byId[k]; if (!subCopy || !c) return;
        // the way back: a clear button under the logo, outside the words so it is always in view
        let back = document.querySelector('#sub > .sub-back');
        if (!back) {
            back = document.createElement('button'); back.type = 'button'; back.className = 'sub-back';
            back.innerHTML = `<span class="back-ar" aria-hidden="true"><svg viewBox="0 0 16 16" width="14" height="14"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span>Back to all works</span>`;
            back.addEventListener('click', () => window.__sub?.back());
            document.getElementById('sub').prepend(back);
        }
        subCopy.innerHTML =
            head('sub', 'Chapter five \u00b7 ' + c.kicker, c.title, c.text) +
            `<p class="place-actions"><button type="button" class="door-link" data-gallery="${esc(k)}">Open the ${esc((g?.title || k).toLowerCase())} gallery</button>` +
            (cats[k]?.link ? ` <a class="place-link" href="${esc(cats[k].link)}"${ext(cats[k].link)}>${esc(cats[k].linkLabel || 'More on Drive')}</a>` : '') + `</p>`;
        document.querySelectorAll('#sub .work-caption').forEach(cp => { cp.hidden = cp.dataset.key !== k; });
    });
    window.__openGallery = openGallery;

    {    // portrait phones, layout A (Maleesa chose it, Dec 29): each list chapter shows only its title and one line, with one
    // large button; the button raises a sheet from the bottom that holds the whole list, so the scene stays clear and
    // there is one obvious thing to do. The list is moved into the sheet while it is open and put back when it closes.
    const SHEET = { story: 'Read my story', expertise: 'See what I make', interests: 'See what I explore', experience: 'Walk the path', recent: 'See the projects' };
    const UNIT = { story: '', expertise: 'crafts', interests: 'interests', experience: 'steps', recent: 'projects' };
    const sheet = document.createElement('div');
    sheet.className = 'ch-sheet'; sheet.hidden = true;
    sheet.innerHTML = `<div class="ch-scrim"></div><div class="ch-panel" role="dialog" aria-modal="true" aria-labelledby="ch-t">
        <button type="button" class="ch-grip" aria-label="Close"></button><div class="ch-scroll"><p class="place-kicker"></p><h2 class="place-title" id="ch-t"></h2><div class="ch-body"></div></div>
        <button type="button" class="ch-close">Close</button></div>`;
    document.body.appendChild(sheet);
    const panel = sheet.querySelector('.ch-panel'), sBody = sheet.querySelector('.ch-body'), sScroll = sheet.querySelector('.ch-scroll');
    let back = null, opener = null;
    const HEAD = el => el.matches('.place-kicker, .place-title, .place-text, .sheet-toggle, .ch-open');
    const closeSheet = () => {
        if (sheet.hidden || sheet.classList.contains('is-closing')) return;
        sheet.classList.remove('is-up'); sheet.classList.add('is-closing');
        if (!popped && history.state && history.state.chSheet) { try { history.back(); } catch (e) {} } popped = false;
        setTimeout(() => {
            if (back) { const [box, nodes] = back; nodes.forEach(n => box.appendChild(n));
                box.querySelectorAll('details[open]').forEach(d => d.open = false); box.classList.remove('is-single'); }
            back = null; sheet.hidden = true; sheet.classList.remove('is-closing'); sBody.innerHTML = '';
            if (opener) opener.focus({ preventScroll: true });
        }, 420);
    };
    const openSheet = (box, id, btn) => {
        const nodes = [...box.children].filter(n => !HEAD(n));
        back = [box, nodes]; opener = btn;
        sheet.querySelector('.place-kicker').textContent = box.querySelector('.place-kicker')?.textContent || '';
        sheet.querySelector('.place-title').innerHTML = box.querySelector('.place-title')?.innerHTML || '';
        nodes.forEach(n => sBody.appendChild(n));
        const ds = sBody.querySelectorAll('details');
        sheet.classList.toggle('is-single', ds.length === 1); if (ds.length === 1) ds[0].open = true;
        sheet.dataset.ch = id; sScroll.scrollTop = 0; sheet.hidden = false; void panel.offsetWidth; sheet.classList.add('is-up');
        setTimeout(() => sheet.querySelector('.ch-close').focus({ preventScroll: true }), 50);
        try { history.pushState({ chSheet: 1 }, ''); } catch (e) {}   // the phone's Back closes the sheet instead of leaving the site
    };
    addEventListener('popstate', () => { if (!sheet.hidden) { popped = true; closeSheet(); } });
    let popped = false;
    sBody.addEventListener('toggle', e => {   // one row open at a time, the opened row eased into view
        const d = e.target; if (!(d instanceof HTMLDetailsElement) || !d.open || sheet.classList.contains('is-single')) return;
        sBody.querySelectorAll('details[open]').forEach(o => { if (o !== d && !o.contains(d)) o.open = false; });
        setTimeout(() => { const r = d.getBoundingClientRect(), b = sScroll.getBoundingClientRect();
            if (r.top < b.top + 10 || r.top > b.top + b.height * 0.45) sScroll.scrollTo({ top: sScroll.scrollTop + r.top - b.top - 12, behavior: 'smooth' }); }, 60);
    }, true);
    sheet.querySelector('.ch-scrim').addEventListener('click', closeSheet);
    sheet.querySelector('.ch-close').addEventListener('click', closeSheet);
    sheet.querySelector('.ch-grip').addEventListener('click', closeSheet);
    sheet.addEventListener('wheel', e => { if (!sScroll.contains(e.target)) e.preventDefault(); }, { passive: false });
    sheet.querySelector('.ch-scrim').addEventListener('touchmove', e => e.preventDefault(), { passive: false });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
    // a pull down from the top of the sheet closes it, as people expect from a phone sheet
    let y0 = null, pull = 0;
    panel.addEventListener('touchstart', e => { y0 = (sScroll.scrollTop <= 0 || !sScroll.contains(e.target)) ? e.touches[0].clientY : null; pull = 0; }, { passive: true });
    panel.addEventListener('touchmove', e => { if (y0 == null) return; pull = Math.max(0, e.touches[0].clientY - y0);
        if (pull > 0) { panel.style.transition = 'none'; panel.style.transform = `translateY(${pull}px)`; } }, { passive: true });
    panel.addEventListener('touchend', () => { if (y0 == null) return; panel.style.transition = ''; panel.style.transform = '';
        if (pull > 90) closeSheet(); y0 = null; });
    tall.addEventListener?.('change', () => { if (!tall.matches) closeSheet(); });
    Object.keys(SHEET).forEach(id => {
        const box = document.querySelector('#' + id + ' .place-copy'); if (!box) return;
        const n = box.querySelectorAll('summary').length, links = box.querySelectorAll('.place-list > li').length;
        const count = id === 'recent' ? links : n;
        const b = document.createElement('button'); b.type = 'button'; b.className = 'ch-open';
        b.setAttribute('aria-haspopup', 'dialog');
        b.innerHTML = `<span class="ch-l">${SHEET[id]}</span><span class="ch-r">${UNIT[id] && count ? `<span class="ch-n">${count} ${UNIT[id]}</span>` : ''}<span class="ch-a" aria-hidden="true">↑</span></span>`;
        b.addEventListener('click', () => openSheet(box, id, b));
        box.classList.add('has-sheet'); box.appendChild(b);
    });
    }
})();
