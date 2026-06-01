// ============================================================
// xmlService.js  —  src/services/xmlService.js
// Comprobantes: Factura · Nota de Crédito · Nota de Débito · Guía de Remisión
// Estándar SRI Ecuador — versiones vigentes 2024
// ============================================================

const escapeXml = (unsafe = '') =>
    String(unsafe)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

const fmt = (v, d = 2) => parseFloat(v || 0).toFixed(d);

// ─────────────────────────────────────────────
// BLOQUE REUTILIZABLE: infoTributaria
// codDoc: 01=Factura 04=NC 05=ND 06=GR
// ─────────────────────────────────────────────
const infoTributaria = (data, claveAcceso, codDoc) =>
    `<infoTributaria>` +
        `<ambiente>${escapeXml(data.ambiente)}</ambiente>` +
        `<tipoEmision>1</tipoEmision>` +
        `<razonSocial>${escapeXml(data.emisor.razonSocial)}</razonSocial>` +
        (data.emisor.nombreComercial
            ? `<nombreComercial>${escapeXml(data.emisor.nombreComercial)}</nombreComercial>`
            : '') +
        `<ruc>${escapeXml(data.emisor.ruc)}</ruc>` +
        `<claveAcceso>${escapeXml(claveAcceso)}</claveAcceso>` +
        `<codDoc>${codDoc}</codDoc>` +
        `<estab>${escapeXml(data.emisor.estab)}</estab>` +
        `<ptoEmi>${escapeXml(data.emisor.ptoEmi)}</ptoEmi>` +
        `<secuencial>${escapeXml(data.secuencial)}</secuencial>` +
        `<dirMatriz>${escapeXml(data.emisor.direccion)}</dirMatriz>` +
    `</infoTributaria>`;

// ─────────────────────────────────────────────
// 01 · FACTURA
// ─────────────────────────────────────────────
const crearXmlFactura = (data, claveAcceso) => {
    const tipoId = data.comprador.identificacion === '9999999999999'
        ? '07'
        : data.comprador.tipoId;

    return `<factura version="1.1.0">` +
        infoTributaria(data, claveAcceso, '01') +
        `<infoFactura>` +
            `<fechaEmision>${escapeXml(data.fechaEmision)}</fechaEmision>` +
            `<dirEstablecimiento>${escapeXml(data.emisor.direccion)}</dirEstablecimiento>` +
            `<obligadoContabilidad>${escapeXml(data.emisor.obligado || 'NO')}</obligadoContabilidad>` +
            `<tipoIdentificacionComprador>${escapeXml(tipoId)}</tipoIdentificacionComprador>` +
            `<razonSocialComprador>${escapeXml(data.comprador.razonSocial)}</razonSocialComprador>` +
            `<identificacionComprador>${escapeXml(data.comprador.identificacion)}</identificacionComprador>` +
            `<totalSinImpuestos>${fmt(data.totalSinImpuestos)}</totalSinImpuestos>` +
            `<totalDescuento>${fmt(data.totalDescuento)}</totalDescuento>` +
            `<totalConImpuestos>` +
                data.impuestos.map(i =>
                    `<totalImpuesto>` +
                        `<codigo>2</codigo>` +
                        `<codigoPorcentaje>${escapeXml(i.codigoPorcentaje)}</codigoPorcentaje>` +
                        `<baseImponible>${fmt(i.baseImponible)}</baseImponible>` +
                        `<valor>${fmt(i.valor)}</valor>` +
                    `</totalImpuesto>`
                ).join('') +
            `</totalConImpuestos>` +
            `<propina>0.00</propina>` +
            `<importeTotal>${fmt(data.importeTotal)}</importeTotal>` +
            `<moneda>DOLAR</moneda>` +
            `<pagos>` +
                `<pago>` +
                    `<formaPago>${escapeXml(data.formaPago)}</formaPago>` +
                    `<total>${fmt(data.importeTotal)}</total>` +
                `</pago>` +
            `</pagos>` +
        `</infoFactura>` +
        `<detalles>` +
            data.detalles.map(d =>
                `<detalle>` +
                    `<codigoPrincipal>${escapeXml(d.codigo)}</codigoPrincipal>` +
                    `<codigoAuxiliar>${escapeXml(d.codigo)}</codigoAuxiliar>` +
                    `<descripcion>${escapeXml(d.descripcion)}</descripcion>` +
                    `<cantidad>${fmt(d.cantidad)}</cantidad>` +
                    `<precioUnitario>${fmt(d.precioUnitario)}</precioUnitario>` +
                    `<descuento>0.00</descuento>` +
                    `<precioTotalSinImpuesto>${fmt(d.total)}</precioTotalSinImpuesto>` +
                    `<detallesAdicionales>` +
                        `<detAdicional nombre="informacionAdicional" valor="${escapeXml(d.descripcion)}"/>` +
                    `</detallesAdicionales>` +
                    `<impuestos>` +
                        `<impuesto>` +
                            `<codigo>2</codigo>` +
                            `<codigoPorcentaje>${escapeXml(d.ivaCodigo)}</codigoPorcentaje>` +
                            `<tarifa>${fmt(d.ivaTarifa)}</tarifa>` +
                            `<baseImponible>${fmt(d.total)}</baseImponible>` +
                            `<valor>${fmt(d.ivaValor)}</valor>` +
                        `</impuesto>` +
                        (d.iceValor ? `<impuesto>` +
                            `<codigo>3</codigo>` +
                            `<codigoPorcentaje>${escapeXml(d.iceCodigo)}</codigoPorcentaje>` +
                            `<tarifa>${fmt(d.iceTarifa)}</tarifa>` +
                            `<baseImponible>${fmt(d.total)}</baseImponible>` +
                            `<valor>${fmt(d.iceValor)}</valor>` +
                        `</impuesto>` : '') +
                    `</impuestos>` +
                `</detalle>`
            ).join('') +
        `</detalles>` +
    `</factura>`;
};

