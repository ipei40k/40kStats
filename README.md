# 40kStats

Calculadora de probabilidades de dados (*mathhammer*) para **Warhammer 40.000, 11.ª edición**.

**Úsala aquí:** https://ipei40k.github.io/40kStats/

Es una página web sencilla: no hay que instalar nada y funciona en el móvil (Safari en iPhone incluido).

## Qué hace

1. **Atacante:** elige facción, unidad y arma, y se rellenan solos los ataques, BS/WS, fuerza, AP y daño.
   Puedes añadir modificadores de impactar y herir, cobertura, Lethal Hits, Sustained Hits,
   Devastating Wounds, críticos (Anti-X) y repeticiones.
2. **Defensor:** elige facción, unidad y perfil, y se rellenan resistencia, salvación, invulnerable y heridas.
   Puedes añadir modificador de salvación, repeticiones y Feel No Pain.
3. Pulsa **Roll** y verás 6 gráficas: ataques, impactos, heridas, heridas sin salvar, daño y miniaturas muertas.

Los valores quedan en la dirección de la página, así que puedes compartir el enlace con la tirada ya puesta.

## Cargar las facciones

La página no trae datos de ningún ejército: los cargas tú.

1. Descarga el ZIP con todas las facciones al día:
   [WarOrgan-40k-11th-IRONBUILT.zip](https://github.com/ipei40k/warorgan-ironbuilt/releases/latest/download/WarOrgan-40k-11th-IRONBUILT.zip)
   (lo genera el proyecto [warorgan-ironbuilt](https://github.com/ipei40k/warorgan-ironbuilt) a partir de los datos de la comunidad IRONBUILT).
2. En la calculadora, pulsa **Cargar ZIP o .json** y elige el ZIP. No hace falta descomprimirlo.
   - En el iPhone, el ZIP queda en la app Archivos, en la carpeta Descargas.
3. Las facciones se guardan en el navegador. Solo tienes que repetirlo cuando quieras datos más nuevos.

También acepta ficheros `.json` sueltos o una carpeta (botón **Cargar carpeta**, en el ordenador), en estos formatos:

- JSON de War Organ 3.x (el del ZIP de IRONBUILT).
- JSON antiguo de War Organ (versiones 2.x y anteriores).
- Formato reducido propio: `{name, units: [{name, profiles, weapons}]}`.

## Ficheros

| Fichero | Qué es |
| --- | --- |
| `stats.html` | La página |
| `stats.js` | El cálculo de probabilidades y las gráficas |
| `combos.js` | La carga de facciones (ZIP y JSON) y los desplegables |
| `stats.css` | Estilos |
| `chart.umd.js` | [Chart.js](https://www.chartjs.org) 4.5.1 (licencia MIT) |
| `index.html` | Redirige a `stats.html` |

## Créditos y licencia

- El cálculo parte de [40kdice](https://github.com/toadchild/40kdice), de Jonathan Polley (licencia MIT),
  adaptado a la 11.ª edición.
- Gráficas con [Chart.js](https://www.chartjs.org) (licencia MIT).
- Datos de facciones: comunidad IRONBUILT, a través de [warorgan-ironbuilt](https://github.com/ipei40k/warorgan-ironbuilt).
  Este repositorio no incluye datos ni textos de reglas.

Licencia MIT: consulta [LICENSE](LICENSE).

Herramienta no oficial, sin relación con Games Workshop. Warhammer 40.000 es una marca de Games Workshop Ltd.
