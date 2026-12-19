# forum — reglas del proyecto

## UI: TODO se componentiza

- Toda pieza de UI con identidad propia (una tarjeta, un tooltip, un encabezado, una fila, un bloque de stats) vive en su propio componente, en su propio archivo. Nada de JSX grande inline dentro de una página ni de render props armadas a mano en el lugar de uso.
- Ubicación: lo genérico va a `frontend/src/shared/ui` (o `shared/charts` si es un gráfico); lo de un dominio va a `frontend/src/features/<feature>/components`. Las páginas (`pages/`) solo componen: buscan datos y arman componentes.
- Antes de crear uno nuevo, buscar si ya existe algo reutilizable (`Avatar`, `PersonaCell`, `VoteBadge`, `BlocChip`, `ResultadoBadge`, `Stat`, `Card`...). Extender antes que duplicar.
- Un componente que se repite en dos lugares (ej. la vista previa de un diputado en el hemiciclo y en listas) es UNO solo, parametrizado.

## UI: el primer pantallazo ya muestra información

- Lo primero que se ve al entrar a una pantalla tiene que ser el dato, no encabezados, banners ni metadatos.
- Metadatos secundarios (período, reunión, fecha, links, presidencia) se compactan en un renglón. Títulos de sección que repiten lo obvio se sacan.
- Avisos globales (cobertura de datos, fuentes) van en Metodología, no en todas las pantallas.
- Si un componente no suma, se saca o se achica.