// ─────────────────────────────────────────────
// 04 · NOTA DE CRÉDITO
// Referencia la factura original que se anula/modifica
//
// data debe incluir:
//   comprador         { tipoId, identificacion, razonSocial }
//   docModificado     { tipoDoc, serie, numero, fechaEmision, autorizacion }
//   motivo            string
//   totalSinImpuestos, valorModificacion
//   impuestos[]       { codigoPorcentaje, baseImponible, valor }
//   detalles[]        { codigo, descripcion, cantidad, precioUnitario,
//                       descuento, precioTotalSinImpuesto,
//                       ivaCodigo, ivaTarifa, ivaValor }
// ─────────────────────────────────────────────
const crearXmlNotaCredito = (data, claveAcceso) => {
    const tipoId = data.comprador.identificacion === '9999999999999'
        ? '07'
        : data.comprador.tipoId;

    return `<notaCredito version="1.0.0">` +
        infoTributaria(data, claveAcceso, '04') +
        `<infoNotaCredito>` +
            `<fechaEmision>${escapeXml(data.fechaEmision)}</fechaEmision>` +
            `<dirEstablecimiento>${escapeXml(data.emisor.direccion)}</dirEstablecimiento>` +
            `<tipoIdentificacionComprador>${escapeXml(tipoId)}</tipoIdentificacionComprador>` +
            `<razonSocialComprador>${escapeXml(data.comprador.razonSocial)}</razonSocialComprador>` +
            `<identificacionComprador>${escapeXml(data.comprador.identificacion)}</identificacionComprador>` +
            `<obligadoContabilidad>${escapeXml(data.emisor.obligado || 'NO')}</obligadoContabilidad>` +
            `<codDocModificado>${escapeXml(data.docModificado.tipoDoc)}</codDocModificado>` +
            `<numDocModificado>${escapeXml(data.docModificado.numero)}</numDocModificado>` +
            `<fechaEmisionDocSustento>${escapeXml(data.docModificado.fechaEmision)}</fechaEmisionDocSustento>` +
            `<totalSinImpuestos>${fmt(data.totalSinImpuestos)}</totalSinImpuestos>` +
            `<valorModificacion>${fmt(data.valorModificacion)}</valorModificacion>` +
            `<moneda>DOLAR</moneda>` +
            `<totalConImpuestos>` +
                data.impuestos.map(i =>
                    `<totalImpuesto>` +
                        `<codigo>2</codigo>` +
                        `<codigoPorcentaje>${escapeXml(i.codigoPorcentaje)}</codigoPorcentaje>` +
                        `<baseImponible>${fmt(i.baseImponible)}</baseImponible>` +
                        `<valor>${fmt(i.valor)}</valor>` +
                    `</totalImpuesto>`
                ).join('') +
            `</totalConImpuestos>` +
            `<motivo>${escapeXml(data.motivo)}</motivo>` +
        `</infoNotaCredito>` +
        `<detalles>` +
            data.detalles.map(d =>
                `<detalle>` +
                    `<codigoInterno>${escapeXml(d.codigo)}</codigoInterno>` +
                    `<descripcion>${escapeXml(d.descripcion)}</descripcion>` +
                    `<cantidad>${fmt(d.cantidad)}</cantidad>` +
                    `<precioUnitario>${fmt(d.precioUnitario)}</precioUnitario>` +
                    `<descuento>${fmt(d.descuento)}</descuento>` +
                    `<precioTotalSinImpuesto>${fmt(d.precioTotalSinImpuesto)}</precioTotalSinImpuesto>` +
                    `<impuestos>` +
                        `<impuesto>` +
                            `<codigo>2</codigo>` +
                            `<codigoPorcentaje>${escapeXml(d.ivaCodigo)}</codigoPorcentaje>` +
                            `<tarifa>${fmt(d.ivaTarifa)}</tarifa>` +
                            `<baseImponible>${fmt(d.precioTotalSinImpuesto)}</baseImponible>` +
                            `<valor>${fmt(d.ivaValor)}</valor>` +
                        `</impuesto>` +
                    `</impuestos>` +
                `</detalle>`
            ).join('') +
        `</detalles>` +
    `</notaCredito>`;
};

