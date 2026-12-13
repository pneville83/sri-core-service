// ============================================================
// app.js  —  src/app.js
// sri-core-service  |  Fase 1 completa
// Endpoints: factura · nota crédito · nota débito · guía remisión
// ============================================================

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const express = require('express');
const https = require('https');

https.globalAgent.options.secureProtocol = 'TLSv1_2_method';
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const { generarClaveAcceso } = require('./utils/helpers');
const {
    crearXmlFactura,
    crearXmlNotaCredito,
    crearXmlNotaDebito,
    crearXmlGuiaRemision
} = require('./services/xmlService');
const { firmarXml }                          = require('./utils/xadesSigner');
const { enviarAlSRI, consultarAutorizacionSRI } = require('./services/sriService');

const app = express();
app.use(express.json({ limit: '50mb' }));

// ─────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────
function extraerTag(xml, tag) {
    const m = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`));
    return m ? m[1].trim() : null;
}

function parsearAutorizacion(raw) {
    const estado             = extraerTag(raw, 'estado');
    const numeroAutorizacion = extraerTag(raw, 'numeroAutorizacion');
    const fechaAutorizacion  = extraerTag(raw, 'fechaAutorizacion');
    const ambiente           = extraerTag(raw, 'ambiente');
    const mensajes = [];
    const r1 = /<mensaje>([\s\S]*?)<\/mensaje>/g;
    const r2 = /<informacionAdicional>([\s\S]*?)<\/informacionAdicional>/g;
    let m;
    while ((m = r1.exec(raw)) !== null) mensajes.push(m[1].trim());
    while ((m = r2.exec(raw)) !== null) mensajes.push(m[1].trim());
    return { estado, numeroAutorizacion, fechaAutorizacion, ambiente, mensajes: mensajes.length ? mensajes : undefined };
}

// Núcleo compartido: firmar → enviar → autorizar
async function procesarComprobante({ xmlCrudo, tipoDoc, data }) {
    const clave = generarClaveAcceso({
        fecha:          data.fechaEmision,
        tipoDoc,
        ruc:            data.emisor.ruc,
        ambiente:       data.ambiente,
        serie:          data.emisor.estab + data.emisor.ptoEmi,
        secuencial:     data.secuencial,
        codigoNumerico: '12345678',
        emision:        '1'
    });

    console.log(`> Clave acceso: ${clave}`);

    // El .p12 llega como base64 en el request — nunca tocamos disco
    const p12Buffer = Buffer.from(data.p12Base64, 'base64');
    const xmlFirmado = await firmarXml(xmlCrudo, p12Buffer, data.p12Password);
    console.log('> XML firmado');

    const xmlBase64 = Buffer.from(xmlFirmado, 'utf8').toString('base64');
    const recepcion = await enviarAlSRI(xmlBase64, data.ambiente);

    if (recepcion.estado !== 'RECIBIDA') {
        const errores = [];
        const r1 = /<mensaje>([\s\S]*?)<\/mensaje>/g;
        const r2 = /<informacionAdicional>([\s\S]*?)<\/informacionAdicional>/g;
        let m;
        while ((m = r1.exec(recepcion.raw)) !== null) errores.push(m[1].trim());
        while ((m = r2.exec(recepcion.raw)) !== null) errores.push(m[1].trim());
        return { ok: false, etapa: 'RECEPCION', clave, errores };
    }

    console.log('> Recepción OK — esperando autorización...');
    await new Promise(r => setTimeout(r, 3000));

    const { raw } = await consultarAutorizacionSRI(clave, data.ambiente);
    const autorizacion = parsearAutorizacion(raw);

    return { ok: autorizacion.estado === 'AUTORIZADO', etapa: 'AUTORIZACION', clave, autorizacion, xmlFirmado };
}

function responder(res, resultado) {
    const { ok, etapa, clave, errores, autorizacion, xmlFirmado } = resultado;

    if (!ok && etapa === 'RECEPCION') {
        return res.status(400).json({ success: false, etapa, errores });
    }

    return res.status(ok ? 200 : 400).json({
        success:            ok,
        claveAcceso:        clave,
        estado:             autorizacion.estado,
        numeroAutorizacion: autorizacion.numeroAutorizacion,
        fechaAutorizacion:  autorizacion.fechaAutorizacion,
        ambiente:           autorizacion.ambiente,
        errores:            autorizacion.mensajes,
        xmlFirmado:         xmlFirmado || null
    });
}

// ─────────────────────────────────────────────
// POST /api/v1/factura
// ─────────────────────────────────────────────
app.post('/api/v1/factura', async (req, res) => {
    try {
        const data = {
            ...req.body,
            totalSinImpuestos: parseFloat(req.body.totalSinImpuestos || 0),
            totalDescuento:    parseFloat(req.body.totalDescuento    || 0),
            importeTotal:      parseFloat(req.body.importeTotal      || 0),
            impuestos: (req.body.impuestos || []).map(i => ({
                ...i,
                baseImponible: parseFloat(i.baseImponible || 0),
                valor:         parseFloat(i.valor         || 0)
            })),
            detalles: (req.body.detalles || []).map(d => ({
                ...d,
                cantidad:       parseFloat(d.cantidad       || 0),
                precioUnitario: parseFloat(d.precioUnitario || 0),
                total:          parseFloat(d.total          || 0),
                ivaValor:       parseFloat(d.ivaValor       || 0),
                ivaTarifa:      parseFloat(d.ivaTarifa      || 0)
            }))
        };

        console.log(`\n--- FACTURA ${data.secuencial} ---`);
        const xmlCrudo = crearXmlFactura(data, ''); // clave se genera dentro
        // Regeneramos con clave correcta
        const clave = generarClaveAcceso({
            fecha: data.fechaEmision, tipoDoc: '01', ruc: data.emisor.ruc,
            ambiente: data.ambiente, serie: data.emisor.estab + data.emisor.ptoEmi,
            secuencial: data.secuencial, codigoNumerico: '12345678', emision: '1'
        });
        const xmlFinal = crearXmlFactura(data, clave);
        const resultado = await procesarComprobante({ xmlCrudo: xmlFinal, tipoDoc: '01', data: { ...data, _claveYaGenerada: clave } });
        responder(res, resultado);
    } catch (e) {
        console.error('ERROR FACTURA:', e.message);
        res.status(500).json({ success: false, error: e.message });
    }
});

// ─────────────────────────────────────────────
// POST /api/v1/nota-credito
// Body extra requerido:
//   docModificado: { tipoDoc, numero, fechaEmision }
//   motivo: string
//   valorModificacion: number
// ─────────────────────────────────────────────
app.post('/api/v1/nota-credito', async (req, res) => {
    try {
        const data = {
            ...req.body,
            totalSinImpuestos: parseFloat(req.body.totalSinImpuestos || 0),
            valorModificacion:  parseFloat(req.body.valorModificacion  || 0),
            impuestos: (req.body.impuestos || []).map(i => ({
                ...i,
                baseImponible: parseFloat(i.baseImponible || 0),
                valor:         parseFloat(i.valor         || 0)
            })),
            detalles: (req.body.detalles || []).map(d => ({
                ...d,
                cantidad:                parseFloat(d.cantidad                || 0),
                precioUnitario:          parseFloat(d.precioUnitario          || 0),
                descuento:               parseFloat(d.descuento               || 0),
                precioTotalSinImpuesto:  parseFloat(d.precioTotalSinImpuesto  || 0),
                ivaValor:                parseFloat(d.ivaValor                || 0),
                ivaTarifa:               parseFloat(d.ivaTarifa               || 0)
            }))
        };

        console.log(`\n--- NOTA CRÉDITO ${data.secuencial} ---`);
        const clave = generarClaveAcceso({
            fecha: data.fechaEmision, tipoDoc: '04', ruc: data.emisor.ruc,
            ambiente: data.ambiente, serie: data.emisor.estab + data.emisor.ptoEmi,
            secuencial: data.secuencial, codigoNumerico: '12345678', emision: '1'
        });
        const xmlFinal = crearXmlNotaCredito(data, clave);
        const p12Buffer = Buffer.from(data.p12Base64, 'base64');
        const xmlFirmado = await firmarXml(xmlFinal, p12Buffer, data.p12Password);
        const xmlBase64 = Buffer.from(xmlFirmado, 'utf8').toString('base64');
        const recepcion = await enviarAlSRI(xmlBase64, data.ambiente);

        if (recepcion.estado !== 'RECIBIDA') {
            const errores = [];
            const r1 = /<mensaje>([\s\S]*?)<\/mensaje>/g; let m;
            while ((m = r1.exec(recepcion.raw)) !== null) errores.push(m[1].trim());
            return res.status(400).json({ success: false, etapa: 'RECEPCION', errores });
        }

        await new Promise(r => setTimeout(r, 3000));
        const { raw } = await consultarAutorizacionSRI(clave, data.ambiente);
        const autorizacion = parsearAutorizacion(raw);
        responder(res, { ok: autorizacion.estado === 'AUTORIZADO', etapa: 'AUTORIZACION', clave, autorizacion, xmlFirmado });
    } catch (e) {
        console.error('ERROR NOTA CRÉDITO:', e.message);
        res.status(500).json({ success: false, error: e.message });
    }
});

// ─────────────────────────────────────────────
// POST /api/v1/nota-debito
// Body extra requerido:
//   docModificado: { tipoDoc, numero, fechaEmision }
//   valorTotal: number
//   motivos: [{ descripcion, valor }]
// ─────────────────────────────────────────────
app.post('/api/v1/nota-debito', async (req, res) => {
    try {
        const data = {
            ...req.body,
            totalSinImpuestos: parseFloat(req.body.totalSinImpuestos || 0),
            valorTotal:        parseFloat(req.body.valorTotal        || 0),
            impuestos: (req.body.impuestos || []).map(i => ({
                ...i,
                baseImponible: parseFloat(i.baseImponible || 0),
                valor:         parseFloat(i.valor         || 0)
            })),
            motivos: (req.body.motivos || []).map(m => ({
                ...m,
                valor: parseFloat(m.valor || 0)
            }))
        };

        console.log(`\n--- NOTA DÉBITO ${data.secuencial} ---`);
        const clave = generarClaveAcceso({
            fecha: data.fechaEmision, tipoDoc: '05', ruc: data.emisor.ruc,
            ambiente: data.ambiente, serie: data.emisor.estab + data.emisor.ptoEmi,
            secuencial: data.secuencial, codigoNumerico: '12345678', emision: '1'
        });
        const xmlFinal = crearXmlNotaDebito(data, clave);
        const p12Buffer = Buffer.from(data.p12Base64, 'base64');
        const xmlFirmado = await firmarXml(xmlFinal, p12Buffer, data.p12Password);
        const xmlBase64 = Buffer.from(xmlFirmado, 'utf8').toString('base64');
        const recepcion = await enviarAlSRI(xmlBase64, data.ambiente);

        if (recepcion.estado !== 'RECIBIDA') {
            const errores = [];
            const r1 = /<mensaje>([\s\S]*?)<\/mensaje>/g; let m;
            while ((m = r1.exec(recepcion.raw)) !== null) errores.push(m[1].trim());
            return res.status(400).json({ success: false, etapa: 'RECEPCION', errores });
        }

        await new Promise(r => setTimeout(r, 3000));
        const { raw } = await consultarAutorizacionSRI(clave, data.ambiente);
        const autorizacion = parsearAutorizacion(raw);
        responder(res, { ok: autorizacion.estado === 'AUTORIZADO', etapa: 'AUTORIZACION', clave, autorizacion, xmlFirmado });
    } catch (e) {
        console.error('ERROR NOTA DÉBITO:', e.message);
        res.status(500).json({ success: false, error: e.message });
    }
});

// ─────────────────────────────────────────────
// POST /api/v1/guia-remision
// Body extra requerido:
//   transportista:  { tipoId, identificacion, razonSocial, placa }
//   dirPartida, fechaIniTransporte, fechaFinTransporte
//   destinatarios[] (ver xmlService.js para estructura completa)
// ─────────────────────────────────────────────
app.post('/api/v1/guia-remision', async (req, res) => {
    try {
        const data = { ...req.body };

        console.log(`\n--- GUÍA REMISIÓN ${data.secuencial} ---`);
        const clave = generarClaveAcceso({
            fecha: data.fechaEmision, tipoDoc: '06', ruc: data.emisor.ruc,
            ambiente: data.ambiente, serie: data.emisor.estab + data.emisor.ptoEmi,
            secuencial: data.secuencial, codigoNumerico: '12345678', emision: '1'
        });

        const xmlFinal = crearXmlGuiaRemision(data, clave);
        const p12Buffer = Buffer.from(data.p12Base64, 'base64');
        const xmlFirmado = await firmarXml(xmlFinal, p12Buffer, data.p12Password);
        const xmlBase64 = Buffer.from(xmlFirmado, 'utf8').toString('base64');
        const recepcion = await enviarAlSRI(xmlBase64, data.ambiente);

        if (recepcion.estado !== 'RECIBIDA') {
            const errores = [];
            const r1 = /<mensaje>([\s\S]*?)<\/mensaje>/g; let m;
            while ((m = r1.exec(recepcion.raw)) !== null) errores.push(m[1].trim());
            return res.status(400).json({ success: false, etapa: 'RECEPCION', errores });
        }

        await new Promise(r => setTimeout(r, 3000));
        const { raw } = await consultarAutorizacionSRI(clave, data.ambiente);
        const autorizacion = parsearAutorizacion(raw);
        responder(res, { ok: autorizacion.estado === 'AUTORIZADO', etapa: 'AUTORIZACION', clave, autorizacion, xmlFirmado });
    } catch (e) {
        console.error('ERROR GUÍA REMISIÓN:', e.message);
        res.status(500).json({ success: false, error: e.message });
    }
});

// ─────────────────────────────────────────────
// Health check
// ─────────────────────────────────────────────
app.get('/health', (_, res) => res.json({ status: 'ok', service: 'sri-core-service' }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`sri-core-service corriendo en puerto ${PORT}`);
});