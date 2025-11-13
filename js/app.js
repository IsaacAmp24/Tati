/* =========================================================================
   app.js — Lógica principal (solo visual)
   Estructura: render dinámico desde /data/*.json y handlers de UI.
   ========================================================================= */
(function () {
  'use strict';

  // -------------------------
  // Helpers DOM
  // -------------------------
  const qs  = (sel, el = document) => el.querySelector(sel);
  const qsa = (sel, el = document) => Array.from(el.querySelectorAll(sel));
  const byId = id => document.getElementById(id);

  // Cache ligera en memoria para JSON
  const jsonCache = new Map();

  // Mapea estado -> clases de píldora
  const STATE_STYLES = {
    'En atención': { wrapper: 'inline-flex items-center gap-2 px-2 py-1 rounded bg-amber-100 text-amber-800' },
    'Rescatado':   { wrapper: 'inline-flex items-center gap-2 px-2 py-1 rounded bg-emerald-100 text-emerald-800' },
    'Liberado':    { wrapper: 'inline-flex items-center gap-2 px-2 py-1 rounded bg-blue-100 text-blue-800' }
  };

  // Toast simple
  function toast(msg) {
    const el = document.createElement('div');
    el.className = 'fixed top-3 inset-x-0 mx-auto w-fit bg-emerald-600 text-white px-4 py-2 rounded shadow z-50';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }

  // Mensaje de error amigable
  function showError(sectionEl, message) {
    const box = document.createElement('div');
    box.className = 'p-4 rounded border border-rose-200 bg-rose-50 text-rose-800';
    box.textContent = message || 'Ocurrió un error al cargar la información.';
    sectionEl.appendChild(box);
  }

  // Focus trap (accesibilidad de modales)
  function trapFocus(container) {
    const focusables = container.querySelectorAll(
      'a, button, input, textarea, select, [tabindex]:not([tabindex="-1"])'
    );
    const first = focusables[0];
    const last  = focusables[focusables.length - 1];
    function onKey(e) {
      if (e.key !== 'Tab') return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    }
    container.addEventListener('keydown', onKey);
    first?.focus();
    return () => container.removeEventListener('keydown', onKey);
  }

  // Foco del modal (focus trap)
  let removeTrap = null;
  function openModalWithFocusTrap() {
    setTimeout(() => {
      const dialog = document.querySelector('[role="dialog"][aria-modal="true"]');
      if (!dialog) return;
      removeTrap = trapFocus(dialog);
    }, 60);
  }
  function closeModalFocusTrap() {
    if (typeof removeTrap === 'function') {
      removeTrap();
      removeTrap = null;
    }
  }

  // fetch con manejo de errores + cache + cache-busting leve para dev
  async function safeFetchJSON(url) {
    if (jsonCache.has(url)) return jsonCache.get(url);
    const cacheBuster = (url.includes('?') ? '&' : '?') + 'v=' + Date.now();
    const res = await fetch(url + cacheBuster);
    if (!res.ok) throw new Error(`HTTP ${res.status} al cargar ${url}`);
    const data = await res.json();
    jsonCache.set(url, data);
    return data;
  }

  // =========================================================================
  //  A) REGISTRO DE CASOS — filtros, orden y paginación (todo integrado)
  // =========================================================================
  const PAGE_SIZE = 10;
  let casesData = [];   // dataset crudo
  let filtered  = [];   // luego de filtros
  let sortAsc   = false; // false = fecha desc (más reciente primero)
  let page      = 1;    // página actual

  const parseISO = (d) => new Date(d);

  function applyFilters() {
    const q   = byId('search')?.value.trim().toLowerCase() || '';
    const est = byId('f-estado')?.value || '';
    const d1v = byId('f-desde')?.value || '';
    const d2v = byId('f-hasta')?.value || '';

    const d1 = d1v ? parseISO(d1v) : null;
    // incluir todo el día en "hasta"
    const d2 = d2v ? new Date(parseISO(d2v).getTime() + 24*60*60*1000 - 1) : null;

    filtered = casesData.filter(c => {
      const hayTexto = (`${c.especie} ${c.ubicacion}`.toLowerCase().includes(q));
      const hayEstado = (!est || c.estado === est);
      const f = parseISO(c.fecha);
      const enRango = (!d1 || f >= d1) && (!d2 || f <= d2);
      return hayTexto && hayEstado && enRango;
    });

    filtered.sort((a,b) => {
      const da = parseISO(a.fecha).getTime();
      const db = parseISO(b.fecha).getTime();
      return sortAsc ? (da - db) : (db - da);
    });

    page = 1; // reset al cambiar filtros
  }

  function paintCases() {
    const tbody = byId('tbl-casos');
    const empty = byId('cases-empty');
    const skel  = byId('skeleton-casos');
    const tpl   = byId('tpl-caso-row');
    const sumEl = byId('cases-summary');
    const info  = byId('page-info');

    if (!tbody || !tpl) return;

    if (skel) skel.style.display = 'none';

    sumEl && (sumEl.textContent = `Mostrando ${filtered.length} de ${casesData.length} casos`);

    if (filtered.length === 0) {
      tbody.innerHTML = '';
      empty?.classList.remove('hidden');
      info && (info.textContent = '');
      byId('page-prev')?.setAttribute('disabled', 'true');
      byId('page-next')?.setAttribute('disabled', 'true');
      return;
    } else {
      empty?.classList.add('hidden');
    }

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    page = Math.min(page, totalPages);
    const start = (page - 1) * PAGE_SIZE;
    const slice = filtered.slice(start, start + PAGE_SIZE);

    tbody.innerHTML = '';
    slice.forEach(item => {
      const node = tpl.content.firstElementChild.cloneNode(true);
      qs('.data-fecha', node).textContent   = item.fecha || '';
      qs('.data-especie', node).textContent = item.especie || '';
      qs('.data-ubi', node).textContent     = item.ubicacion || '';
      qs('.data-estado', node).textContent  = item.estado || '';

      const pill = qs('.data-pill', node);
      const style = STATE_STYLES[item.estado] || { wrapper: 'inline-flex items-center gap-2 px-2 py-1 rounded bg-slate-100 text-slate-800' };
      pill.className = style.wrapper;

      node.classList.add('fade-in');
      tbody.appendChild(node);
    });

    info && (info.textContent = `Página ${page} de ${totalPages}`);
    const prev = byId('page-prev');
    const next = byId('page-next');
    prev && (page <= 1 ? prev.setAttribute('disabled','true') : prev.removeAttribute('disabled'));
    next && (page >= totalPages ? next.setAttribute('disabled','true') : next.removeAttribute('disabled'));
  }

  async function renderCases() {
    const skel = byId('skeleton-casos');
    if (skel) skel.style.display = '';

    try {
      const data = await safeFetchJSON('./data/cases.json');
      casesData = Array.isArray(data) ? data.slice() : [];
      applyFilters();
      paintCases();
    } catch (err) {
      console.error('renderCases error:', err);
      showError(byId('panel-registro') || document, 'No se pudo cargar el registro de casos. Verifica /data/cases.json.');
    } finally {
      if (skel) skel.style.display = 'none';
    }
  }

  // =========================================================================
  //  B) OTRAS SECCIONES
  // =========================================================================

  // Fichas educativas (con riesgo, horario, hábitat, primeros auxilios, manejo, contacto)
  async function renderSpecies() {
    const section = byId('panel-educacion') || document;
    const grid    = byId('grid-especies');
    const skel    = byId('skeleton-especies');
    const tpl     = byId('tpl-especie-card');
    if (!grid || !tpl) return;

    // estilos para badge de riesgo
    const RISK_STYLES = {
      'Bajo':    'bg-emerald-100 text-emerald-800 border border-emerald-200',
      'Medio':   'bg-amber-100 text-amber-800 border border-amber-200',
      'Alto':    'bg-rose-100 text-rose-800 border border-rose-200',
      'Crítico': 'bg-rose-200 text-rose-900 border border-rose-300'
    };

    try {
      if (skel) skel.style.display = '';
      const data = await safeFetchJSON('./data/species.json');
      grid.innerHTML = '';

      data.forEach(sp => {
        const card = tpl.content.firstElementChild.cloneNode(true);

        // Imagen
        const img = qs('.data-img', card);
        if (img) {
          img.src = sp.img || 'https://placehold.co/600x338';
          img.alt = sp.nombre || 'Especie';
          img.loading = 'lazy';
          img.addEventListener('error', () => { img.src = 'https://placehold.co/600x338'; });
        }

        // Nombre & descripción
        qs('.data-nombre', card).textContent = sp.nombre || '';
        qs('.data-desc', card).textContent   = sp.descripcion || '';

        // Badge de riesgo
        const badge = qs('.data-riesgo-badge', card);
        const riskLabel = sp.riesgo || '—';
        badge.textContent = `Riesgo: ${riskLabel}`;
        badge.className = [
          'text-xs px-2 py-1 rounded-full font-medium data-riesgo-badge',
          RISK_STYLES[riskLabel] || 'bg-slate-100 text-slate-700 border border-slate-200'
        ].join(' ');

        // Horario & hábitat
        qs('.data-horario', card).textContent = sp.horario || '—';
        qs('.data-habitat', card).textContent = sp.habitat || '—';

        // Tips rápidos
        const ulTips = qs('.data-tips', card);
        ulTips.innerHTML = '';
        (sp.tips || []).forEach(t => {
          const li = document.createElement('li');
          li.textContent = t;
          ulTips.appendChild(li);
        });

        // Primeros auxilios
        const ulPA = qs('.data-pa', card);
        ulPA.innerHTML = '';
        (sp.primerosAuxilios || sp.primeros_auxilios || []).forEach(t => {
          const li = document.createElement('li');
          li.textContent = t;
          ulPA.appendChild(li);
        });

        // Manejo
        const ulMan = qs('.data-manejo', card);
        ulMan.innerHTML = '';
        (sp.manejo || []).forEach(t => {
          const li = document.createElement('li');
          li.textContent = t;
          ulMan.appendChild(li);
        });

        // Contacto
        qs('.data-contacto', card).textContent = sp.contacto || 'Equipo Ambiental del Campus';

        card.classList.add('fade-in');
        grid.appendChild(card);
      });
    } catch (err) {
      console.error('renderSpecies error:', err);
      showError(section, 'No se pudo cargar la sección educativa. Verifica /data/species.json.');
    } finally {
      if (skel) skel.style.display = 'none';
    }
  }

  // Notificaciones
  async function renderNotis() {
    const section = byId('panel-notis') || document;
    const grid    = byId('grid-notis');
    const skel    = byId('skeleton-notis');
    const tpl     = byId('tpl-noti-card');
    if (!grid || !tpl) return;

    try {
      if (skel) skel.style.display = '';
      const data = await safeFetchJSON('./data/notis.json');
      grid.innerHTML = '';
      data.forEach(n => {
        const card = tpl.content.firstElementChild.cloneNode(true);
        qs('.data-titulo', card).textContent  = n.titulo || '';
        qs('.data-detalle', card).textContent = n.detalle || '';
        card.classList.add('fade-in');
        grid.appendChild(card);
      });
    } catch (err) {
      console.error('renderNotis error:', err);
      showError(section, 'No se pudieron cargar notificaciones/eventos. Verifica /data/notis.json.');
    } finally {
      if (skel) skel.style.display = 'none';
    }
  }

  // Reporte rápido: handlers
  function setupReportForm() {
    const form = byId('form-reporte');
    if (!form) return;

    const btnGPS = byId('btn-gps');
    const gpsStatus  = byId('gps-status');
    const gpsPreview = byId('gps-preview');
    const gpsLink    = byId('gps-link');

    // archivo seleccionado
    const file = byId('foto');
    const fileName = byId('file-name');
    if (file && fileName) {
      file.addEventListener('change', () => {
        fileName.textContent = file.files && file.files[0] ? file.files[0].name : 'Ningún archivo seleccionado';
      });
    }

    if (btnGPS && gpsStatus) {
      btnGPS.addEventListener('click', () => {
        if (!('geolocation' in navigator)) {
          gpsStatus.textContent = 'Geolocalización no disponible en este dispositivo.';
          return;
        }
        gpsStatus.textContent = 'Obteniendo ubicación...';
        navigator.geolocation.getCurrentPosition(
          pos => {
            const { latitude, longitude } = pos.coords;
            gpsStatus.textContent = `Ubicación capturada: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
            form.dataset.lat = String(latitude);
            form.dataset.lng = String(longitude);
            if (gpsPreview && gpsLink) {
              gpsLink.href = `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`;
              gpsPreview.classList.remove('hidden');
            }
          },
          err => {
            console.warn('Geo error:', err);
            gpsStatus.textContent = 'No se pudo obtener ubicación (permiso denegado o error).';
          },
          { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
        );
      });
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const desc = byId('desc');
      if (!desc || !desc.value.trim()) {
        desc?.focus();
        alert('Por favor, describe el avistamiento.');
        return;
      }
      toast('¡Reporte enviado (demo)!');
      openConnectFlow();
      openModalWithFocusTrap();
    });
  }

  // Cambia a la pestaña "Conexión inmediata" y abre el modal
  function openConnectFlow() {
    try {
      const tabs = qsa('nav [role="tab"]');
      const conexionTab = tabs[1]; // índice 1 -> "Conexión inmediata"
      if (conexionTab) conexionTab.click();
      setTimeout(() => {
        const conexionSection = byId('panel-conexion');
        const openBtn = conexionSection ? qs('button', conexionSection) : null; // primer botón
        if (openBtn) openBtn.click();
      }, 60);
    } catch (e) {
      console.warn('openConnectFlow fallback:', e);
    }
  }

  // -------------------------
  // Init
  // -------------------------
  async function init() {
    // Render de data (en paralelo)
    await Promise.allSettled([ renderCases(), renderSpecies(), renderNotis() ]);

    // Handlers de formulario
    setupReportForm();

    // Controles de Registro de casos
    byId('search')?.addEventListener('input', () => { applyFilters(); paintCases(); });
    byId('f-estado')?.addEventListener('change', () => { applyFilters(); paintCases(); });
    byId('f-desde')?.addEventListener('change', () => { applyFilters(); paintCases(); });
    byId('f-hasta')?.addEventListener('change', () => { applyFilters(); paintCases(); });

    byId('sort-fecha')?.addEventListener('click', () => {
      sortAsc = !sortAsc;
      byId('sort-fecha').textContent = `Ordenar por fecha ${sortAsc ? '↑' : '↓'}`;
      applyFilters(); paintCases();
    });

    byId('clear-filtros')?.addEventListener('click', () => {
      if (byId('search'))   byId('search').value = '';
      if (byId('f-estado')) byId('f-estado').value = '';
      if (byId('f-desde'))  byId('f-desde').value = '';
      if (byId('f-hasta'))  byId('f-hasta').value = '';
      sortAsc = false;
      applyFilters(); paintCases();
    });

    byId('page-prev')?.addEventListener('click', () => { if (page > 1) { page--; paintCases(); } });
    byId('page-next')?.addEventListener('click', () => { page++; paintCases(); });

    // Accesos con teclas para tabs
    const tablist = document.querySelector('nav [role="tablist"]');
    if (tablist) {
      tablist.addEventListener('keydown', (e) => {
        const tabs = qsa('[role="tab"]', tablist);
        const idx = tabs.findIndex(t => t.getAttribute('aria-selected') === 'true');
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          const next = tabs[(idx + 1) % tabs.length];
          next?.click(); next?.focus();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
          prev?.click(); prev?.focus();
        }
      });
    }

    // Cerrar focus-trap al cerrar modal (✕, overlay) o con Esc
    document.addEventListener('click', (e) => {
      const t = e.target;
      if (!t) return;
      if (t.matches('[aria-label="Cerrar"]') || t.classList.contains('bg-black/40')) {
        closeModalFocusTrap();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModalFocusTrap();
    });
  }

  // Arranque (defer ya garantiza DOM listo)
  document.addEventListener('DOMContentLoaded', init);
})();