// ─────────────────────────────────────────────
// 05 · NOTA DE DÉBITO
// Cargos adicionales sobre una factura ya emitida
//
// data debe incluir:
//   comprador         { tipoId, identificacion, razonSocial }
//   docModificado     { tipoDoc, numero, fechaEmision }
//   motivo            string
//   totalSinImpuestos, valorTotal
//   impuestos[]       { codigoPorcentaje, baseImponible, valor }
//   motivos[]         { descripcion, valor }  — cargos individuales
// ─────────────────────────────────────────────
const crearXmlNotaDebito = (data, claveAcceso) => {
    const tipoId = data.comprador.identificacion === '9999999999999'
        ? '07'
        : data.comprador.tipoId;

    return `<notaDebito version="1.0.0">` +
        infoTributaria(data, claveAcceso, '05') +
        `<infoNotaDebito>` +
            `<fechaEmision>${escapeXml(data.fechaEmision)}</fechaEmision>` +
            `<dirEstablecimiento>${escapeXml(data.emisor.direccion)}</dirEstablecimiento>` +
            `<tipoIdentificacionComprador>${escapeXml(tipoId)}</tipoIdentificacionComprador>` +
            `<razonSocialComprador>${escapeXml(data.comprador.razonSocial)}</razonSocialComprador>` +
            `<identificacionComprador>${escapeXml(data.comprador.identificacion)}</identificacionComprador>` +
            `<obligadoContabilidad>${escapeXml(data.emisor.obligado || 'NO')}</obligadoContabilidad>` +
            `<codDocModificado>${escapeXml(data.docModificado.tipoDoc)}</codDocModificado>` +
            `<numDocModificado>${escapeXml(data.docModificado.numero)}</numDocModificado>` +
            `<fechaEmisionDocSustento>${escapeXml(data.docModificado.fechaEmision)}</fechaEmisionDocSustento>` +
            `<totalSinImpuestos>${fmt(data.totalSinImpuestos)}</totalSinImpuestos>` +
            `<impuestos>` +
                data.impuestos.map(i =>
                    `<impuesto>` +
                        `<codigo>2</codigo>` +
                        `<codigoPorcentaje>${escapeXml(i.codigoPorcentaje)}</codigoPorcentaje>` +
                        `<tarifa>${fmt(i.tarifa !== undefined ? i.tarifa : 15)}</tarifa>` +
                        `<baseImponible>${fmt(i.baseImponible)}</baseImponible>` +
                        `<valor>${fmt(i.valor)}</valor>` +
                    `</impuesto>`
                ).join('') +
            `</impuestos>` +
            `<valorTotal>${fmt(data.valorTotal)}</valorTotal>` +
            `<pagos>` +
                (data.pagos || [{ formaPago: "20", total: data.valorTotal }]).map(p =>
                    `<pago>` +
                        `<formaPago>${escapeXml(p.formaPago)}</formaPago>` +
                        `<total>${fmt(p.total)}</total>` +
                    `</pago>`
                ).join("") +
            `</pagos>` +
        `</infoNotaDebito>` +
        `<motivos>` +
            data.motivos.map(m =>
                `<motivo>` +
                    `<razon>${escapeXml(m.razon || m.descripcion)}</razon>` +
                    `<valor>${fmt(m.valor)}</valor>` +
                `</motivo>`
            ).join('') +
        `</motivos>` +
    `</notaDebito>`;
};

