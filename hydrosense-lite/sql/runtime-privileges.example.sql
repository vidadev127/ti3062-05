-- Plantilla, NO ejecutar sin adaptar. Ejecuta como DBA en bd-05.
-- Sustituye la IP por la IP PRIVADA exacta de web-05.
-- Crea fuera del repositorio la cuenta hydrosense_app con una clave única
-- mediante el procedimiento seguro de tu motor. Nunca uses origen '%'.
-- Después de crear la cuenta, concede:
GRANT SELECT ON ti3062_05.app_users TO 'hydrosense_app'@'<IP_PRIVADA_WEB_05>';
GRANT SELECT, INSERT ON ti3062_05.departments TO 'hydrosense_app'@'<IP_PRIVADA_WEB_05>';
GRANT SELECT, INSERT ON ti3062_05.readings TO 'hydrosense_app'@'<IP_PRIVADA_WEB_05>';
-- Comprueba que la cuenta no tenga permisos globales, DDL ni acceso a otras bases.
