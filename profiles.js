(() => {
 const select = document.getElementById('profile');
 const key = 'reagent-atlas.profile';
 const url = new URL(location.href);
 let requested = url.searchParams.get('profile');
 if (!requested && !url.hash) {
   try { requested = localStorage.getItem(key); } catch {}
 }
 // Old hash-only bookmarks always refer to WizDen.
 const profile = requested === 'rmc14' ? 'rmc14' : 'wizden';
 const rmc = profile === 'rmc14';
 if (rmc) window.CHEM_DATA = window.RMC_DATA;
 const {meta} = window.CHEM_DATA;
 const repo = 'https://github.com/' + (rmc ? 'RMC-14/RMC-14' : 'space-wizards/space-station-14');
 const origin = document.getElementById('origin');
 const source = document.getElementById('revision');
 source.href = origin.href = repo + '/tree/' + meta.commit;
 source.title = (meta.branch ? meta.branch + ' @ ' : '') + meta.commit + ' / ' + meta.date;
 if (rmc) {
   origin.textContent = 'RMC14';
   const license = document.getElementById('gameLicense');
   license.href = 'RMC14-LICENSE.txt';
   license.textContent = 'RMC14 license';
 }
 url.searchParams.set('profile', profile);
 history.replaceState(history.state, '', url);
 function remember() {
   select.value = profile;
   try { localStorage.setItem(key, profile); } catch {}
 }
 remember();
 window.addEventListener('pageshow', remember);
 select.addEventListener('change', () => {
   url.searchParams.set('profile', select.value);
   url.hash = ['#pills','#labels','#saved'].includes(location.hash) ? location.hash : '';
   // Recreate the planner, route caches and storage bindings together.
   location.assign(url);
 });
})();