// ─────────────────────────────────────────────
// 06 · GUÍA DE REMISIÓN
// Acompaña el traslado de mercadería
//
// data debe incluir:
//   transportista    { tipoId, identificacion, razonSocial, placa }
//   fechaIniTransporte, fechaFinTransporte
//   dirPartida
//   destinatarios[]  {
//     tipoId, identificacion, razonSocial, direccion,
//     motivoTraslado, docAduaneroUnico?,
//     codEstabDestino, ruta, codDocSustento, numDocSustento,
//     fechaEmisionDocSustento,
//     detalles[] { codigoPrincipal, descripcion, cantidad, unidadMedida }
//   }
// ─────────────────────────────────────────────
const crearXmlGuiaRemision = (data, claveAcceso) =>
    `<guiaRemision version="1.1.0">` +
        infoTributaria(data, claveAcceso, '06') +
        `<infoGuiaRemision>` +
            `<dirPartida>${escapeXml(data.dirPartida)}</dirPartida>` +
            `<razonSocialTransportista>${escapeXml(data.transportista.razonSocial)}</razonSocialTransportista>` +
            `<tipoIdentificacionTransportista>${escapeXml(data.transportista.tipoId)}</tipoIdentificacionTransportista>` +
            `<rucTransportista>${escapeXml(data.transportista.identificacion)}</rucTransportista>` +
            `<fechaIniTransporte>${escapeXml(data.fechaIniTransporte)}</fechaIniTransporte>` +
            `<fechaFinTransporte>${escapeXml(data.fechaFinTransporte)}</fechaFinTransporte>` +
            `<placa>${escapeXml(data.transportista.placa)}</placa>` +
        `</infoGuiaRemision>` +
        `<destinatarios>` +
            data.destinatarios.map(dest =>
                `<destinatario>` +
                    `<identificacionDestinatario>${escapeXml(dest.identificacion)}</identificacionDestinatario>` +
                    `<razonSocialDestinatario>${escapeXml(dest.razonSocial)}</razonSocialDestinatario>` +
                    `<dirDestinatario>${escapeXml(dest.direccion)}</dirDestinatario>` +
                    `<motivoTraslado>${escapeXml(dest.motivoTraslado)}</motivoTraslado>` +
                    (dest.docAduaneroUnico
                        ? `<docAduaneroUnico>${escapeXml(dest.docAduaneroUnico)}</docAduaneroUnico>`
                        : '') +
                    `<codEstabDestino>${escapeXml(dest.codEstabDestino)}</codEstabDestino>` +
                    `<ruta>${escapeXml(dest.ruta)}</ruta>` +
                    `<codDocSustento>${escapeXml(dest.codDocSustento)}</codDocSustento>` +
                    `<numDocSustento>${escapeXml(dest.numDocSustento)}</numDocSustento>` +
                    `<fechaEmisionDocSustento>${escapeXml(dest.fechaEmisionDocSustento)}</fechaEmisionDocSustento>` +
                    `<detalles>` +
                        dest.detalles.map(d =>
                            `<detalle>` +
                                (d.codigoInterno ? `<codigoInterno>${escapeXml(d.codigoInterno)}</codigoInterno>` : ``) +
                                (d.codigoAdicional ? `<codigoAdicional>${escapeXml(d.codigoAdicional)}</codigoAdicional>` : ``) +
                                `<descripcion>${escapeXml(d.descripcion)}</descripcion>` +
                                `<cantidad>${fmt(d.cantidad)}</cantidad>` +
                            `</detalle>`
                        ).join('') +
                    `</detalles>` +
                `</destinatario>`
            ).join('') +
        `</destinatarios>` +
    `</guiaRemision>`;

module.exports = {
    crearXmlFactura,
    crearXmlNotaCredito,
    crearXmlNotaDebito,
    crearXmlGuiaRemision
};