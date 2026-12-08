-- =====================================================================
-- Meta de cantidad por artículo del inventario
-- (para saber cuántas unidades faltan: meta - cantidad)
-- Ejecutar UNA vez en Supabase > SQL Editor (es seguro repetirlo)
-- =====================================================================
alter table public.inventario add column if not exists meta int;       -- Cuántas necesitamos en total (vacío = sin meta)
alter table public.inventario drop constraint if exists inventario_meta_check; -- Borra la regla si ya existía
alter table public.inventario add constraint inventario_meta_check check (meta > 0); -- La meta, si existe, es mayor que cero
alter table public.inventario drop constraint if exists inventario_cantidad_check; -- La cantidad ya no tiene que ser al menos 1…
alter table public.inventario add constraint inventario_cantidad_check check (cantidad >= 0); -- …puede ser 0 si aún no tenemos ninguna

-- ---------- Verificación ----------
select column_name, data_type from information_schema.columns          -- Debe aparecer "meta"
 where table_schema = 'public' and table_name = 'inventario' and column_name in ('cantidad', 'meta');
