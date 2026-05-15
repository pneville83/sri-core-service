# sri-core-service

Microservicio Node.js para la generación, firma y envío de comprobantes electrónicos al **SRI de Ecuador**. Implementa el estándar **XAdES-BES SHA-256** requerido por la normativa vigente.

---

## ¿Qué hace este servicio?

Recibe los datos de un comprobante electrónico vía HTTP, los convierte al formato XML que exige el SRI, firma el XML con tu certificado digital `.p12` y lo envía al web service del SRI — devolviendo la autorización en tiempo real.

```
Tu sistema → sri-core-service → SRI Ecuador → Autorización
```

---

## Comprobantes soportados

| Comprobante | Endpoint | Código SRI |
|---|---|---|
| Factura | `POST /api/v1/factura` | 01 |
| Nota de Crédito | `POST /api/v1/nota-credito` | 04 |
| Nota de Débito | `POST /api/v1/nota-debito` | 05 |
| Guía de Remisión | `POST /api/v1/guia-remision` | 06 |
| Health check | `GET /health` | — |

---

## Requisitos

- Node.js 18 o superior
- Un certificado digital `.p12` vigente emitido por una entidad autorizada por el SRI (ANF, Security Data, BCE, etc.)
- La contraseña de tu certificado

---

## Instalación

```bash
git clone https://github.com/tu-usuario/sri-core-service.git
cd sri-core-service
npm install
```

Crea el archivo `.env` en la raíz:

```env
PORT=3000
```

Eso es todo. El servicio no necesita ninguna otra variable de entorno porque el certificado y la contraseña viajan en cada request.

Inicia el servidor:

```bash
node src/app.js
```

Verifica que está corriendo:

```bash
curl http://localhost:3000/health
# {"status":"ok","service":"sri-core-service"}
```

---

## Cómo usar

### Paso 1 — Convertir tu certificado a Base64

El servicio recibe el `.p12` como texto Base64 en el body del request. Esto evita que el certificado quede guardado en el servidor.

Ejecuta este comando una vez para obtener el Base64:

```bash
node -e "const fs=require('fs'); fs.writeFileSync('mi_certificado.txt', fs.readFileSync('./mi_certificado.p12').toString('base64'))"
```

Abre el archivo `mi_certificado.txt` y copia todo el contenido. Ese es tu `p12Base64`.

> **Importante:** Guarda ese valor en un lugar seguro. En producción, el microservicio de gestión (Fase 2) lo almacena cifrado en base de datos — el usuario final nunca lo manipula directamente.

---

### Paso 2 — Estructura base del request

Todos los endpoints comparten estos campos:

```json
{
  "p12Base64":   "MIACAQMw...",
  "p12Password": "tu_contraseña",
  "ambiente":    "1",
  "fechaEmision": "15/05/2026",
  "secuencial":  "000000001",
  "emisor": {
    "razonSocial":     "TU RAZON SOCIAL",
    "nombreComercial": "TU NOMBRE COMERCIAL",
    "ruc":             "0999999999001",
    "estab":           "001",
    "ptoEmi":          "001",
    "direccion":       "Tu dirección",
    "obligado":        "NO"
  }
}
```

| Campo | Descripción |
|---|---|
| `p12Base64` | Tu certificado `.p12` en Base64 |
| `p12Password` | Contraseña del certificado |
| `ambiente` | `1` = Pruebas, `2` = Producción |
| `secuencial` | Número de 9 dígitos, debe ser único y secuencial |
| `obligado` | `SI` si llevas contabilidad, `NO` si no |

---

## Endpoints

### Factura

`POST /api/v1/factura`

```json
{
  "p12Base64": "MIACAQMw...",
  "p12Password": "tu_contraseña",
  "ambiente": "1",
  "fechaEmision": "15/05/2026",
  "secuencial": "000000001",
  "emisor": {
    "razonSocial": "TU RAZON SOCIAL",
    "nombreComercial": "TU NOMBRE COMERCIAL",
    "ruc": "0999999999001",
    "estab": "001",
    "ptoEmi": "001",
    "direccion": "Tu dirección",
    "obligado": "NO"
  },
  "comprador": {
    "tipoId": "07",
    "identificacion": "9999999999999",
    "razonSocial": "CONSUMIDOR FINAL"
  },
  "totalSinImpuestos": 10.00,
  "totalDescuento": 0.00,
  "importeTotal": 11.50,
  "formaPago": "20",
  "impuestos": [
    {
      "codigoPorcentaje": "4",
      "baseImponible": 10.00,
      "valor": 1.50
    }
  ],
  "detalles": [
    {
      "codigo": "PROD001",
      "descripcion": "Producto de prueba",
      "cantidad": 1,
      "precioUnitario": 10.00,
      "total": 10.00,
      "ivaCodigo": "4",
      "ivaTarifa": 15.00,
      "ivaValor": 1.50
    }
  ]
}
```

