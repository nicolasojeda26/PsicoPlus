# PsicoPlus

Software de gestión para consultorios de psicología: agenda de turnos, historia de pacientes, facturación y liquidaciones a los profesionales del consultorio.

**Sitio:** https://psicoplus.net.ar

## Qué hace

- **Agenda de turnos** con portal para que el paciente reserve.
- **Ficha de pacientes** y seguimiento.
- **Facturación** con generación de comprobantes en PDF.
- **Finanzas** del consultorio y **liquidaciones** por profesional.
- **Dashboard** con la actividad del mes.
- Recordatorios por WhatsApp.

## Stack

| Capa | Tecnología |
|---|---|
| Framework | React 19 + Vite 8 |
| Backend | Supabase (base de datos, auth y storage) |
| Estilos | Tailwind CSS 4 |
| PDFs | jsPDF |
| Iconos | lucide-react |
| Deploy | Vercel |

## Cómo correrlo

```bash
git clone https://github.com/nic0420/PsicoPlus.git
cd PsicoPlus
npm install
cp .env.example .env    # completar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY
npm run dev
```

## Configuración guardada en la cuenta

El perfil profesional, los datos de facturación, las sedes y los aranceles de obras sociales se guardan en Supabase por cuenta, así aparecen en cualquier navegador o dispositivo al iniciar sesión.

1. En Supabase → **SQL Editor**, ejecutar `supabase/migrations/20261104_user_settings.sql`, `20261104_portal_pacientes.sql` y `20261214_nube_y_pagos.sql` (en ese orden).
2. En Vercel (y en `.env` local), cargar `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
3. Opcional: en Supabase → Authentication → Providers → Email, desactivar **Confirm email** para que la sincronización arranque apenas se crea la cuenta.

Las cuentas que existían solo en un navegador se suben a la nube la primera vez que se inicia sesión. El certificado de ARCA sigue guardándose solo en el dispositivo.

## Datos por cuenta

Pacientes, turnos, facturas, liquidaciones, configuración, plan y certificado de ARCA se guardan en el navegador **separados por cuenta** (y la demo en su propio espacio). Si dos profesionales usan el mismo navegador, o alguien abre la demo después de cerrar sesión, no ve los datos de otra cuenta. Una cuenta nueva empieza vacía. Los datos guardados antes de este cambio pasan a la primera cuenta real que inicia sesión en ese navegador (salvo que sean los datos de ejemplo de la demo).

## Códigos promocionales

Se validan en el servidor (`/api/promo`), así no quedan a la vista en el JavaScript público. Para cambiarlos sin tocar código, cargá en Vercel la variable `PROMO_CODES` con un JSON, por ejemplo:

```
PROMO_CODES={"COLEGIOPSICO":{"dias":180,"descripcion":"Convenio Colegio (6 meses PRO)"}}
```

Si no está cargada, se usan los códigos de `server/promo.js`.

## Historias clínicas en la nube

Con la cuenta conectada, pacientes, turnos, facturas y liquidaciones se guardan en la tabla `clinical_data` (una fila por cuenta y colección, con RLS: cada profesional ve solo lo suyo). El navegador guarda además una copia para trabajar sin conexión:

- Cada cambio se sube a los ~1,2 s. Si no hay conexión, queda marcado como pendiente y se sube al volver (evento `online` o al volver a la pestaña).
- Al volver a la pestaña se trae lo cargado desde otro dispositivo.
- Si los dos lados cambiaron (p. ej. se trabajó sin conexión), se **unen por id**: no se pierde ningún registro; si el mismo registro cambió en los dos, gana la copia local.
- La primera vez que una cuenta existente se conecta, lo que tenía el navegador se sube (o se une con lo que ya hubiera en la nube).

Requiere la migración `20261214_nube_y_pagos.sql`. Sin ella, la app sigue funcionando y guarda solo en el navegador.

## Plan PRO (servidor)

Con sesión en la nube, el plan sale de la tabla `subscriptions`, que el navegador solo puede **leer**. La escriben las funciones del servidor (`/api/promo` y el webhook de Mercado Pago) con la service role key. Cambiar el plan a mano en el navegador no sirve: se corrige en la próxima sincronización. La migración conserva el PRO de quienes ya lo tenían.

Variables en Vercel (Settings → Environment Variables):

| Variable | Para qué |
| --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API → `service_role`. **Nunca** con prefijo `VITE_`. |
| `SUPABASE_URL` | Opcional si ya está `VITE_SUPABASE_URL`. |

Para activar PRO a mano (p. ej. después de una transferencia), en Supabase → SQL Editor:

```sql
insert into public.subscriptions (user_id, plan, expira_en, descripcion, fuente)
select id, 'pro', now() + interval '1 year', 'PRO anual (transferencia)', 'manual'
from auth.users where email = 'EMAIL_DEL_PROFESIONAL'
on conflict (user_id) do update
  set plan = 'pro', expira_en = excluded.expira_en, descripcion = excluded.descripcion, fuente = 'manual', updated_at = now();
```

Los códigos promocionales activan PRO en el servidor y cada cuenta puede usar cada código una sola vez.

## Cobro con Mercado Pago

`Pasar a PRO → Pagar con Mercado Pago` abre Checkout Pro. Al aprobarse el pago, Mercado Pago avisa a `/api/mp/webhook`; el servidor consulta el pago a la API de Mercado Pago (no confía en la notificación), verifica estado aprobado, pesos y monto, y suma 31 días (mensual) o 366 (anual) al vencimiento. Cada pago se acredita una sola vez (tabla `pagos_mp`). Al volver a la app (`?pago=ok`) se muestra el plan activo apenas llega el aviso.

1. En [Mercado Pago Developers](https://www.mercadopago.com.ar/developers/panel/app) crear una aplicación (Checkout Pro) y copiar el **Access Token de producción**.
2. En la aplicación → **Webhooks**: URL `https://TU-DOMINIO/api/mp/webhook`, evento **Pagos**. Copiar la **clave secreta**.
3. En Vercel cargar:

| Variable | Valor |
| --- | --- |
| `MP_ACCESS_TOKEN` | Access Token de producción (`APP_USR-...`) |
| `MP_WEBHOOK_SECRET` | Clave secreta del webhook |
| `SITE_URL` | `https://TU-DOMINIO` (sin barra final) |

Para probar antes de cobrar de verdad, usar las credenciales y usuarios de prueba de Mercado Pago. Sin `MP_ACCESS_TOKEN`, el botón avisa que el pago con Mercado Pago no está habilitado y queda la transferencia.

Los precios se cambian en `shared/pricing.js` (los usan la landing, el modal y el cobro).
