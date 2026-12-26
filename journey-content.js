// Fills each place on the journey with Maleesha's real content from data.js.
// Short first; the detail opens when someone asks for it.
(function () {
    const D = window.PORTFOLIO_DATA || (typeof PORTFOLIO_DATA !== 'undefined' ? PORTFOLIO_DATA : null);
    if (!D) return;
    const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const more = (label, html) => `<details class="place-more"><summary>${esc(label)}</summary><div class="more-body">${html}</div></details>`;
    const head = (id, kicker, title, text) =>
        `<p class="place-kicker">${esc(kicker)}</p><h2 class="place-title" id="${id}-title">${title}</h2>${text ? `<p class="place-text">${text}</p>` : ''}`;
    const list = items => `<ul class="place-list">${items.join('')}</ul>`;
    const ext = url => /^https?:/.test(url) ? ' target="_blank" rel="noopener"' : '';

    const fill = {
        story: () => head('story', 'Chapter one', 'The story <em>so far.</em>', esc(D.about.lead)) +
            more('Read my story', `<p>${esc(D.about.intro)}</p>` + list(D.about.lenses.map(l => `<li><h3>${esc(l.title)}</h3><p>${esc(l.description)}</p></li>`))),

        expertise: () => head('expertise', 'Chapter two', 'What I <em>make.</em>', esc(D.skills.map(s => s.title).join(' · '))) +
            D.skills.map(s => more(s.title, `<p>${esc(s.description)}</p><p class="tags">${s.focus.map(esc).join(' · ')}</p>`)).join('') +
            more('Tools I use', `<p class="tags">${D.tools.map(t => esc(t.name)).join(' · ')}</p>`),

        interests: () => head('interests', 'Chapter three', 'Where my <em>curiosity</em> goes.', esc(D.interests.map(s => s.title).join(' · '))) +
            D.interests.map(s => more(s.title, `<p>${esc(s.description)}</p><p class="tags">${s.focus.map(esc).join(' · ')}</p>`)).join(''),

        experience: () => head('experience', 'Chapter four', 'The path <em>so far.</em>', '') +
            list(D.timeline.map(e => `<li class="tl"><span class="tl-year">${esc(e.year)}</span>${more(e.title, `<p class="tl-org">${esc(e.institution)}</p><p>${esc(e.description)}</p>`)}</li>`)),

        projects: () => head('projects', 'Chapter five', 'A world built from <em>every project.</em>', esc(D.showcase.intro)) +
            D.portfolioCategories.map(c => more(c.title, `<p>${esc(c.description)}</p>` +
                (c.link ? `<p><a class="place-link" href="${esc(c.link)}"${ext(c.link)}>${esc(c.linkLabel || 'Open')}</a></p>` : `<p class="tags">${esc(c.linkLabel || '')}</p>`))).join('') +
            more('Case studies', list(D.projects.map(p => `<li><h3>${esc(p.title)}</h3><p>${esc(p.description)}</p>${p.details ? `<p class="tags">${esc(p.details.outcome || '')}</p>` : ''}</li>`))),

        recent: () => head('recent', 'Chapter six', 'Recent <em>work.</em>', 'Code I have been building lately.') +
            list(D.repos.map(r => `<li><a class="place-link" href="${esc(r.url)}"${ext(r.url)}>${esc(r.title)}</a>${more('About it', `<p>${esc(r.description)}</p>`)}</li>`)) +
            `<p><a class="place-link" href="${esc(D.githubProfileUrl)}"${ext(D.githubProfileUrl)}>All of my code on GitHub</a></p>`,

        contact: () => head('contact', 'The last chapter', 'Let\u2019s shape something <em>new.</em>', 'Write to me, or find me here.') +
            `<p class="mail"><a href="mailto:${esc(D.personal.email)}">${esc(D.personal.email)}</a></p>` +
            `<p class="mail"><a href="mailto:${esc(D.personal.secondaryEmail)}">${esc(D.personal.secondaryEmail)}</a></p>` +
            `<p class="socials">${D.personal.socials.map(s => `<a href="${esc(s.url)}"${ext(s.url)}>${esc(s.name)}</a>`).join('')}</p>`
    };
    document.querySelectorAll('[data-fill]').forEach(el => { const f = fill[el.dataset.fill]; if (f) el.innerHTML = f(); });

    // phones: each place shows only its short line; the detail opens in a sheet, so the text never sits on him
    document.querySelectorAll('.place-copy').forEach(el => {
        if (el.closest('#contact')) return;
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
})();
