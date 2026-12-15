-- Extiende la fecha límite para confirmar asistencia al viernes 18 de diciembre de 2026 (antes: 11 de diciembre)
create or replace function public.inv_limite()            -- Reemplaza la función que devuelve la fecha límite
returns timestamptz language sql immutable as $$
  select timestamptz '2026-12-18 23:59:59-05';             -- 18 dic, 11:59 p. m. de Bogotá (UTC-5 todo el año)
$$;                                                        -- Fin de la función
grant execute on function public.inv_limite() to anon, authenticated; -- Mantiene el permiso para la invitación
select public.inv_limite() as nueva_fecha_limite;          -- Muestra la nueva fecha para verificar
