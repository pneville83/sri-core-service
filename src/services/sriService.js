// ============================================================
// sriService.js  —  src/services/sriService.js
// URLs del SRI por ambiente (1=pruebas, 2=producción)
// ============================================================

const axios = require('axios');

const URLS = {
    recepcion: {
        '1': 'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline',
        '2': 'https://cel.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline'
    },
    autorizacion: {
        '1': 'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline',
        '2': 'https://cel.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline'
    }
};

const enviarAlSRI = async (xmlBase64, ambiente = '1') => {
    const url = URLS.recepcion[ambiente] || URLS.recepcion['1'];

    const soap = `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:recep="http://ec.gob.sri.ws.recepcion">` +
        `<soapenv:Header/>` +
        `<soapenv:Body>` +
            `<recep:validarComprobante>` +
                `<xml>${xmlBase64}</xml>` +
            `</recep:validarComprobante>` +
        `</soapenv:Body>` +
    `</soapenv:Envelope>`;

    try {
        const response = await axios.post(url, soap, {
            headers: { 'Content-Type': 'text/xml;charset=UTF-8' },
            timeout: 15000
        });
        const data   = response.data;
        const estado = data.includes('<estado>RECIBIDA</estado>') ? 'RECIBIDA' : 'DEVUELTA';
        return { estado, raw: data };
    } catch (error) {
        throw new Error('Error conexión SRI recepción: ' + error.message);
    }
};

const consultarAutorizacionSRI = async (claveAcceso, ambiente = '1') => {
    const url = URLS.autorizacion[ambiente] || URLS.autorizacion['1'];

    const soap = `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:aut="http://ec.gob.sri.ws.autorizacion">` +
        `<soapenv:Header/>` +
        `<soapenv:Body>` +
            `<aut:autorizacionComprobante>` +
                `<claveAccesoComprobante>${claveAcceso}</claveAccesoComprobante>` +
            `</aut:autorizacionComprobante>` +
        `</soapenv:Body>` +
    `</soapenv:Envelope>`;

    try {
        const response = await axios.post(url, soap, {
            headers: { 'Content-Type': 'text/xml;charset=UTF-8' },
            timeout: 15000
        });
        return { raw: response.data };
    } catch (error) {
        throw new Error('Error conexión SRI autorización: ' + error.message);
    }
};

module.exports = { enviarAlSRI, consultarAutorizacionSRI };