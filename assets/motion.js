/* Small progressive enhancements. All site content and links work without JS. */
(() => {
  'use strict';
  const page = document.documentElement;
  const fa = page.lang === 'fa';
  const menu = document.getElementById('primary-nav');
  const toggle = document.getElementById('nav-toggle');
  const mobile = matchMedia('(max-width: 860px)');
  const language = document.getElementById('language');
  const peer = language.getAttribute('href');
  function closeMenu() {
    toggle.setAttribute('aria-expanded','false');
    toggle.hidden = !mobile.matches;
    menu.hidden = mobile.matches;
  }
  const fallback=document.querySelector('.menu-link');
  const opening=mobile.matches && location.hash==='#primary-nav';
  const restoreFocus=document.activeElement===fallback;
  closeMenu();
  if (opening) {
    menu.hidden=false;
    toggle.setAttribute('aria-expanded','true');
    menu.focus({preventScroll:true});
  } else if (restoreFocus && mobile.matches) toggle.focus({preventScroll:true});
  mobile.addEventListener?.('change',closeMenu);
  toggle.addEventListener('click',()=>{
    menu.hidden=!menu.hidden;
    toggle.setAttribute('aria-expanded',String(!menu.hidden));
  });
  document.addEventListener('keydown',e=>{
    if (e.key==='Escape' && mobile.matches && !menu.hidden) {
      closeMenu();
      toggle.focus();
    }
  });
  document.addEventListener('click',e=>{
    if (!mobile.matches || menu.hidden || toggle.contains(e.target)) return;
    if (!menu.contains(e.target) || e.target.closest('a')) closeMenu();
  });
  document.addEventListener('focusin',e=>{
    if (mobile.matches && !menu.hidden && !menu.contains(e.target) && !toggle.contains(e.target)) closeMenu();
  });

  const tabs=document.querySelectorAll('[data-choice]');
  const panels=document.querySelectorAll('[data-version]');
  const versions=document.getElementById('versions');
  const launchSlot=document.getElementById('active-launch');
  const choices=new Map([...panels].map(panel=>[panel.dataset.version,panel.querySelector('.launch')]));
  const stages=Array.from(document.querySelectorAll('.stage'));
  const all=document.getElementById('expand-all');
  const setup=document.getElementById('setup');
  if (setup?.hasAttribute('data-optional') && location.hash!=='#setup') setup.open=false;
  function syncExpand() {
    all.textContent=stages.every(x=>x.open) ? (fa?'بستن همه':'Collapse all') : (fa?'باز کردن همه':'Expand all');
  }
  if (all) {
    all.hidden=false;
    stages.forEach(s=>s.addEventListener('toggle',syncExpand));
    all.addEventListener('click',()=>{
      const open=stages.some(s=>!s.open);
      stages.forEach(s=>{s.open=open;});
      syncExpand();
    });
  }
  function applyHash() {
    const target=document.getElementById(location.hash.slice(1));
    if (target && target===setup) {
      setup.open=true;
      requestAnimationFrame(()=>setup.scrollIntoView({block:'start'}));
    }
    if (target && stages.includes(target)) {
      target.open=true;
      requestAnimationFrame(()=>target.scrollIntoView({block:'start'}));
    }
    if (versions) {
      const explicit=target?.dataset.version;
      const active=explicit || (!location.hash ? versions.dataset.default : versions.dataset.selected || versions.dataset.default);
      versions.dataset.selected=active;
      for(const tab of tabs) {
        if(tab.dataset.choice===active) tab.setAttribute('aria-current','true');
        else tab.removeAttribute('aria-current');
      }
      for(const panel of panels) panel.hidden=panel.dataset.version!==active;
      const link=choices.get(active);
      // Keep the action beside the version picker. Without JavaScript each
      // version retains its original action and local instructions.
      if(launchSlot.firstElementChild!==(link||null)) launchSlot.replaceChildren(...(link?[link]:[]));
      // Keep Tab next to the newly selected action, including in browsers
      // that start keyboard navigation after the target of an anchor.
      if (explicit) {
        const tab=Array.from(tabs).find(el=>el.dataset.choice===active);
        if(document.activeElement===document.body || document.activeElement?.hasAttribute('data-choice'))
          tab?.focus({preventScroll:true});
        requestAnimationFrame(()=>versions.scrollIntoView({block:'start'}));
      }
    }
    if (!document.body.classList.contains('page-playground')) {
      const selected=versions?.dataset.selected;
      const hash=target && /^[a-z0-9-]+$/.test(target.id)?location.hash:'';
      language.href=peer+(selected && selected!==versions.dataset.default ? '#version-'+selected : hash);
    }
  }
  applyHash();
  addEventListener('hashchange',()=>applyHash());
  document.querySelectorAll('.permalink,.jumps a,.subnav a[href^="#"],[data-choice]').forEach(link=>{
    link.addEventListener('click',()=>{if (link.hash===location.hash) applyHash();});
  });

  const viewer=document.querySelector('dialog.viewer');
  if (viewer?.showModal) {
    const img=new Image();
    viewer.querySelector('.zoom-body').append(img);
    let opener;
    function close() { viewer.close(); }
    viewer.addEventListener('close',()=>{
      img.removeAttribute('src');
      opener?.focus({preventScroll:true});
    });
    viewer.addEventListener('click',e=>{ if(e.target===viewer) close(); });
    viewer.querySelector('button').addEventListener('click',e=>{e.preventDefault();close();});
    for (const link of document.querySelectorAll('a.open-image')) {
      link.addEventListener('click',e=>{
        if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0) return;
        e.preventDefault(); opener=link;
        img.src=link.href; img.alt=link.querySelector('img').alt;
        viewer.querySelector('p').textContent=link.nextElementSibling.textContent;
        viewer.showModal();
        viewer.querySelector('.zoom-body').scrollTo(0,0);
      });
    }
  }
  // The text and the full-size image are visible before this enhancement.
  // Stop observing once a section has played. No scrolling loops or timers.
  const preference=matchMedia('(prefers-reduced-motion: reduce)');
  const network=navigator.connection;
  let observer;
  function motion() {
    observer?.disconnect();
    const limited=preference.matches || network?.saveData;
    page.dataset.motion=limited?'limited':'full';
    if(limited || !('IntersectionObserver' in window))return;
    observer=new IntersectionObserver(entries=>{
      for(const row of entries) if(row.isIntersecting) {
        row.target.classList.add('in-view');
        observer.unobserve(row.target);
      }
    },{threshold:.35});
    document.querySelectorAll('.section-title:not(.in-view),.contact-panel:not(.in-view),.report-visual:not(.in-view)').forEach(el=>observer.observe(el));
  }
  preference.addEventListener?.('change',motion);
  network?.addEventListener?.('change',motion);
  motion();
})();

