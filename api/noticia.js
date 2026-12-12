import fs from 'fs';
import path from 'path';

const SUPABASE_CACHE_URL = 'https://pasoenjuarez-cache.direccion-pasoenjuarez.workers.dev';
const SUPABASE_DIRECT_ORIGIN = 'https://akwnmorymjhthdkcebri.supabase.co';
const SUPABASE_KEY =
  process.env.SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFrd25tb3J5bWpodGhka2NlYnJpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODcwMTYwMTQsImV4cCI6MjEwMjU5MjAxNH0.bIwjqCL1ckId5hnGFPfropYBMrv92V7ecAYkGfe1QL8';

function proxificarUrlCloudflare(url) {
  if (!url || typeof url !== 'string') return url;
  const limpia = url.trim();
  if (limpia.startsWith(SUPABASE_DIRECT_ORIGIN)) {
    return limpia.replace(SUPABASE_DIRECT_ORIGIN, SUPABASE_CACHE_URL);
  }
  return limpia;
}

function escaparHtml(texto) {
  return String(texto || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function obtenerFotoOg(nota) {
  const raw = nota.imagen_url || nota.galeria || nota.imagen || nota.imagenes;
  if (raw) {
    const lista = Array.isArray(raw) ? raw : String(raw).split(',');
    const primera = lista.map((s) => String(s).trim()).find(Boolean);
    if (primera) {
      const urlProxificada = proxificarUrlCloudflare(primera);
      return urlProxificada.startsWith('http')
        ? urlProxificada
        : `https://pasoenjuarez.com/${urlProxificada.replace(/^\/+/, '')}`;
    }
  }
  if (nota.video_url) {
    const match = String(nota.video_url).match(
      /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|shorts\/)([^#&?]*).*/
    );
    if (match && match[2].length === 11) {
      return `https://img.youtube.com/vi/${match[2]}/hqdefault.jpg`;
    }
  }
  return 'https://pasoenjuarez.com/images/header-bg.jpg';
}

function reemplazarMeta(html, selectorAttr, attrName, contenido) {
  const regex = new RegExp(`<meta\\s+[^>]*${selectorAttr}=["']${attrName}["'][^>]*>`, 'i');
  const nuevaEtiqueta = `<meta ${selectorAttr}="${attrName}" content="${contenido}">`;
  if (regex.test(html)) {
    return html.replace(regex, nuevaEtiqueta);
  }
  return html.replace('</head>', `  ${nuevaEtiqueta}\n</head>`);
}

async function consultarNotaPorId(idLimpio) {
  const tablas = ['Noticias', 'noticias'];
  for (const tabla of tablas) {
    try {
      const endpoint = `${SUPABASE_CACHE_URL}/rest/v1/${tabla}?id=eq.${encodeURIComponent(
        idLimpio
      )}&select=id,titulo,contenido,categoria,created_at,imagen_url,galeria,video_url&limit=1`;

      const respuesta = await fetch(endpoint, {
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          Accept: 'application/json',
        },
      });

      if (respuesta.ok) {
        const filas = await respuesta.json();
        if (Array.isArray(filas) && filas.length > 0) {
          return filas[0];
        }
      }
    } catch (e) {
      console.error(`Error consultando tabla ${tabla}:`, e);
    }
  }
  return null;
}

function leerPlantillaNoticia() {
  const candidatos = [
    path.join(process.cwd(), 'noticia.html'),
    path.join(__dirname || process.cwd(), '..', 'noticia.html'),
  ];
  for (const ruta of candidatos) {
    if (fs.existsSync(ruta)) {
      return fs.readFileSync(ruta, 'utf8');
    }
  }
  return null;
}

export default async function handler(req, res) {
  try {
    const rawId = String((req.query && req.query.id) || '');
    const idLimpio = rawId.match(/^(\d+)/)?.[1];

    let html = leerPlantillaNoticia();
    if (!html) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send(
        '<!DOCTYPE html><html lang="es-MX"><head><meta charset="UTF-8"><title>PasóEnJuárez</title></head><body><p>Cargando noticia...</p><script>window.location.href="/index.html";</script></body></html>'
      );
    }

    if (idLimpio) {
      const nota = await consultarNotaPorId(idLimpio);

      if (nota) {
        const titulo = escaparHtml(nota.titulo || 'PasóEnJuárez');
        const tituloCompleto = `${titulo} | PasóEnJuárez`;
        const descripcion = escaparHtml(
          (nota.contenido || '').replace(/\s+/g, ' ').trim().substring(0, 160)
        );
        const imagenOg = escaparHtml(obtenerFotoOg(nota));
        const urlCanonical = escaparHtml(
          `https://pasoenjuarez.com/api/noticia?id=${encodeURIComponent(rawId)}`
        );

        html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${tituloCompleto}</title>`);
        html = reemplazarMeta(html, 'name', 'description', descripcion);
        html = reemplazarMeta(html, 'property', 'og:title', tituloCompleto);
        html = reemplazarMeta(html, 'property', 'og:description', descripcion);
        html = reemplazarMeta(html, 'property', 'og:image', imagenOg);
        html = reemplazarMeta(html, 'property', 'og:url', urlCanonical);
        html = reemplazarMeta(html, 'property', 'og:type', 'article');
        html = reemplazarMeta(html, 'name', 'twitter:card', 'summary_large_image');
        html = reemplazarMeta(html, 'name', 'twitter:title', tituloCompleto);
        html = reemplazarMeta(html, 'name', 'twitter:description', descripcion);
        html = reemplazarMeta(html, 'name', 'twitter:image', imagenOg);

        const linkCanonicalRegex = /<link\s+[^>]*rel=["']canonical["'][^>]*>/i;
        const nuevaCanonical = `<link rel="canonical" id="canonical-url" href="${urlCanonical}">`;
        if (linkCanonicalRegex.test(html)) {
          html = html.replace(linkCanonicalRegex, nuevaCanonical);
        } else {
          html = html.replace('</head>', `  ${nuevaCanonical}\n</head>`);
        }
      }
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=1800');
    return res.status(200).send(html);
  } catch (err) {
    console.error('Error en api/noticia.js:', err);
    return res.status(500).send('Error al cargar la noticia');
  }
}
