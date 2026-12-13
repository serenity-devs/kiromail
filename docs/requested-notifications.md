# Avisos solicitados

`POST /api/v1/transactional/notifications` acepta una clave API con `transactional:send` e `Idempotency-Key`. Devuelve 202 con identificador, estado y marca de duplicado. La aceptación no acredita la entrega. La ruta independiente evita que versiones antiguas descarten silenciosamente la baja o la caducidad.

```json
{
  "to": {"email":"reader@example.test"},
  "subject":"Alineaciones confirmadas",
  "html":"<p>Contenido solicitado</p><a href=\"https://example.test/stop/token\">Desactivar este aviso</a>",
  "text":"Contenido solicitado. Desactivar en https://example.test/stop/token",
  "notification":{
    "topic":"match.lineup",
    "expires_at":"2030-01-01T10:00:00Z",
    "unsubscribe_url":"https://example.test/stop/token"
  }
}
```

La aplicación de origen gestiona las solicitudes, los permisos, la baja y la vigencia del contenido. Debe validar cada solicitud antes de llamar y proporcionar una URL HTTPS propia que acepte el POST de baja de un clic. Se usa el remitente transaccional predeterminado. Nunca se crean altas de marketing. Las supresiones de todo el correo, transaccionales y las incidencias de rebote, queja o privacidad se comprueban en la admisión y en el worker. Una baja solo de promociones no sustituye la decisión sobre un aviso deportivo.

La API exige HTML y texto y no admite campos arbitrarios, adjuntos ni opciones de seguimiento. El MIME incluye las dos cabeceras de baja. Se desactiva el seguimiento de aperturas y clics de KiroMail. Si se usa SES, revisar que la configuración transaccional del proveedor tampoco reescriba enlaces o inserte píxeles. La URL contiene una credencial de baja y debe mantenerse fuera de logs públicos.

El worker ignora avisos ya caducados y los registra como fallidos con `notification_expired`. No se permite el reenvío manual de avisos. Repetir con la misma clave y el mismo cuerpo recupera la aceptación original. Un cuerpo diferente con la misma clave devuelve 409. La idempotencia está vinculada a la clave API y se comparte con los demás envíos transaccionales.

## Publicación

1. Aplicar `035_notification_expiry.sql` con `npm run db:migrate` antes de cambiar el tráfico. La columna admite NULL.
2. Actualizar todos los workers antes de habilitar el productor. Un worker antiguo ignora el vencimiento.
3. Actualizar la API y verificar que una petición caducada autorizada devuelve 422. Verificar el remitente, el canal transaccional y una baja de prueba en un entorno aislado.
4. Si hay que revertir, detener primero el productor y drenar los avisos pendientes con los workers nuevos. Mantener la columna durante la reversión.

Las pruebas de integración usan una base desechable local llamada `history_test` indicada por `CONTACT_HISTORY_TEST_DATABASE_URL`, migrada y sin secretos configurados por archivo. El resto de pruebas funciona sin esa variable.
