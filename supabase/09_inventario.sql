-- =====================================================================
-- Inventario de compras: artículos comprados para la boda
-- (estado, precio, quién lo guarda, qué se lleva a la Hacienda y qué
--  pasa con cada cosa después de la boda)
-- Ejecutar UNA vez en Supabase > SQL Editor > New query > Run
-- (es seguro repetirlo). Usa la misma carpeta privada "adjuntos" de
-- 05_adjuntos.sql para las fotos y facturas.
-- =====================================================================

-- ---------- Tabla de artículos ----------
create table if not exists public.inventario (                        -- Crea la tabla si no existe
  id              bigint generated always as identity primary key,    -- Identificador automático
  nombre          text not null check (char_length(nombre) between 1 and 160), -- Qué es (ej.: Lazos para sillas)
  cantidad        int not null default 1 check (cantidad >= 0),         -- Cuántas unidades tenemos
  meta            int check (meta > 0),                                -- Cuántas necesitamos en total (vacío = sin meta)
  categoria       text,                                                -- Grupo de la boda (los mismos 10 grupos de las tareas)
  tarea_id        bigint references public.tareas (id) on delete set null, -- Tarea relacionada (si se borra la tarea, el artículo queda suelto)
  estado          text not null default 'Por comprar'                  -- En qué va el artículo
                  check (estado in ('Por comprar','Comprado','Recibido','En el lugar','Devuelto')), -- Estados válidos
  proveedor       text,                                                -- Tienda o proveedor
  fecha_compra    date,                                                -- Cuándo se compró
  valor_estimado  numeric(14,0) check (valor_estimado >= 0),           -- Presupuesto del artículo (total, en pesos)
  valor_real      numeric(14,0) check (valor_real >= 0),               -- Lo que costó de verdad (total, en pesos)
  comprado_por    text,                                                -- Quién lo compró (Juan, Ana, familia…)
  guarda          text,                                                -- Quién lo tiene guardado
  llevar          boolean not null default false,                      -- ¿Hay que llevarlo a la Hacienda La Victoria?
  lleva           text,                                                -- Quién lo lleva
  dia_llevar      date,                                                -- Qué día se lleva (29 o 30 de enero)
  entregado       boolean not null default false,                      -- Ya se entregó en la Hacienda / al wedding planner
  destino         text check (destino in ('Vuelve a casa','Se devuelve','Se vende','Recuerdo','Se queda o se desecha')), -- Qué pasa después de la boda
  destino_hecho   boolean not null default false,                      -- Ya se hizo lo del destino
  notas           text,                                                -- Garantía, talla, color, etc.
  adjuntos        jsonb not null default '[]'::jsonb                   -- Fotos y facturas: [{ "ruta", "nombre", "tipo", "tamano", "subido_por", "fecha" }]
                  check (jsonb_typeof(adjuntos) = 'array'),            -- Siempre una lista
  creado_en       timestamptz not null default now(),                  -- Fecha de creación
  actualizado_en  timestamptz not null default now(),                  -- Última modificación
  actualizado_por text                                                 -- Correo de quien hizo la última modificación
);                                                                     -- Fin de la tabla
create index if not exists inventario_tarea_idx on public.inventario (tarea_id); -- Búsqueda rápida por tarea

-- ---------- Seguridad: solo Ana y Juan ----------
alter table public.inventario enable row level security;              -- Activa la seguridad por fila
drop policy if exists miembros_gestionan_inventario on public.inventario; -- Borra la política si ya existía
create policy miembros_gestionan_inventario on public.inventario       -- Política única
  for all to authenticated                                             -- Leer, crear, editar y borrar
  using (public.es_miembro()) with check (public.es_miembro());        -- Solo miembros
revoke all on public.inventario from anon;                             -- Visitantes sin sesión: nada
grant select, insert, update, delete on public.inventario to authenticated; -- Con sesión: gestionar (la política filtra)

-- ---------- Sello de modificación (misma función de las tareas) ----------
drop trigger if exists inventario_marcar on public.inventario;         -- Borra el disparador si existía
create trigger inventario_marcar                                       -- Crea el disparador
  before insert or update on public.inventario                         -- Antes de crear o editar
  for each row execute function public.marcar_actualizacion();         -- Guarda hora y correo de quien cambia

-- ---------- Actividad reciente: anota los cambios del inventario ----------
create or replace function public.registrar_inventario()               -- Anota cada cambio en el historial
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  v_usuario text := auth.jwt() ->> 'email';                            -- Correo de quien hace el cambio
  v_cambios jsonb;                                                     -- Diferencias entre antes y después
begin
  if v_usuario is null then return coalesce(new, old); end if;         -- Cambios del SQL Editor: no se anotan
  if tg_op = 'INSERT' then                                             -- Artículo nuevo
    insert into historial (tarea_codigo, tarea_titulo, accion, usuario)
    values ('INV', new.nombre, 'agregó al inventario', v_usuario);
    return new;
  elsif tg_op = 'UPDATE' then                                          -- Artículo editado
    select jsonb_object_agg(n.key, jsonb_build_object('antes', o.value, 'despues', n.value))
      into v_cambios
      from jsonb_each(to_jsonb(new)) n
      join jsonb_each(to_jsonb(old)) o on o.key = n.key
     where n.value is distinct from o.value
       and n.key not in ('actualizado_en', 'actualizado_por', 'creado_en'); -- Ignora los sellos de tiempo
    if v_cambios is not null then
      insert into historial (tarea_codigo, tarea_titulo, accion, cambios, usuario)
      values ('INV', new.nombre, 'actualizó en el inventario', v_cambios, v_usuario);
    end if;
    return new;
  else                                                                 -- Artículo eliminado
    insert into historial (tarea_codigo, tarea_titulo, accion, usuario)
    values ('INV', old.nombre, 'quitó del inventario', v_usuario);
    return old;
  end if;
end;
$$;

drop trigger if exists inventario_historial on public.inventario;      -- Borra el disparador si existía
create trigger inventario_historial                                    -- Crea el disparador
  after insert or update or delete on public.inventario                -- Después de cualquier cambio
  for each row execute function public.registrar_inventario();         -- Anota en el historial

-- ---------- Tiempo real (Ana ve los cambios de Juan al instante y viceversa) ----------
alter table public.inventario replica identity full;                   -- Envía la fila completa en los eventos
do $$
begin
  alter publication supabase_realtime add table public.inventario;     -- Publica los cambios del inventario
exception when duplicate_object then null;                             -- Si ya estaba, sigue
end $$;

-- ---------- Verificación ----------
select count(*) as articulos,                                          -- Debe dar 0 la primera vez
       (select relrowsecurity from pg_class where oid = 'public.inventario'::regclass) as seguridad_activa -- Debe dar true
  from public.inventario;
