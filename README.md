# Aula Quiz

Cuestionarios en vivo al estilo de Quizizz (Wayground): cada estudiante avanza a su ritmo en el celular,
con temporizador, puntaje por acierto y rapidez, ranking en vivo con nombres reales e informe exportable.
React + Vite, con Supabase (el mismo proyecto del Muro y de Aula Viva) y Netlify.

**Tipos de pregunta:** opción múltiple (una o varias correctas), verdadero o falso y respuesta corta.

**Seguridad:** las respuestas correctas nunca llegan al celular del estudiante. La corrección, el tiempo y el
puntaje se calculan en la base de datos (funciones `open_question` y `submit_answer`).

## Instalación (sobre tu Supabase existente)

1. **Supabase → SQL Editor → New snippet**: pega `supabase/schema.sql` y presiona **Run**
   (si aparece un aviso, elige **Run and enable RLS**). No toca el Muro ni Aula Viva.
2. **GitHub**: sube esta carpeta a un repositorio nuevo.
3. **Netlify → Add new project → Import an existing project →** el repositorio, con las mismas dos variables:
   `VITE_SUPABASE_URL` y `VITE_SUPABASE_KEY`. Luego **Deploy**.

## Cómo se usa

1. Entra a `tu-sitio.netlify.app/#/docente` con tu correo y contraseña de docente.
2. Crea un cuestionario, agrega preguntas, marca las respuestas correctas y elige el tiempo de cada una.
3. Presiona **▶ Jugar**: se abre la sala de espera con el código y el QR.
4. Los estudiantes entran a `tu-sitio.netlify.app` con el código y su nombre y apellido.
5. Presiona **Comenzar**. Verás el ranking en vivo. Al final, **Terminar juego** y **Ver informe**.
6. El informe muestra los resultados por pregunta y por estudiante, y se descarga para Excel.

## Exportar e importar

- **Exportar** (en el editor): descarga el cuestionario completo en un archivo `.aulaquiz.json`,
  con preguntas, alternativas, respuestas correctas y tiempos. Sirve como respaldo.
- **Importar** (en Mis cuestionarios): carga ese archivo y crea el cuestionario de nuevo.
  También sirve para compartir cuestionarios con colegas que usen Aula Quiz.
- Los informes de partidas no se exportan aquí: descárgalos con **Descargar Excel (CSV)** en cada informe.

## Puntaje

- Correcta: entre 500 y 1.000 puntos, según la rapidez (1.000 si la pregunta no tiene límite de tiempo).
- Incorrecta o fuera de tiempo: 0 puntos.
- Opción múltiple con varias correctas: hay que marcar todas, y solo esas, para obtener puntos.
- Respuesta corta: no importan las mayúsculas ni los espacios; los acentos sí (agrega variantes).