**Tipos de identificación del comprador:**

| Código | Tipo |
|---|---|
| `04` | RUC |
| `05` | Cédula |
| `06` | Pasaporte |
| `07` | Consumidor Final |
| `08` | Identificación del exterior |

**Formas de pago más comunes:**

| Código | Forma de pago |
|---|---|
| `01` | Efectivo |
| `15` | Compensación de deudas |
| `16` | Tarjeta de débito |
| `19` | Tarjeta de crédito |
| `20` | Otros |

**Códigos de IVA:**

| codigoPorcentaje | Tarifa |
|---|---|
| `0` | 0% |
| `2` | 12% (antes de la reforma) |
| `4` | 15% (tarifa vigente 2024) |
| `6` | No objeto de IVA |
| `7` | Exento de IVA |

---

### Nota de Crédito

`POST /api/v1/nota-credito`

Úsala para anular o modificar una factura ya emitida.

```json
{
  "p12Base64": "MIACAQMw...",
  "p12Password": "tu_contraseña",
  "ambiente": "1",
  "fechaEmision": "15/05/2026",
  "secuencial": "000000001",
  "emisor": {
    "razonSocial": "TU RAZON SOCIAL",
    "nombreComercial": "TU NOMBRE COMERCIAL",
    "ruc": "0999999999001",
    "estab": "001",
    "ptoEmi": "001",
    "direccion": "Tu dirección",
    "obligado": "NO"
  },
  "comprador": {
    "tipoId": "05",
    "identificacion": "0999999999",
    "razonSocial": "NOMBRE DEL CLIENTE"
  },
  "docModificado": {
    "tipoDoc": "01",
    "numero": "001-001-000000001",
    "fechaEmision": "13/05/2026"
  },
  "motivo": "Devolución de mercadería",
  "totalSinImpuestos": 10.00,
  "valorModificacion": 11.50,
  "impuestos": [
    {
      "codigoPorcentaje": "4",
      "baseImponible": 10.00,
      "valor": 1.50
    }
  ],
  "detalles": [
    {
      "codigo": "PROD001",
      "descripcion": "Producto de prueba",
      "cantidad": 1,
      "precioUnitario": 10.00,
      "descuento": 0,
      "precioTotalSinImpuesto": 10.00,
      "ivaCodigo": "4",
      "ivaTarifa": 15.00,
      "ivaValor": 1.50
    }
  ]
}
```

> La Nota de Crédito **no se puede emitir** a Consumidor Final (identificación `9999999999999`). Debe tener RUC o cédula del cliente.

---

### Nota de Débito

`POST /api/v1/nota-debito`

Úsala para registrar cargos adicionales sobre una factura ya emitida (intereses, gastos administrativos, etc.).

```json
{
  "p12Base64": "MIACAQMw...",
  "p12Password": "tu_contraseña",
  "ambiente": "1",
  "fechaEmision": "15/05/2026",
  "secuencial": "000000001",
  "emisor": {
    "razonSocial": "TU RAZON SOCIAL",
    "nombreComercial": "TU NOMBRE COMERCIAL",
    "ruc": "0999999999001",
    "estab": "001",
    "ptoEmi": "001",
    "direccion": "Tu dirección",
    "obligado": "NO"
  },
  "comprador": {
    "tipoId": "05",
    "identificacion": "0999999999",
    "razonSocial": "NOMBRE DEL CLIENTE"
  },
  "docModificado": {
    "tipoDoc": "01",
    "numero": "001-001-000000001",
    "fechaEmision": "13/05/2026"
  },
  "totalSinImpuestos": 5.00,
  "valorTotal": 5.75,
  "impuestos": [
    {
      "codigoPorcentaje": "4",
      "tarifa": 15,
      "baseImponible": 5.00,
      "valor": 0.75
    }
  ],
  "motivos": [
    {
      "razon": "Interés por mora",
      "valor": 5.75
    }
  ]
}
```

