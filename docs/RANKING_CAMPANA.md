# Ranking de campaña

El ranking está desactivado por defecto. Al habilitarlo aparece en **Hoy → Ver ranking de campaña**. Cada jugador decide si publica su alias, niveles ganados y estrellas. Puede retirarse desde la misma pantalla.

Se ordena por cantidad de niveles ganados y, en empate, por mejor suma de estrellas. Cuenta una sola victoria por nivel y se excluye el reto diario. Los jugadores con el mismo resultado comparten puesto. La tabla muestra hasta 25 jugadores y el puesto propio se indica aparte.

## Activación

1. Verificar la compilación conjunta del frontend y backend.
2. Añadir la ruta exacta campaign-journey/leaderboard a la lista del proxy de play.axolot.to para GET y PUT.
3. Configurar ENABLE_CAMPAIGN_LEADERBOARD=true en el backend cuando se decida abrir el ranking. Para ocultarlo, devolverla a false.
4. Comprobar que una cuenta pueda entrar y salir voluntariamente y que el JSON público incluya únicamente resultados de juego y alias.
