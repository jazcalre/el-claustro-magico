-- Examen extraordinario de los TIMOS (misión presencial 3, viernes 25/12/2026).
-- Solo AGREGA tablas nuevas con prefijo timos_: no modifica ni borra perfiles, casas, Copa, Diario, Umbral, Búho, Legado, Defensa, Cromos ni Runas.
-- Se puede correr más de una vez sin problema: conserva las preguntas editadas, la configuración y las partidas jugadas.

-- Configuración general (una sola fila).
create table if not exists public.timos_config (
  id int primary key default 1 check (id = 1),
  habilitada_at timestamptz,                                               -- null = oculta para los profesores
  duracion_seg int not null default 15 check (duracion_seg between 5 and 120),
  puntos int not null default 10 check (puntos between 0 and 500),         -- puntos oficiales para la casa ganadora
  excluidos text[] not null default '{}',                                  -- profesores ausentes (solo para este examen)
  portadas jsonb not null default '{}',                                    -- {materia: ruta} cuando la Dirección cambia una portada
  ensayo_id uuid,                                                          -- el ensayo abierto
  oficial_id uuid,                                                         -- la única partida que cuenta para la Copa
  updated_at timestamptz not null default now()
);
insert into public.timos_config (id) values (1) on conflict (id) do nothing;

-- Banco de preguntas. correcta: 0 = A, 1 = B, 2 = C, 3 = D.
create table if not exists public.timos_preguntas (
  id uuid primary key default gen_random_uuid(),
  banco text not null check (banco in ('oficial', 'ensayo', 'desempate')),
  materia text not null check (materia in ('magia', 'farandula', 'deportes', 'historia', 'universal', 'secretos')),
  orden int not null,
  enunciado text not null,
  opciones text[] not null check (cardinality(opciones) = 4),
  correcta int not null check (correcta between 0 and 3),
  imagen text,                                                             -- /timos/… (incluida en la web) o timos/… (depósito privado «copa»)
  updated_at timestamptz not null default now()
);

-- Una fila por partida. Las preguntas y los participantes se copian al iniciar: editar el banco no altera un examen en juego.
create table if not exists public.timos_partidas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('oficial', 'ensayo')),
  estado text not null default 'sala' check (estado in ('sala', 'en_curso', 'finalizada', 'cancelada')),
  fase text not null default 'sala' check (fase in ('sala', 'portada', 'pregunta', 'fin', 'honores', 'ranking', 'puntos')),
  indice int not null default 0,
  paso int not null default 0,
  version int not null default 1,                                          -- cada avance la sube: un doble toque no saltea nada
  convocados jsonb not null default '{}',                                  -- solo ensayos: {reales: [...], simulados: n}
  participantes jsonb,
  preguntas jsonb,
  lanzadas jsonb not null default '{}',                                    -- {indice: {abre, cierra, cerrada}} en hora del servidor
  ganador text,
  casa_ganadora text check (casa_ganadora in ('gryffindor', 'hufflepuff', 'slytherin', 'ravenclaw')),
  puntos int not null default 0,
  resultado jsonb,
  confirmada_at timestamptz,
  created_at timestamptz not null default now(),
  check (tipo = 'oficial' or (casa_ganadora is null and puntos = 0))       -- un ensayo no puede tener puntos oficiales
);

-- La clave primaria impide dos respuestas del mismo profesor a la misma pregunta.
create table if not exists public.timos_respuestas (
  partida uuid not null references public.timos_partidas (id) on delete cascade,
  indice int not null,
  jugador text not null,
  opcion int not null check (opcion between 0 and 3),
  at timestamptz not null,                                                 -- hora del servidor
  ms int not null,
  primary key (partida, indice, jugador)
);

create table if not exists public.timos_presencia (
  partida uuid not null references public.timos_partidas (id) on delete cascade,
  jugador text not null,
  listo boolean not null default false,
  visto_at timestamptz not null default now(),
  primary key (partida, jugador)
);

-- Televisores y proyectores: muestran un código y la Dirección los vincula desde su celular.
create table if not exists public.timos_pantallas (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  vinculada_at timestamptz,
  visto_at timestamptz not null default now(),
  precarga text,
  created_at timestamptz not null default now()
);

