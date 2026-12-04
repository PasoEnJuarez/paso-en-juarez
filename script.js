const SUPABASE_URL = 'https://pasoenjuarez-cache.direccion-pasoenjuarez.workers.dev';
const SUPABASE_DIRECT_ORIGIN = 'https://akwnmorymjhthdkcebri.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFrd25tb3J5bWpodGhka2NlYnJpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODcwMTYwMTQsImV4cCI6MjEwMjU5MjAxNH0.bIwjqCL1ckId5hnGFPfropYBMrv92V7ecAYkGfe1QL8';

const supabaseClient = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;

const SECCIONES_PORTADA = [
  'seguridad',
  'economia',
  'local',
  'politica',
  'tecnologia',
  'medio ambiente',
  'historia',
  'migracion',
  'clima',
  'cultura'
];

let listaNoticiasCargadas = [];
let idsDestacadasTop4 = new Set();
let paginaActual = 0;
const NOTICIAS_POR_PAGINA = 16;
let categoriaActual = 'todas';

const cacheNoticias = new Map();
const CACHE_TTL_MS = 15 * 60 * 1000;

function normalizarTextoCategoria(texto) {
  return (texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function proxificarUrlCloudflare(url) {
  if (!url || typeof url !== 'string') return url;
  const limpia = url.trim();
  if (limpia.startsWith(SUPABASE_DIRECT_ORIGIN)) {
    return limpia.replace(SUPABASE_DIRECT_ORIGIN, SUPABASE_URL);
  }
  return limpia;
}

function generarSlug(texto) {
  if (!texto) return 'noticia';
  return texto
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/[^a-z0-9 -]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function escapaHTML(texto) {
  if (!texto) return '';
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function registrarClicAnuncio(nombrePatrocinador, posicion, tipoDispositivo) {
  if (typeof gtag === 'function') {
    gtag('event', 'clic_publicidad', {
      'nombre_anuncio': nombrePatrocinador || 'Anuncio sin nombre',
      'posicion': posicion,
      'dispositivo': tipoDispositivo
    });
  }
}

function obtenerListaFotos(nota) {
  if (!nota) return [];
  const textoImagenes = nota.imagen_url || nota.galeria || nota.imagen || nota.imagenes;
  if (!textoImagenes) return [];
  let listaFotos = Array.isArray(textoImagenes) ? textoImagenes : String(textoImagenes).split(',');
  return listaFotos
    .map(img => proxificarUrlCloudflare(String(img).replace(/\\/g, '/').trim()))
    .filter(img => img.length > 0);
}

function obtenerYouTubeId(videoUrl) {
  if (!videoUrl) return '';
  const urlTrim = videoUrl.trim();
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|shorts\/)([^#&?]*).*/;
  const match = urlTrim.match(regExp);
  return (match && match[2].length === 11) ? match[2] : '';
}

function obtenerImagenPrincipal(nota) {
  const fotos = obtenerListaFotos(nota);
  if (fotos.length > 0) return fotos[0];
  const ytId = obtenerYouTubeId(nota.video_url);
  if (ytId) return `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`;
  return 'images/header-bg.jpg';
}

function construirUrlNoticia(idNota, tituloOpcional = '') {
  const noticia = listaNoticiasCargadas.find(n => String(n.id) === String(idNota));
  const tituloFinal = (noticia && noticia.titulo) ? noticia.titulo : tituloOpcional;
  if (tituloFinal) {
    const slug = generarSlug(tituloFinal);
    return `/api/noticia?id=${encodeURIComponent(idNota)}/${encodeURIComponent(slug)}`;
  }
  return `/api/noticia?id=${encodeURIComponent(idNota)}`;
}

function abrirModalNoticia(idNota, tituloOpcional = '') {
  window.location.href = construirUrlNoticia(idNota, tituloOpcional);
}

async function inicializarPublicidad() {
  if (!supabaseClient) return;

  try {
    let anuncios = null;
    const cacheAnuncios = localStorage.getItem('cache_anuncios_v2');
    const cacheTime = localStorage.getItem('cache_anuncios_time');
    const ahora = Date.now();

    if (cacheAnuncios && cacheTime && (ahora - Number(cacheTime) < CACHE_TTL_MS)) {
      anuncios = JSON.parse(cacheAnuncios);
    } else {
      const { data, error } = await supabaseClient
        .from('Anuncios')
        .select('posicion, imagen_desktop, imagen_movil, link, nombre');

      if (!error && data) {
        anuncios = data;
        localStorage.setItem('cache_anuncios_v2', JSON.stringify(anuncios));
        localStorage.setItem('cache_anuncios_time', ahora.toString());
      }
    }

    if (!anuncios) return;

    const espaciosEscritorio = document.querySelectorAll('.sidebar-portada .caja-banner-vertical');
    espaciosEscritorio.forEach((contenedor) => {
      const index = Number(contenedor.getAttribute('data-posicion-anuncio'));
      const anuncio = anuncios.find(a => Number(a.posicion) === index);
      let foto = anuncio ? proxificarUrlCloudflare(anuncio.imagen_desktop) : null;

      if (anuncio && foto) {
        contenedor.style.display = 'block';
        contenedor.innerHTML = `
          <a href="${escapaHTML(anuncio.link || '#')}" target="_blank" rel="noopener noreferrer" class="enlace-banner-publicitario" style="display:block;">
            <img src="${escapaHTML(foto)}" alt="${escapaHTML(anuncio.nombre || 'Anuncio')}" style="width:100%; height:auto; object-fit:cover; border-radius:4px;" loading="lazy">
          </a>
          <small style="display:block; font-size:10px; color:#888; text-transform:uppercase; margin-top:4px;">Publicidad</small>`;

        const enlace = contenedor.querySelector('.enlace-banner-publicitario');
        if (enlace) {
          enlace.addEventListener('click', () => registrarClicAnuncio(anuncio.nombre, index, 'escritorio'));
        }
      } else {
        contenedor.style.display = 'none';
        contenedor.innerHTML = '';
      }
    });

    const espaciosMovil = document.querySelectorAll('.caja-banner-movil');
    espaciosMovil.forEach((contenedor) => {
      const indexStr = contenedor.getAttribute('data-posicion-anuncio');
      if (indexStr !== null) {
        const index = Number(indexStr);
        const anuncio = anuncios.find(a => Number(a.posicion) === index);
        let fotoMovil = anuncio ? proxificarUrlCloudflare(anuncio.imagen_movil) : null;

        if (anuncio && fotoMovil) {
          contenedor.style.display = 'block';
          contenedor.innerHTML = `
            <a href="${escapaHTML(anuncio.link || '#')}" target="_blank" rel="noopener noreferrer" class="enlace-banner-publicitario" style="width:100%; height:100%; display:block;">
              <img src="${escapaHTML(fotoMovil)}" alt="${escapaHTML(anuncio.nombre || 'Anuncio Móvil')}" style="width:100%; height:100%; object-fit:contain;" loading="lazy">
            </a>`;

          const enlace = contenedor.querySelector('.enlace-banner-publicitario');
          if (enlace) {
            enlace.addEventListener('click', () => registrarClicAnuncio(anuncio.nombre, index, 'movil'));
          }
        } else {
          contenedor.style.display = 'none';
          contenedor.innerHTML = '';
        }
      }
    });

  } catch (err) {
    console.error("Error al cargar publicidad:", err);
  }
}

async function inicializarWidgetsGlobales() {
  const elFecha = document.getElementById('widget-fecha');
  if (elFecha) {
    const opciones = { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' };
    elFecha.innerHTML = `📅 ${new Date().toLocaleDateString('es-MX', opciones)}`;
  }

  const elClimaPrincipal = document.getElementById('clima-principal');
  const elClimaDetalles = document.getElementById('clima-detalles');

  if (elClimaPrincipal && elClimaDetalles) {
    try {
      const resClima = await fetch('https://api.open-meteo.com/v1/forecast?latitude=31.6904&longitude=-106.4245&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code');
      const dataClima = await resClima.json();

      if (dataClima && dataClima.current) {
        const temp = Math.round(dataClima.current.temperature_2m);
        const sensacion = Math.round(dataClima.current.apparent_temperature);
        const humedad = dataClima.current.relative_humidity_2m;
        const codigo = dataClima.current.weather_code;
        let condicion = "Despejado";
        if (codigo > 0 && codigo <= 3) condicion = "Parcialmente nublado";
        else if (codigo >= 45 && codigo <= 48) condicion = "Neblina";
        else if (codigo >= 51 && codigo <= 67) condicion = "Lluvia";
        else if (codigo >= 71 && codigo <= 77) condicion = "Nieve";
        else if (codigo >= 95) condicion = "Tormenta";

        elClimaPrincipal.innerText = `Juárez: ${temp}°C - ${condicion}`;
        elClimaDetalles.innerText = `Sensación: ${sensacion}°C | Humedad: ${humedad}%`;
      }
    } catch (e) {
      elClimaPrincipal.innerText = `Juárez: N/D`;
      elClimaDetalles.innerText = `No disponible`;
    }
  }

  const elDolar = document.getElementById('widget-dolar');
  if (elDolar) {
    try {
      const resDolar = await fetch('https://open.er-api.com/v6/latest/USD');
      const dataDolar = await resDolar.json();
      if (dataDolar && dataDolar.rates && dataDolar.rates.MXN) {
        elDolar.innerHTML = `💵 Dólar: <strong>$${dataDolar.rates.MXN.toFixed(2)} MXN</strong>`;
      }
    } catch (e) {
      elDolar.innerHTML = `💵 Dólar: N/D`;
    }
  }
}

async function cargarNoticiasDestacadasPorCategoria() {
  const contenedor = document.getElementById('contenedor-destacadas-grid');
  if (!contenedor || !supabaseClient) return;

  const ahora = Date.now();
  const cacheDestacadas = localStorage.getItem('cache_destacadas_secciones_v1');
  const cacheTime = localStorage.getItem('cache_destacadas_secciones_time');

  if (cacheDestacadas && cacheTime && (ahora - Number(cacheTime) < CACHE_TTL_MS)) {
    const parsed = JSON.parse(cacheDestacadas);
    idsDestacadasTop4 = new Set(parsed.map(n => String(n.id)));
    renderizarDestacadas(parsed, contenedor);
    if (listaNoticiasCargadas.length > 0) {
      const contNoticias = document.querySelector('.contenedor-noticias');
      renderizarPortadaCNN(listaNoticiasCargadas, contNoticias, false);
    }
    return;
  }

  try {
    const { data: destacadas, error } = await supabaseClient
      .from('Noticias')
      .select('id, titulo, contenido, categoria, created_at, imagen_url, galeria, video_url')
      .order('created_at', { ascending: false })
      .limit(120);

    if (error) throw error;

    const porSeccion = new Map();

    if (destacadas) {
      for (const nota of destacadas) {
        if (!nota.categoria) continue;
        const catNorm = normalizarTextoCategoria(nota.categoria);
        if (SECCIONES_PORTADA.includes(catNorm) && !porSeccion.has(catNorm)) {
          porSeccion.set(catNorm, nota);
        }
        if (porSeccion.size === SECCIONES_PORTADA.length) break;
      }
    }

    const listaFinal = SECCIONES_PORTADA
      .map(sec => porSeccion.get(sec))
      .filter(Boolean);

    if (listaFinal.length > 0) {
      idsDestacadasTop4 = new Set(listaFinal.map(n => String(n.id)));
      localStorage.setItem('cache_destacadas_secciones_v1', JSON.stringify(listaFinal));
      localStorage.setItem('cache_destacadas_secciones_time', ahora.toString());
      renderizarDestacadas(listaFinal, contenedor);
      if (listaNoticiasCargadas.length > 0) {
        const contNoticias = document.querySelector('.contenedor-noticias');
        renderizarPortadaCNN(listaNoticiasCargadas, contNoticias, false);
      }
    }
  } catch (err) {
    console.error("Error al cargar destacadas:", err);
  }
}

function renderizarDestacadas(listaDestacadas, contenedor) {
  contenedor.innerHTML = listaDestacadas.map(nota => {
    const fotoUrl = obtenerImagenPrincipal(nota);
    const resumen = escapaHTML((nota.contenido || '').replace(/\s+/g, ' ').trim().substring(0, 95) + '...');
    return `
      <article class="card-top-destacada" onclick="abrirModalNoticia('${escapaHTML(nota.id)}')">
        <div class="card-top-img">
          <img src="${escapaHTML(fotoUrl)}" alt="${escapaHTML(nota.titulo || 'Destacada')}" loading="lazy">
          <span class="badge-cat-img">${escapaHTML(nota.categoria || 'Juárez')}</span>
        </div>
        <h4>${escapaHTML(nota.titulo || '')}</h4>
        <p>${resumen}</p>
      </article>
    `;
  }).join('');
}

function renderizarPortadaCNN(noticias, contenedorGrid, esBusqueda = false) {
  const heroBloque = document.getElementById('bloque-hero-principal');
  const heroIzq = document.getElementById('hero-col-izq');
  const heroCentro = document.getElementById('hero-col-centro');
  const listaDesarrollo = document.getElementById('lista-en-desarrollo');
  const listaNoTePierdas = document.getElementById('lista-no-te-pierdas');

  if (noticias.length > 0) {
    const cintillo = document.getElementById('cintillo-urgente');
    const linkUrgente = document.getElementById('link-urgente');
    if (cintillo && linkUrgente) {
      linkUrgente.textContent = noticias[0].titulo;
      linkUrgente.href = construirUrlNoticia(noticias[0].id, noticias[0].titulo);
      cintillo.style.display = 'flex';
    }
  }

  if (esBusqueda || paginaActual > 0 || categoriaActual.toLowerCase() !== 'todas') {
    if (heroBloque) heroBloque.style.display = 'none';
    renderizarTarjetasGrid(noticias, contenedorGrid, esBusqueda);
    return;
  }

  const disponibles = noticias.filter(n => !idsDestacadasTop4.has(String(n.id)));
  const pool = disponibles.length >= 4 ? disponibles : noticias;

  if (pool.length < 4) {
    if (heroBloque) heroBloque.style.display = 'none';
    renderizarTarjetasGrid(pool, contenedorGrid, esBusqueda);
    return;
  }

  if (heroBloque) heroBloque.style.display = 'grid';

  const notaPrincipal = pool[0];
  const resumenHero = escapaHTML((notaPrincipal.contenido || '').replace(/\s+/g, ' ').trim().substring(0, 185) + '...');
  const subNotas = pool.slice(1, 3);
  if (heroIzq) {
    heroIzq.innerHTML = `
      <span class="hero-etiqueta-roja">ÚLTIMA HORA · ${escapaHTML(notaPrincipal.categoria || 'CIUDAD JUÁREZ')}</span>
      <h1 onclick="abrirModalNoticia('${escapaHTML(notaPrincipal.id)}')">${escapaHTML(notaPrincipal.titulo)}</h1>
      <p onclick="abrirModalNoticia('${escapaHTML(notaPrincipal.id)}')">${resumenHero}</p>
      <ul class="hero-bullets">
        ${subNotas.map(sn => `<li onclick="abrirModalNoticia('${escapaHTML(sn.id)}')">${escapaHTML(sn.titulo)}</li>`).join('')}
      </ul>
    `;
  }

  if (heroCentro) {
    const imgHero = obtenerImagenPrincipal(notaPrincipal);
    heroCentro.onclick = () => abrirModalNoticia(notaPrincipal.id);
    heroCentro.innerHTML = `
      <img src="${escapaHTML(imgHero)}" alt="${escapaHTML(notaPrincipal.titulo)}">
      <span class="hero-badge-sobre-foto">LO MÁS RECIENTE</span>
    `;
  }

  if (listaDesarrollo) {
    const enDesarrollo = pool.slice(3, 7);
    listaDesarrollo.innerHTML = enDesarrollo.map(nota => {
      const hora = nota.created_at
        ? new Date(nota.created_at).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
        : 'Hoy';
      const thumb = obtenerImagenPrincipal(nota);
      return `
        <div class="item-desarrollo" onclick="abrirModalNoticia('${escapaHTML(nota.id)}')">
          <span class="hora-tag">${escapaHTML(hora)}</span>
          <img src="${escapaHTML(thumb)}" alt="${escapaHTML(nota.titulo)}" loading="lazy">
          <h4>${escapaHTML(nota.titulo)}</h4>
        </div>
      `;
    }).join('');
  }

  if (listaNoTePierdas) {
    const sidebarNotas = pool.slice(7, 12);
    listaNoTePierdas.innerHTML = sidebarNotas.map(nota => {
      const thumb = obtenerImagenPrincipal(nota);
      return `
        <div class="item-sidebar-portada" onclick="abrirModalNoticia('${escapaHTML(nota.id)}')">
          <img src="${escapaHTML(thumb)}" alt="${escapaHTML(nota.titulo)}" loading="lazy">
          <h4><span>${escapaHTML(nota.categoria || 'Juárez')}:</span> ${escapaHTML(nota.titulo)}</h4>
        </div>
      `;
    }).join('');
  }

  const restoNoticias = pool.slice(7);
  renderizarTarjetasGrid(restoNoticias, contenedorGrid, false);
}

function renderizarTarjetasGrid(noticiasAMostrar, contenedor, esResultadoBusqueda = false) {
  if (!contenedor) return;

  const htmlNoticias = noticiasAMostrar.map(nota => {
    const imgUrl = obtenerImagenPrincipal(nota);
    const resumen = escapaHTML((nota.contenido || '').replace(/\s+/g, ' ').trim().substring(0, 110) + '...');

    return `
      <article class="card-noticia-cnn" onclick="abrirModalNoticia('${escapaHTML(nota.id)}')">
        <div class="thumb-wrap">
          <img src="${escapaHTML(imgUrl)}" alt="${escapaHTML(nota.titulo || 'Noticia')}" loading="lazy">
          <span class="badge-minuto">${escapaHTML(nota.categoria || 'Juárez')}</span>
        </div>
        <h3>${escapaHTML(nota.titulo || 'Sin título')}</h3>
        <p>${resumen}</p>
      </article>`;
  }).join('');

  let botonesPaginacion = '';
  if (!esResultadoBusqueda) {
    botonesPaginacion = `
      <div class="paginacion-editorial">
        <button id="btn-Anterior" class="btn-pag" ${paginaActual === 0 ? 'disabled' : ''}>← Página Anterior</button>
        <span style="font-size: 0.9rem; color: #555; font-weight: 700;">Página ${paginaActual + 1}</span>
        <button id="btn-Siguiente" class="btn-pag">Página Siguiente →</button>
      </div>
    `;
  }

  contenedor.innerHTML = htmlNoticias + botonesPaginacion;

  if (!esResultadoBusqueda) {
    document.getElementById('btn-Siguiente')?.addEventListener('click', () => {
      cargarNoticiasEnVivo(categoriaActual, 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    document.getElementById('btn-Anterior')?.addEventListener('click', () => {
      cargarNoticiasEnVivo(categoriaActual, -1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
}

async function cargarNoticiasEnVivo(categoria = 'todas', direccion = 0) {
  const contenedorNoticias = document.querySelector('.contenedor-noticias');
  if (!supabaseClient) return;

  categoriaActual = categoria;
  paginaActual += direccion;
  if (paginaActual < 0) paginaActual = 0;

  const inicio = paginaActual * NOTICIAS_POR_PAGINA;
  const fin = inicio + NOTICIAS_POR_PAGINA - 1;
  const claveCache = `${categoria}_${paginaActual}`;
  const horaActual = Date.now();

  if (cacheNoticias.has(claveCache)) {
    const { timestamp, data } = cacheNoticias.get(claveCache);
    if (horaActual - timestamp < CACHE_TTL_MS) {
      listaNoticiasCargadas = data;
      renderizarPortadaCNN(data, contenedorNoticias, false);
      return;
    }
  }

  if (contenedorNoticias) {
    contenedorNoticias.innerHTML = `<p style="grid-column: 1 / -1; text-align: center; padding: 40px; color: #666;">Cargando información...</p>`;
  }

  try {
    let query = supabaseClient
      .from('Noticias')
      .select('id, titulo, contenido, categoria, created_at, imagen_url, galeria, video_url')
      .order('created_at', { ascending: false })
      .range(inicio, fin);

    if (categoria && categoria.toLowerCase() !== 'todas') {
      query = query.ilike('categoria', `%${categoria.trim()}%`);
    }

    let { data: noticias, error } = await query;
    if (error) console.error("Error al cargar noticias:", error);

    listaNoticiasCargadas = noticias || [];

    if (listaNoticiasCargadas.length > 0 && categoria === 'todas' && paginaActual === 0) {
      try {
        localStorage.setItem('cache_noticias_portada_v1', JSON.stringify(listaNoticiasCargadas));
      } catch (e) {}
    }

    cacheNoticias.set(claveCache, {
      timestamp: horaActual,
      data: listaNoticiasCargadas
    });

    if (!listaNoticiasCargadas.length) {
      if (paginaActual > 0) paginaActual--;
      if (contenedorNoticias) {
        contenedorNoticias.innerHTML = `<p style="grid-column: 1 / -1; text-align: center; padding: 30px; color: #555;">No hay más noticias en esta categoría.</p>`;
      }
      return;
    }

    renderizarPortadaCNN(listaNoticiasCargadas, contenedorNoticias, false);

  } catch (err) {
    console.error("Error general:", err);
  }
}

function iniciarCarruselDestacadas() {
  const carrusel = document.getElementById('contenedor-destacadas-grid');
  if (!carrusel) return;

  const intervaloMs = 4000;
  let timerId = null;

  const avanzar = () => {
    const tarjetas = carrusel.querySelectorAll('.card-top-destacada');
    if (tarjetas.length <= 1) return;

    const anchoPaso = tarjetas[0].getBoundingClientRect().width + 18;
    const maxScroll = carrusel.scrollWidth - carrusel.clientWidth;

    if (maxScroll <= 0) return;

    if (carrusel.scrollLeft + anchoPaso >= maxScroll - 4) {
      carrusel.scrollTo({ left: 0, behavior: 'smooth' });
    } else {
      carrusel.scrollBy({ left: anchoPaso, behavior: 'smooth' });
    }
  };

  const iniciar = () => {
    detener();
    timerId = setInterval(avanzar, intervaloMs);
  };

  const detener = () => {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  };

  carrusel.addEventListener('mouseenter', detener);
  carrusel.addEventListener('mouseleave', iniciar);
  carrusel.addEventListener('touchstart', detener, { passive: true });
  carrusel.addEventListener('touchend', () => setTimeout(iniciar, 2500), { passive: true });

  iniciar();
}

document.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(window.location.search);
  const catUrl = params.get('cat');
  const categoriaInicial = catUrl ? catUrl.toLowerCase().trim() : 'todas';

  if (catUrl) {
    document.querySelectorAll('#menu-navegacion .nav-btn').forEach(btn => {
      if (btn.getAttribute('data-categoria') === categoriaInicial) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });
  }

  cargarNoticiasEnVivo(categoriaInicial, 0);
  cargarNoticiasDestacadasPorCategoria();
  iniciarCarruselDestacadas();
  inicializarPublicidad();
  inicializarWidgetsGlobales();

  const btnMenuPuentes = document.getElementById('btn-menu-puentes');
  const dropdownPuentes = document.getElementById('dropdown-puentes');

  if (btnMenuPuentes && dropdownPuentes) {
    btnMenuPuentes.addEventListener('click', (e) => {
      e.stopPropagation();
      dropdownPuentes.style.display = dropdownPuentes.style.display === 'block' ? 'none' : 'block';
    });
    document.addEventListener('click', () => {
      dropdownPuentes.style.display = 'none';
    });
  }

  document.querySelectorAll('#menu-navegacion .nav-btn').forEach(btn => {
    if (btn.getAttribute('data-externo') === 'true') return;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const cat = btn.getAttribute('data-categoria');

      document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      paginaActual = 0;

      const nuevaUrl = cat === 'todas' ? window.location.pathname : `?cat=${encodeURIComponent(cat)}`;
      window.history.pushState({ path: nuevaUrl }, '', nuevaUrl);

      const inputBuscador = document.getElementById('input-buscador-publico');
      if (inputBuscador) inputBuscador.value = '';

      cargarNoticiasEnVivo(cat, 0);
    });
  });

  const inputBuscadorPublico = document.getElementById('input-buscador-publico');
  if (inputBuscadorPublico) {
    inputBuscadorPublico.addEventListener('input', (e) => {
      const textoBusqueda = e.target.value.toLowerCase().trim();
      const contenedorNoticias = document.querySelector('.contenedor-noticias');
      const heroBloque = document.getElementById('bloque-hero-principal');
      if (!contenedorNoticias) return;

      if (textoBusqueda === '') {
        renderizarPortadaCNN(listaNoticiasCargadas, contenedorNoticias, false);
        return;
      }

      const noticiasFiltradas = listaNoticiasCargadas.filter(nota => {
        const titulo = nota.titulo ? nota.titulo.toLowerCase() : '';
        const contenido = nota.contenido ? nota.contenido.toLowerCase() : '';
        const categoria = nota.categoria ? nota.categoria.toLowerCase() : '';
        return titulo.includes(textoBusqueda) || contenido.includes(textoBusqueda) || categoria.includes(textoBusqueda);
      });

      if (noticiasFiltradas.length === 0) {
        if (heroBloque) heroBloque.style.display = 'none';
        contenedorNoticias.innerHTML = `<p style="grid-column: 1 / -1; text-align: center; padding: 30px; color: #555;">No se encontraron noticias con "${escapaHTML(e.target.value)}"</p>`;
        return;
      }

      renderizarPortadaCNN(noticiasFiltradas, contenedorNoticias, true);
    });
  }
});