> La Nota de Débito tampoco se puede emitir a Consumidor Final.

---

### Guía de Remisión

`POST /api/v1/guia-remision`

Úsala para documentar el traslado de mercadería.

```json
{
  "p12Base64": "MIACAQMw...",
  "p12Password": "tu_contraseña",
  "ambiente": "1",
  "fechaEmision": "15/05/2026",
  "secuencial": "000000001",
  "emisor": {
    "razonSocial": "TU RAZON SOCIAL",
    "nombreComercial": "TU NOMBRE COMERCIAL",
    "ruc": "0999999999001",
    "estab": "001",
    "ptoEmi": "001",
    "direccion": "Tu dirección",
    "obligado": "NO"
  },
  "dirPartida": "Dirección de salida de la mercadería",
  "fechaIniTransporte": "15/05/2026",
  "fechaFinTransporte": "16/05/2026",
  "transportista": {
    "tipoId": "05",
    "identificacion": "0999999999",
    "razonSocial": "NOMBRE DEL TRANSPORTISTA",
    "placa": "ABC-1234"
  },
  "destinatarios": [
    {
      "identificacion": "0999999999",
      "razonSocial": "NOMBRE DEL DESTINATARIO",
      "direccion": "Dirección de entrega",
      "motivoTraslado": "Venta",
      "codEstabDestino": "001",
      "ruta": "Guayaquil - Quito",
      "codDocSustento": "01",
      "numDocSustento": "001-001-000000001",
      "fechaEmisionDocSustento": "13/05/2026",
      "detalles": [
        {
          "codigoInterno": "PROD001",
          "codigoAdicional": "PROD001",
          "descripcion": "Producto a transportar",
          "cantidad": 10
        }
      ]
    }
  ]
}
```

---

## Respuesta exitosa

Todos los endpoints devuelven la misma estructura cuando el SRI autoriza el comprobante:

```json
{
  "success": true,
  "claveAcceso": "1505202601099999999900110010010000000011234567814",
  "estado": "AUTORIZADO",
  "numeroAutorizacion": "1505202601099999999900110010010000000011234567814",
  "fechaAutorizacion": "2026-05-15T17:28:31-05:00",
  "ambiente": "PRUEBAS"
}
```

## Respuesta con error

Cuando el SRI rechaza el comprobante, la respuesta incluye los errores:

```json
{
  "success": false,
  "etapa": "RECEPCION",
  "estado": "DEVUELTA",
  "errores": [
    "El número de cédula no cumple con el dígito verificador"
  ]
}
```

---

## Ambientes del SRI

El campo `ambiente` en el body controla a qué servidor se envía el comprobante:

| Valor | Ambiente | Descripción |
|---|---|---|
| `"1"` | Pruebas | Para desarrollo y testing. Los comprobantes no tienen validez tributaria |
| `"2"` | Producción | Comprobantes con validez tributaria real |

> Usa siempre `"1"` mientras desarrollas y pruebas. Solo cambia a `"2"` cuando estés listo para emitir documentos reales.

---

## Secuencial

El secuencial es el número de 9 dígitos que identifica cada comprobante dentro de un establecimiento y punto de emisión. Debe ser:

- Único por tipo de comprobante
- Consecutivo (no puedes saltar números)
- Gestionado por tu sistema — este servicio no lo administra automáticamente

Ejemplo: si ya emitiste la factura `000000010`, la siguiente debe ser `000000011`.

---

## Arquitectura

Este servicio es el **Core SRI** de un SaaS de facturación electrónica más amplio:

```
Cliente → API Gateway → business-service (auth, .p12 cifrado, catálogos)
                     ↓
                sri-core-service (este servicio)
                     ↓
                SRI Ecuador
```

En producción, el `p12Base64` y `p12Password` no los envía el usuario final — los gestiona el `business-service` que los almacena cifrados con AES-256 y los inyecta en cada llamada al core.

---

## Stack técnico

| Librería | Uso |
|---|---|
| `express` | Framework HTTP |
| `xadesjs` | Generación de firma XAdES-BES |
| `node-forge` | Lectura del certificado `.p12` |
| `@peculiar/webcrypto` | Crypto engine para xadesjs |
| `@xmldom/xmldom` | Parser y serializer XML |
| `axios` | Cliente HTTP para el SOAP del SRI |

---

## Licencia

MIT
