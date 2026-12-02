import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://akwnmorymjhthdkcebri.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFrd25tb3J5bWpodGhka2NlYnJpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODcwMTYwMTQsImV4cCI6MjEwMjU5MjAxNH0.bIwjqCL1ckId5hnGFPfropYBMrv92V7ecAYkGfe1QL8';
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

export default async function handler(req, res) {
  const rawId = req.query.id;
  const userAgent = (req.headers['user-agent'] || '').toLowerCase();

  // Detectar si quien entra es el robot de Facebook, WhatsApp, X/Twitter o Google
  const esBotSocial = /facebookexternalhit|whatsapp|twitterbot|telegrambot|linkedinbot|slackbot|discordbot|googlebot/i.test(userAgent);

  // Si es una persona normal navegando en Chrome/Safari/Móvil, mandarla directo a noticia.html (instantáneo y 0 gasto extra)
  if (!esBotSocial) {
    const idMatch = String(rawId || '').match(/^(\d+)/);
    const cleanId = idMatch ? idMatch[1] : '';
    return res.redirect(302, `/noticia.html?id=${cleanId}`);
  }

  // Si es Facebook/WhatsApp pidiendo la vista previa, consultar Supabase y devolver las etiquetas Open Graph
  let title = "PasóEnJuárez | Periódico digital";
  let desc = "Entérate de lo más relevante en Ciudad Juárez.";
  let image = "https://www.pasoenjuarez.com/images/header-bg.jpg";
  let url = `https://www.pasoenjuarez.com/api/noticia?id=${rawId || ''}`;

  if (rawId) {
    const idMatch = String(rawId).match(/^(\d+)/);
    const id = idMatch ? idMatch[1] : null;

    if (id) {
      try {
        let { data: nota } = await supabase
          .from('Noticias')
          .select('titulo, contenido, imagen_url, galeria, imagen, imagenes')
          .eq('id', id)
          .single();

        if (!nota) {
          const resAlt = await supabase
            .from('noticias')
            .select('titulo, contenido, imagen_url, galeria, imagen, imagenes')
            .eq('id', id)
            .single();
          nota = resAlt.data;
        }

        if (nota) {
          title = nota.titulo ? `${nota.titulo} | PasóEnJuárez` : title;
          if (nota.contenido) {
            desc = nota.contenido.replace(/<[^>]*>/g, '').substring(0, 160) + '...';
          }

          const textoImagenes = nota.imagen_url || nota.galeria || nota.imagen || nota.imagenes;
          if (textoImagenes) {
            let listaFotos = Array.isArray(textoImagenes)
              ? textoImagenes
              : String(textoImagenes).split(/[,\n]+/);

            listaFotos = listaFotos
              .map(img => String(img).replace(/\\/g, '/').trim())
              .filter(img => img.length > 0);

            if (listaFotos.length > 0) {
              image = listaFotos[0].replace('https://akwnmorymjhthdkcebri.supabase.co', 'https://api.pasoenjuarez.com');
            }
          }
        }
      } catch (err) {
        console.error("Error al buscar en Supabase:", err);
      }
    }
  }

  const safeTitle = title.replace(/"/g, '&quot;');
  const safeDesc = desc.replace(/"/g, '&quot;');

  const htmlBot = `<!DOCTYPE html>
<html lang="es-MX">
<head>
  <meta charset="UTF-8">
  <title>${safeTitle}</title>
  <meta name="description" content="${safeDesc}">
  <meta property="og:type" content="article">
  <meta property="og:title" content="${safeTitle}">
  <meta property="og:description" content="${safeDesc}">
  <meta property="og:image" content="${image}">
  <meta property="og:url" content="${url}">
</head>
<body>
  <h1>${safeTitle}</h1>
  <p>${safeDesc}</p>
</body>
</html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');
  return res.status(200).send(htmlBot);
}