-- Banco precargado: solo si está vacío, para no pisar ni revivir preguntas que la Dirección haya cambiado.
insert into public.timos_preguntas (banco, materia, orden, enunciado, opciones, correcta, imagen)
select * from (values
  ('oficial', 'magia', 1, '¿Qué forma tiene el Patronus de Hermione Granger?', array['Cisne', 'Nutria', 'Liebre', 'Gato'], 1, null),
  ('oficial', 'magia', 2, '¿A qué escuela de magia asistía Fleur Delacour?', array['Durmstrang', 'Ilvermorny', 'Hogwarts', 'Beauxbatons'], 3, null),
  ('oficial', 'magia', 3, '¿Quién era el padrino de Harry Potter?', array['Remus Lupin', 'Sirius Black', 'Severus Snape', 'Albus Dumbledore'], 1, null),
  ('oficial', 'magia', 4, '¿Qué asignatura enseñaba Snape cuando Harry ingresó a Hogwarts?', array['Defensa contra las Artes Oscuras', 'Transformaciones', 'Pociones', 'Encantamientos'], 2, null),
  ('oficial', 'magia', 5, '¿Qué tipo de criatura es Dobby?', array['Duende', 'Elfo doméstico', 'Trasgo', 'Gnomo'], 1, null),
  ('oficial', 'farandula', 6, '¿Quién popularizó la frase «Lo dejo a tu criterio»?', array['Wanda Nara', 'Moria Casán', 'Karina Jelinek', 'Nazarena Vélez'], 2, null),
  ('oficial', 'farandula', 7, '¿Cómo se llamaba artísticamente la hermana gemela de Mirtha Legrand?', array['Graciela Legrand', 'Silvia Legrand', 'Susana Legrand', 'Norma Legrand'], 1, null),
  ('oficial', 'farandula', 8, '¿Con qué empresa estaba vinculada la familia de Ricardo Fort?', array['Arcor', 'Georgalos', 'Havanna', 'Felfort'], 3, null),
  ('oficial', 'farandula', 9, '¿Qué diva argentina se caracteriza por su «lengua karateca»?', array['Carmen Barbieri', 'Moria Casán', 'Susana Giménez', 'Graciela Alfano'], 1, null),
  ('oficial', 'farandula', 10, '¿En qué año comenzó a emitirse Hola Susana?', array['1984', '1987', '1991', '1995'], 1, null),
  ('oficial', 'deportes', 11, '¿Qué selección derrotó a Argentina en su debut en Qatar 2022?', array['México', 'Polonia', 'Arabia Saudita', 'Países Bajos'], 2, null),
  ('oficial', 'deportes', 12, '¿Cuántos campeonatos mundiales de Fórmula 1 ganó Juan Manuel Fangio?', array['3', '4', '7', '5'], 3, null),
  ('oficial', 'deportes', 13, '¿En qué Juegos Olímpicos ganó el oro la Generación Dorada de básquet?', array['Sídney 2000', 'Atenas 2004', 'Pekín 2008', 'Londres 2012'], 1, null),
  ('oficial', 'deportes', 14, '¿A quién derrotó Juan Martín del Potro en la final del US Open de 2009?', array['Rafael Nadal', 'Novak Djokovic', 'Roger Federer', 'Andy Murray'], 2, null),
  ('oficial', 'deportes', 15, '¿A qué tenista venció Gabriela Sabatini para ganar el US Open de 1990?', array['Martina Navratilova', 'Steffi Graf', 'Monica Seles', 'Chris Evert'], 1, null),
  ('oficial', 'historia', 16, '¿Cómo se llamaba la banda musical de Rebelde Way?', array['Teen Angels', 'Bandana', 'Mambrú', 'Erreway'], 3, null),
  ('oficial', 'historia', 17, '¿Qué función de MSN Messenger se usaba para llamar la atención de un contacto?', array['Toque', 'Zumbido', 'Alerta', 'Guiño'], 1, null),
  ('oficial', 'historia', 18, 'Identificá este artefacto muggle.', array['Furby', 'Digivice', 'Tamagotchi', 'Polly Pocket'], 2, '/timos/artefacto.webp'),
  ('oficial', 'historia', 19, '¿Qué significaban las siglas del programa CQC?', array['Cada Quien Cuenta', 'Caiga Quien Caiga', 'Cosas Que Contamos', 'Cueste lo Que Cueste'], 1, null),
  ('oficial', 'historia', 20, '¿Cuál era el nombre del videojuego de la serpiente que venía en los clásicos celulares Nokia?', array['Worm', 'Pac-Man', 'Snake', 'Tetris'], 2, null),
  ('oficial', 'universal', 21, '¿Cuál es el planeta más caliente del sistema solar?', array['Mercurio', 'Marte', 'Venus', 'Júpiter'], 2, null),
  ('oficial', 'universal', 22, '¿Cuál es la capital de Australia?', array['Sídney', 'Melbourne', 'Brisbane', 'Canberra'], 3, null),
  ('oficial', 'universal', 23, '¿Cuántos corazones tiene un pulpo?', array['Uno', 'Dos', 'Tres', 'Cuatro'], 2, null),
  ('oficial', 'universal', 24, '¿En qué año se declaró la Independencia Argentina?', array['1810', '1813', '1816', '1820'], 2, null),
  ('oficial', 'universal', 25, '¿Qué río se forma en la confluencia de los ríos Limay y Neuquén?', array['Río Colorado', 'Río Negro', 'Río Agrio', 'Río Chubut'], 1, null),
  ('oficial', 'secretos', 26, '¿Cuál es la especialidad mágica de la anfitriona del Claustro?', array['Transformaciones', 'Runas Antiguas', 'Artefactos Encantados', 'Encantos Persuasivos'], 2, null),
  ('oficial', 'secretos', 27, '¿Cuál de estas especialidades mágicas NO forma parte del Claustro Mágico?', array['Encantos Persuasivos', 'Alquimia Dulce', 'Adivinación', 'Legislación Mágica'], 2, null),
  ('oficial', 'secretos', 28, '¿Cómo se llama la criatura mágica de cuatro patas que habita en la casa de la anfitriona?', array['Luna', 'Lila', 'Nala', 'Minerva'], 1, null),
  ('oficial', 'secretos', 29, '¿Cuál es el nombre del establecimiento gastronómico oficial de esta noche?', array['Burger Gringotts', 'Hogwarts Food', 'McGonagalls', 'Dumbledore''s Burgers'], 2, null),
  ('oficial', 'secretos', 30, '¿Cuántos profesores conforman originalmente El Claustro Mágico?', array['7', '8', '9', '10'], 2, null),
  ('ensayo', 'magia', 1, '¿Cuántos días tiene una semana?', array['5', '6', '7', '8'], 2, null),
  ('ensayo', 'farandula', 2, '¿Qué color se obtiene al mezclar azul y amarillo?', array['Verde', 'Violeta', 'Naranja', 'Marrón'], 0, null),
  ('ensayo', 'deportes', 3, '¿Cuánto es 5 × 5?', array['10', '20', '30', '25'], 3, null),
  ('ensayo', 'historia', 4, '¿Cuál es el satélite natural de la Tierra?', array['El Sol', 'La Luna', 'Marte', 'Venus'], 1, null),
  ('ensayo', 'universal', 5, '¿Cuántas horas tiene un día?', array['12', '20', '24', '36'], 2, null),
  ('desempate', 'magia', 1, '¿De qué andén parte el expreso de Hogwarts?', array['7 y ½', '9 y ¾', '10 y ¼', '11 y ⅓'], 1, null),
  ('desempate', 'magia', 2, '¿Cuántos jugadores tiene un equipo de quidditch?', array['5', '6', '7', '8'], 2, null),
  ('desempate', 'universal', 3, '¿Cuál es el hueso más largo del cuerpo humano?', array['Húmero', 'Tibia', 'Fémur', 'Peroné'], 2, null)
) v (banco, materia, orden, enunciado, opciones, correcta, imagen)
where not exists (select 1 from public.timos_preguntas);

alter table public.timos_config enable row level security;
alter table public.timos_preguntas enable row level security;
alter table public.timos_partidas enable row level security;
alter table public.timos_respuestas enable row level security;
alter table public.timos_presencia enable row level security;
alter table public.timos_pantallas enable row level security;
revoke all on public.timos_config, public.timos_preguntas, public.timos_partidas, public.timos_respuestas, public.timos_presencia, public.timos_pantallas from anon, authenticated;
grant select, insert, update, delete on public.timos_config, public.timos_preguntas, public.timos_partidas, public.timos_respuestas, public.timos_presencia, public.timos_pantallas to service_role;

-- Comprobación: oculta, 15 segundos, 10 puntos, 30 preguntas oficiales, 5 de ensayo y 3 de desempate.
select case when habilitada_at is null then 'oculta' else 'habilitada' end as mision, duracion_seg as segundos, puntos,
  (select count(*) from public.timos_preguntas where banco = 'oficial') as oficiales,
  (select count(*) from public.timos_preguntas where banco = 'ensayo') as ensayo,
  (select count(*) from public.timos_preguntas where banco = 'desempate') as desempate
from public.timos_config;
