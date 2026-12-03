import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://akwnmorymjhthdkcebri.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFrd25tb3J5bWpodGhka2NlYnJpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODcwMTYwMTQsImV4cCI6MjEwMjU5MjAxNH0.bIwjqCL1ckId5hnGFPfropYBMrv92V7ecAYkGfe1QL8';
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

export default async function handler(req, res) {
  const tipo = String(req.query.tipo || 'portada').toLowerCase();

  try {
    // 1. Consulta individual de una nota (para noticia.html)
    if (tipo === 'nota') {
      const id = String(req.query.id || '').match(/^(\d+)/)?.[1];
      if (!id) return res.status(400).json({ error: 'ID inválido' });

      let { data: nota } = await supabase
        .from('Noticias')
        .select('id, titulo, contenido, categoria, created_at, imagen_url, galeria, video_url')
        .eq('id', id)
        .single();

      if (!nota) {
        const resAlt = await supabase
          .from('noticias')
          .select('id, titulo, contenido, categoria, created_at, imagen_url, galeria, video_url')
          .eq('id', id)
          .single();
        nota = resAlt.data;
      }

      if (!nota) return res.status(404).json({ error: 'Noticia no encontrada' });

      res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600');
      return res.status(200).json({ nota });
    }

    // 2. Consulta de anuncios activos
    if (tipo === 'anuncios') {
      const { data, error } = await supabase
        .from('Anuncios')
        .select('posicion, imagen_desktop, imagen_movil, imagen, link, nombre');

      if (error) throw error;
      res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600');
      return res.status(200).json({ anuncios: data || [] });
    }

    // 3. Consulta de destacadas por categoría (solo 20 filas recientes, sin payload pesado)
    if (tipo === 'destacadas') {
      const { data, error } = await supabase
        .from('Noticias')
        .select('id, titulo, contenido, categoria, created_at, imagen_url, galeria, video_url')
        .order('created_at', { ascending: false })
        .limit(20);

      if (error) throw error;

      const ultimasPorCategoria = [];
      const vistas = new Set();
      for (const nota of data || []) {
        if (!nota.categoria) continue;
        const catNorm = nota.categoria.toLowerCase().trim();
        if (!vistas.has(catNorm)) {
          vistas.add(catNorm);
          ultimasPorCategoria.push(nota);
        }
        if (ultimasPorCategoria.length === 8) break;
      }

      res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=1800');
      return res.status(200).json({ destacadas: ultimasPorCategoria });
    }

    // 4. Consulta de portada / categorías paginadas
    const categoria = String(req.query.cat || 'todas').toLowerCase().trim();
    const pagina = Math.max(0, parseInt(req.query.page || '0', 10) || 0);
    const porPagina = 16;
    const inicio = pagina * porPagina;
    const fin = inicio + porPagina - 1;

    let query = supabase
      .from('Noticias')
      .select('id, titulo, contenido, categoria, created_at, imagen_url, galeria, video_url')
      .order('created_at', { ascending: false })
      .range(inicio, fin);

    if (categoria !== 'todas') {
      query = query.ilike('categoria', `%${categoria}%`);
    }

    const { data, error } = await query;
    if (error) throw error;

    res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=1800');
    return res.status(200).json({ noticias: data || [] });
  } catch (err) {
    console.error('Error en /api/feed:', err);
    return res.status(500).json({ error: 'Error al consultar el feed' });
  }
}
