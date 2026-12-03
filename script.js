const SUPABASE_URL = 'https://akwnmorymjhthdkcebri.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFrd25tb3J5bWpodGhka2NlYnJpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODcwMTYwMTQsImV4cCI6MjEwMjU5MjAxNH0.bIwjqCL1ckId5hnGFPfropYBMrv92V7ecAYkGfe1QL8';
const CACHE_TTL_MS = 10 * 60 * 1000;
const supabaseClient = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;

let noticiasCargadas = [];
let categoriaActual = 'todas';
let paginaActual = 0;

function generarSlug(texto) {
  if (!texto) return 'noticia';
  return texto.toString().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
    .replace(/[^a-z0-9 -]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-');
}

function construirUrlNoticia(nota) {
  return `/api/noticia?id=${nota.id}/${generarSlug(nota.titulo)}`;
}

function normalizarUrlImagen(url) {
  const limpia = String(url).replace(/\\/g, '/').trim();
  const marcador = '/storage/v1/object/public/imagenes-noticias/';
  if (limpia.includes(marcador)) {
    return '/media/' + limpia.split(marcador)[1];
  }
  return limpia;
}

function obtenerListaFotos(nota) {
  if (!nota) return [];
  const raw = nota.imagen_url || nota.galeria;
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : String(raw).split(',');
  return arr.map(normalizarUrlImagen).filter(Boolean);
}

function claseCategoria(cat) {
  const c = (cat || 'local').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  if (c.includes('seguridad')) return 'seguridad';
  if (c.includes('econom')) return 'economia';
  if (c.includes('polit')) return 'politica';
  if (c.includes('tecno')) return 'tecnologia';
  if (c.includes('ambiente')) return 'medio-ambiente';
  if (c.includes('histor')) return 'historia';
  if (c.includes('migra')) return 'migracion';
  if (c.includes('clima')) return 'clima';
  if (c.includes('cultur')) return 'cultura';
  return 'local';
}

function renderizarNoticias(lista) {
  const contenedor = document.querySelector('.contenedor-noticias');
  if (!contenedor) return;

  if (!lista || !lista.length) {
    contenedor.innerHTML = `<p style="grid-column:1/-1; text-align:center; padding:30px; color:#475569;">No se encontraron noticias en esta sección.</p>`;
    return;
  }

  contenedor.innerHTML = lista.map(nota => {
    const fotos = obtenerListaFotos(nota);
    const imgHtml = fotos[0] ? `<img src="${fotos[0]}" alt="${nota.titulo}" loading="lazy">` : '';
    const resumen = (nota.contenido || '').replace(/\s+/g, ' ').trim().substring(0, 165) + '...';
    const fecha = nota.created_at
      ? new Date(nota.created_at).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
      : '';
    const url = construirUrlNoticia(nota);

    return `
      <article class="noticia" onclick="window.location.href='${url}'" style="cursor:pointer;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <span class="categoria ${claseCategoria(nota.categoria)}">${nota.categoria || 'Local'}</span>
          <small style="color:#64748b; font-size:0.78rem;">${fecha}</small>
        </div>
        <h2>${nota.titulo || 'Sin título'}</h2>
        ${imgHtml}
        <p>${resumen}</p>
      </article>
    `;
  }).join('') + `
    <div class="paginacion-editorial">
      <button type="button" class="btn-pag" id="btn-pag-anterior" ${paginaActual === 0 ? 'disabled' : ''}>← Anteriores</button>
      <span style="font-weight:700; color:#475569;">Página ${paginaActual + 1}</span>
      <button type="button" class="btn-pag" id="btn-pag-siguiente" ${lista.length < 16 ? 'disabled' : ''}>Siguientes →</button>
    </div>
  `;

  document.getElementById('btn-pag-anterior')?.addEventListener('click', () => {
    if (paginaActual > 0) {
      paginaActual--;
      cargarNoticias(categoriaActual, paginaActual);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });

  document.getElementById('btn-pag-siguiente')?.addEventListener('click', () => {
    if (lista.length >= 16) {
      paginaActual++;
      cargarNoticias(categoriaActual, paginaActual);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });
}

async function cargarNoticias(categoria = 'todas', pagina = 0) {
  const contenedor = document.querySelector('.contenedor-noticias');
  if (contenedor) contenedor.innerHTML = `<div class="spinner-carga" style="grid-column:1/-1;"></div>`;

  const cacheKey = `cache_feed_${categoria}_p${pagina}`;
  const cacheTimeKey = `${cacheKey}_time`;
  const cached = sessionStorage.getItem(cacheKey);
  const cachedTime = sessionStorage.getItem(cacheTimeKey);

  if (cached && cachedTime && (Date.now() - Number(cachedTime) < CACHE_TTL_MS)) {
    noticiasCargadas = JSON.parse(cached);
    renderizarNoticias(noticiasCargadas);
    return;
  }

  let lista = [];
  try {
    const res = await fetch(`/api/feed?tipo=portada&cat=${encodeURIComponent(categoria)}&page=${pagina}`);
    if (res.ok) {
      const json = await res.json();
      lista = json.noticias || [];
    }
  } catch (e) {}

  if (!lista.length && supabaseClient) {
    let q = supabaseClient
      .from('Noticias')
      .select('id, titulo, contenido, categoria, created_at, imagen_url, galeria, video_url')
      .order('created_at', { ascending: false })
      .range(pagina * 16, pagina * 16 + 15);
    if (categoria !== 'todas') q = q.ilike('categoria', `%${categoria}%`);
    const { data } = await q;
    lista = data || [];
  }

  noticiasCargadas = lista;
  try {
    sessionStorage.setItem(cacheKey, JSON.stringify(lista));
    sessionStorage.setItem(cacheTimeKey, Date.now().toString());
    if (categoria === 'todas' && pagina === 0) {
      localStorage.setItem('cache_noticias_portada_v1', JSON.stringify(lista));
    }
  } catch (e) {}

  renderizarNoticias(lista);
}

async function cargarDestacadas() {
  const cont = document.getElementById('contenedor-destacadas-grid');
  if (!cont) return;

  let destacadas = [];
  try {
    const res = await fetch('/api/feed?tipo=destacadas');
    if (res.ok) {
      const json = await res.json();
      destacadas = json.destacadas || [];
    }
  } catch (e) {}

  if (!destacadas.length) return;

  cont.innerHTML = destacadas.map(n => {
    const url = construirUrlNoticia(n);
    const fecha = n.created_at
      ? new Date(n.created_at).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
      : '';
    return `
      <a href="${url}" class="tarjeta-cronologica" style="text-decoration:none;">
        <span class="hora">${(n.categoria || 'Juárez').toUpperCase()} · ${fecha}</span>
        <h4>${n.titulo}</h4>
      </a>
    `;
  }).join('');
}

async function inicializarPublicidad() {
  try {
    let anuncios = null;
    const cA = localStorage.getItem('cache_anuncios_v2');
    const cT = localStorage.getItem('cache_anuncios_time');
    if (cA && cT && (Date.now() - Number(cT) < CACHE_TTL_MS)) {
      anuncios = JSON.parse(cA);
    } else {
      const res = await fetch('/api/feed?tipo=anuncios');
      if (res.ok) {
        const json = await res.json();
        anuncios = json.anuncios || [];
        localStorage.setItem('cache_anuncios_v2', JSON.stringify(anuncios));
        localStorage.setItem('cache_anuncios_time', Date.now().toString());
      }
    }

    if (!anuncios) return;

    document.querySelectorAll('.columna-publicidad .caja-banner-vertical').forEach(el => {
      const idx = Number(el.getAttribute('data-posicion-anuncio'));
      const an = anuncios.find(a => Number(a.posicion) === idx);
      const foto = an ? (an.imagen_desktop || an.imagen) : null;
      if (an && foto) {
        el.innerHTML = `<a href="${an.link || '#'}" target="_blank" rel="noopener"><img src="${normalizarUrlImagen(foto)}" alt="${an.nombre || 'Publicidad'}" loading="lazy"></a>`;
      }
    });

    document.querySelectorAll('.caja-banner-movil').forEach(el => {
      const idx = Number(el.getAttribute('data-posicion-anuncio'));
      const an = anuncios.find(a => Number(a.posicion) === idx);
      const foto = an ? (an.imagen_movil || an.imagen || an.imagen_desktop) : null;
      if (an && foto) {
        el.innerHTML = `<a href="${an.link || '#'}" target="_blank" rel="noopener"><img src="${normalizarUrlImagen(foto)}" alt="${an.nombre || 'Publicidad'}" loading="lazy"></a>`;
      }
    });
  } catch (e) {}
}

async function inicializarWidgets() {
  const f = document.getElementById('widget-fecha');
  if (f) f.innerHTML = `📅 ${new Date().toLocaleDateString('es-MX', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}`;
  try {
    const c = await (await fetch('https://api.open-meteo.com/v1/forecast?latitude=31.6904&longitude=-106.4245&current=temperature_2m,relative_humidity_2m,apparent_temperature')).json();
    if (c?.current) {
      document.getElementById('clima-principal').innerText = `Juárez: ${Math.round(c.current.temperature_2m)}°C`;
      document.getElementById('clima-detalles').innerText = `Sensación: ${Math.round(c.current.apparent_temperature)}°C | Humedad: ${c.current.relative_humidity_2m}%`;
    }
  } catch (e) {}
  try {
    const d = await (await fetch('https://open.er-api.com/v6/latest/USD')).json();
    if (d?.rates?.MXN) document.getElementById('widget-dolar').innerHTML = `💵 Dólar: $${d.rates.MXN.toFixed(2)} MXN`;
  } catch (e) {}

  const btnP = document.getElementById('btn-menu-puentes');
  const dropP = document.getElementById('dropdown-puentes');
  if (btnP && dropP) {
    btnP.onclick = e => { e.stopPropagation(); dropP.style.display = dropP.style.display === 'block' ? 'none' : 'block'; };
    document.addEventListener('click', () => dropP.style.display = 'none');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(window.location.search);
  const catUrl = params.get('cat');
  if (catUrl) categoriaActual = catUrl.toLowerCase();

  document.querySelectorAll('#menu-navegacion a.nav-btn').forEach(link => {
    if (link.dataset.externo) return;
    const cat = (link.dataset.categoria || 'todas').toLowerCase();
    link.classList.toggle('active', cat === categoriaActual);
    link.addEventListener('click', e => {
      e.preventDefault();
      categoriaActual = cat;
      paginaActual = 0;
      document.querySelectorAll('#menu-navegacion a.nav-btn').forEach(a => a.classList.remove('active'));
      link.classList.add('active');
      const nuevaUrl = cat === 'todas' ? '/' : `/?cat=${encodeURIComponent(cat)}`;
      window.history.pushState({}, '', nuevaUrl);
      cargarNoticias(categoriaActual, 0);
    });
  });

  const buscador = document.getElementById('input-buscador-publico');
  if (buscador) {
    buscador.addEventListener('input', () => {
      const q = buscador.value.toLowerCase().trim();
      if (!q) {
        renderizarNoticias(noticiasCargadas);
        return;
      }
      const filtradas = noticiasCargadas.filter(n =>
        (n.titulo || '').toLowerCase().includes(q) ||
        (n.contenido || '').toLowerCase().includes(q) ||
        (n.categoria || '').toLowerCase().includes(q)
      );
      renderizarNoticias(filtradas);
    });
  }

  cargarNoticias(categoriaActual, 0);
  cargarDestacadas();
  inicializarPublicidad();
  inicializarWidgets();
});
